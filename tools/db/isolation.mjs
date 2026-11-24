/**
 * Suite de aislamiento entre negocios.
 *
 * Para cada tabla de negocio verifica que:
 *  - sin contexto no devuelve filas,
 *  - con el contexto de A no ve las filas de B (SELECT),
 *  - no puede insertar filas de B (WITH CHECK),
 *  - no puede modificar ni borrar filas de B,
 *  - 50 transacciones concurrentes con distintos negocios no mezclan datos.
 *
 * Se ejecuta contra la base local: `pnpm test:isolation`.
 */
import pg from "pg";

const ADMIN = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

const APP = {
  ...ADMIN,
  user: process.env.APP_DB_USER ?? "aurea_app",
  password: process.env.APP_DB_PASSWORD ?? "dev_app_cambiar",
};

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let failures = 0;
const results = [];

function check(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) failures += 1;
}

async function connect(target, label) {
  const client = new pg.Client(target);
  await client.connect();
  process.stdout.write(`conectado: ${label}\n`);
  return client;
}

async function withCtx(client, tenant, userId, fn) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

/** Crea una tabla de negocio de prueba con la política estándar. */
async function createFixture(admin) {
  await admin.query(`
    DROP SCHEMA IF EXISTS iso_fixture CASCADE;
    CREATE SCHEMA iso_fixture;

    CREATE TABLE iso_fixture.patient (
      tenant_id   uuid        NOT NULL,
      id          uuid        NOT NULL DEFAULT gen_random_uuid(),
      created_at  timestamptz NOT NULL DEFAULT now(),
      created_by  uuid,
      updated_at  timestamptz NOT NULL DEFAULT now(),
      updated_by  uuid,
      version     integer     NOT NULL DEFAULT 1,
      full_name   text        NOT NULL,
      PRIMARY KEY (tenant_id, id)
    );

    ALTER TABLE iso_fixture.patient ENABLE ROW LEVEL SECURITY;
    ALTER TABLE iso_fixture.patient FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation ON iso_fixture.patient
      USING (tenant_id = app_current_tenant() OR app_is_platform())
      WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

    GRANT USAGE ON SCHEMA iso_fixture TO aurea_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON iso_fixture.patient TO aurea_app;
  `);
}

async function seed(admin) {
  await admin.query(
    "INSERT INTO iso_fixture.patient (tenant_id, full_name) VALUES ($1, $2), ($3, $4)",
    [TENANT_A, "Paciente de A", TENANT_B, "Paciente de B"],
  );
  await admin.query(
    `INSERT INTO events.outbox_event (tenant_id, id, type, payload)
     VALUES ($1, gen_random_uuid(), 'test.a', '{}'), ($2, gen_random_uuid(), 'test.b', '{}')`,
    [TENANT_A, TENANT_B],
  );
}

async function isolationFor(app, table, schema) {
  const qualified = `${schema}.${table}`;

  // 1. sin contexto
  const sinContexto = await app.query(`SELECT count(*)::int AS n FROM ${qualified}`);
  check(
    `${qualified}: sin contexto no devuelve filas`,
    sinContexto.rows[0].n === 0,
    `filas=${sinContexto.rows[0].n}`,
  );

  // 2. con contexto A solo ve A
  const propio = await withCtx(app, TENANT_A, USER_A, async () => {
    const { rows } = await app.query(
      `SELECT count(*)::int AS n, count(DISTINCT tenant_id)::int AS negocios FROM ${qualified}`,
    );
    return rows[0];
  });
  check(
    `${qualified}: con contexto ve solo su negocio`,
    propio.negocios <= 1,
    `negocios=${propio.negocios}`,
  );

  // 3. insertar en B desde contexto A
  let insertRechazado = false;
  try {
    await withCtx(app, TENANT_A, USER_A, async () => {
      if (schema === "events" && table === "outbox_event") {
        await app.query(
          `INSERT INTO events.outbox_event (tenant_id, id, type, payload)
           VALUES ($1, gen_random_uuid(), 'test.forbidden', '{}')`,
          [TENANT_B],
        );
      } else {
        await app.query(`INSERT INTO ${qualified} (tenant_id, full_name) VALUES ($1, $2)`, [
          TENANT_B,
          "Intruso",
        ]);
      }
    });
  } catch {
    insertRechazado = true;
  }
  check(`${qualified}: no puede insertar filas de otro negocio`, insertRechazado);

  // 4. modificar filas de B desde contexto A
  const updated = await withCtx(app, TENANT_A, USER_A, async () => {
    if (schema === "events" && table === "outbox_event") {
      const { rowCount } = await app.query(
        "UPDATE events.outbox_event SET attempts = attempts + 1 WHERE tenant_id = $1",
        [TENANT_B],
      );
      return rowCount ?? 0;
    }
    const { rowCount } = await app.query(
      `UPDATE ${qualified} SET version = version + 1 WHERE tenant_id = $1`,
      [TENANT_B],
    );
    return rowCount ?? 0;
  });
  check(
    `${qualified}: no puede modificar filas de otro negocio`,
    updated === 0,
    `filas=${updated}`,
  );

  // 5. borrar filas de B desde contexto A
  const deleted = await withCtx(app, TENANT_A, USER_A, async () => {
    const { rowCount } = await app.query(`DELETE FROM ${qualified} WHERE tenant_id = $1`, [
      TENANT_B,
    ]);
    return rowCount ?? 0;
  });
  check(`${qualified}: no puede borrar filas de otro negocio`, deleted === 0, `filas=${deleted}`);
}

/**
 * Concurrencia real: un pool de pocas conexiones atendiendo 50 tareas.
 * Las conexiones se reutilizan entre negocios distintos, que es exactamente el escenario
 * en el que el contexto podría filtrarse.
 */
async function concurrency() {
  const pool = new pg.Pool({ ...APP, max: 5 });

  const tasks = Array.from({ length: 50 }, (_, index) => {
    const tenant = index % 2 === 0 ? TENANT_A : TENANT_B;
    const user = index % 2 === 0 ? USER_A : USER_B;
    return (async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant]);
        await client.query("SELECT set_config('app.user_id', $1, true)", [user]);
        const { rows } = await client.query(
          "SELECT count(*)::int AS n, count(DISTINCT tenant_id)::int AS negocios, min(tenant_id::text) AS t FROM iso_fixture.patient",
        );
        await client.query("COMMIT");
        return {
          negocios: rows[0].negocios,
          tenant: rows[0].t,
          esperado: tenant,
          filas: rows[0].n,
        };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        return { error: error.message };
      } finally {
        client.release();
      }
    })();
  });

  const outcomes = await Promise.all(tasks);
  await pool.end();

  const correct = outcomes.filter((o) => o.negocios === 1 && o.tenant === o.esperado).length;
  check(
    "concurrencia: 50 transacciones en un pool de 5 conexiones no mezclan datos",
    correct === outcomes.length,
    `${correct} de ${outcomes.length}`,
  );
}

/**
 * Semántica del outbox: el evento acompaña a la transacción, ni más ni menos.
 */
async function outboxSemantics(admin, app) {
  const before = await admin.query("SELECT count(*)::int AS n FROM events.outbox_event");

  try {
    await withCtx(app, TENANT_A, USER_A, async () => {
      await app.query(
        `INSERT INTO events.outbox_event (tenant_id, id, type, payload)
         VALUES ($1, gen_random_uuid(), 'test.rollback', '{}')`,
        [TENANT_A],
      );
      throw new Error("rollback forzado");
    });
  } catch {
    // esperado
  }

  const after = await admin.query("SELECT count(*)::int AS n FROM events.outbox_event");
  check(
    "outbox: el evento de una transacción revertida no queda registrado",
    after.rows[0].n === before.rows[0].n,
    `${before.rows[0].n} -> ${after.rows[0].n}`,
  );

  // dos tomas concurrentes no entregan el mismo evento
  await admin.query("DELETE FROM events.outbox_event WHERE type LIKE 'claim.%'");
  await admin.query(
    `INSERT INTO events.outbox_event (tenant_id, id, type, payload)
     SELECT $1, gen_random_uuid(), 'claim.test', '{}' FROM generate_series(1, 10)`,
    [TENANT_A],
  );

  const claim = async () => {
    const client = new pg.Client(ADMIN);
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.platform', 'on', true)");
      const { rows } = await client.query(
        `SELECT id FROM events.outbox_event
          WHERE processed_at IS NULL AND type = 'claim.test'
          ORDER BY occurred_at
          FOR UPDATE SKIP LOCKED
          LIMIT 5`,
      );
      await client.query("COMMIT");
      return rows.map((row) => row.id);
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      await client.end();
    }
  };

  const [first, second] = await Promise.all([claim(), claim()]);
  const unique = new Set([...first, ...second]);
  check(
    "outbox: dos tomas concurrentes no entregan el mismo evento",
    first.length === 5 && second.length === 5 && unique.size === 10,
    `${first.length}+${second.length}, únicos=${unique.size}`,
  );

  await admin.query("DELETE FROM events.outbox_event WHERE type = 'claim.test'");
}

/**
 * Idempotencia: la misma clave con el mismo contenido se repite; con otro contenido es un
 * conflicto; y la clave es única por negocio, no global.
 */
async function idempotencySemantics(admin, app) {
  // limpieza previa de ambos negocios: la suite debe poder correrse dos veces seguidas
  await admin.query("DELETE FROM events.idempotency_key WHERE key = 'clave-prueba'");

  await withCtx(app, TENANT_A, USER_A, async () => {
    await app.query(
      `INSERT INTO events.idempotency_key
         (tenant_id, id, key, request_fingerprint, response_status, response_body)
       VALUES ($1, gen_random_uuid(), 'clave-prueba', 'huella-a', 201, '{"ok":true}')`,
      [TENANT_A],
    );

    const repetido = await app.query(
      `INSERT INTO events.idempotency_key
         (tenant_id, id, key, request_fingerprint, response_status, response_body)
       VALUES ($1, gen_random_uuid(), 'clave-prueba', 'huella-b', 200, '{}')
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [TENANT_A],
    );
    check("idempotencia: la misma clave no se duplica", (repetido.rowCount ?? 0) === 0);

    const stored = await app.query(
      "SELECT request_fingerprint, response_status FROM events.idempotency_key WHERE tenant_id = $1 AND key = 'clave-prueba'",
      [TENANT_A],
    );
    check(
      "idempotencia: se conserva la huella original, así un contenido distinto se detecta como conflicto",
      stored.rows[0]?.request_fingerprint === "huella-a" &&
        Number(stored.rows[0]?.response_status) === 201,
      `huella=${stored.rows[0]?.request_fingerprint}`,
    );
  });

  // la misma clave en otro negocio no colisiona
  await withCtx(app, TENANT_B, USER_B, async () => {
    const { rowCount } = await app.query(
      `INSERT INTO events.idempotency_key
         (tenant_id, id, key, request_fingerprint, response_status, response_body)
       VALUES ($1, gen_random_uuid(), 'clave-prueba', 'huella-a', 201, '{}')
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [TENANT_B],
    );
    check("idempotencia: la clave es única por negocio, no global", (rowCount ?? 0) === 1);
  });
}

async function main() {
  const admin = await connect(ADMIN, "migrator (admin)");
  const app = await connect(APP, "app_rw (sin BYPASSRLS)");

  try {
    await createFixture(admin);
    await seed(admin);

    await isolationFor(app, "patient", "iso_fixture");
    await isolationFor(app, "outbox_event", "events");
    await outboxSemantics(admin, app);
    await idempotencySemantics(admin, app);
    await concurrency();
  } finally {
    await admin.query("DROP SCHEMA IF EXISTS iso_fixture CASCADE").catch(() => undefined);
    await admin.end();
    await app.end();
  }

  for (const result of results) {
    console.log(
      `${result.ok ? "OK  " : "FALLA"}  ${result.name}${result.detail ? ` (${result.detail})` : ""}`,
    );
  }

  if (failures > 0) {
    console.error(`\ntest:isolation: ${failures} verificación(es) fallaron`);
    process.exit(1);
  }
  console.log(`\ntest:isolation: ${results.length} verificaciones, todo en orden`);
}

main().catch((error) => {
  console.error(`test:isolation: ${error.message}`);
  process.exit(1);
});
