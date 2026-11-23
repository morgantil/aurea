/**
 * Spike 0.2-B — RLS con pooler y rendimiento.
 *
 * Verifica que RLS con set_config local por transacción funciona con PgBouncer en modo
 * transacción, y mide su costo.
 *
 * Importante: las mediciones se hacen con el rol `aurea_app` (sin BYPASSRLS).
 * `aurea_migrator` es superusuario y saltea RLS, así que no sirve para medir.
 *
 * Uso:
 *   node tools/spikes/rls/spike.mjs seed
 *   node tools/spikes/rls/spike.mjs bench [pool]
 *   node tools/spikes/rls/spike.mjs leak
 */
import { Client } from "pg";

const ADMIN = {
  host: "127.0.0.1",
  port: 5432,
  database: "aurea",
  user: "aurea_migrator",
  password: "dev_migrator_cambiar",
};
const APP = {
  host: "127.0.0.1",
  port: 5432,
  database: "aurea",
  user: "aurea_app",
  password: "dev_app_cambiar",
};
const APP_POOLED = { ...APP, port: 6432 };

const TENANTS = 1000;
const ROWS_PER_TENANT = 5000;

function tenantId(i) {
  return `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
}

async function connect(target, label) {
  const c = new Client(target);
  await c.connect();
  console.log(`conectado a ${label} (${target.host}:${target.port} como ${target.user})`);
  return c;
}

async function seed() {
  const db = await connect(ADMIN, "directo (admin)");
  const t0 = Date.now();

  await db.query(`DROP SCHEMA IF EXISTS spike CASCADE; CREATE SCHEMA spike;`);
  await db.query(`
    CREATE TABLE spike.patient (
      tenant_id uuid NOT NULL,
      id uuid NOT NULL,
      full_name text NOT NULL,
      document text,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, id)
    );
    CREATE TABLE spike.appointment (
      tenant_id uuid NOT NULL,
      id uuid NOT NULL,
      patient_id uuid NOT NULL,
      branch_id int NOT NULL,
      starts_at timestamptz NOT NULL,
      PRIMARY KEY (tenant_id, id)
    );
  `);

  console.log("insertando 1000 negocios x 2500 pacientes + 2500 turnos...");
  await db.query(`
    INSERT INTO spike.patient (tenant_id, id, full_name, document, created_at)
    SELECT ('00000000-0000-4000-8000-' || lpad(t::text, 12, '0'))::uuid,
           gen_random_uuid(),
           (ARRAY['Ana','Bruno','Carla','Diego','Elena','Fabio','Gloria','Hugo','Irene','Juan'])[1 + (g % 10)]
             || ' ' ||
             (ARRAY['Gómez','Pérez','Rodríguez','Fernández','López','Martínez','Sosa','Romero'])[1 + (g % 8)],
           lpad((g % 99999999)::text, 8, '0'),
           now() - (g % 365) * interval '1 day'
    FROM generate_series(1, ${TENANTS}) t,
         LATERAL generate_series(1, ${Math.floor(ROWS_PER_TENANT / 2)}) g
  `);

  await db.query(`
    INSERT INTO spike.appointment (tenant_id, id, patient_id, branch_id, starts_at)
    SELECT p.tenant_id, gen_random_uuid(), p.id, (abs(hashtext(p.id::text)) % 4) + 1,
           now() - (abs(hashtext(p.id::text)) % 2160) * interval '1 hour'
    FROM spike.patient p
  `);

  await db.query(
    `CREATE INDEX patient_name_trgm ON spike.patient USING gin (full_name gin_trgm_ops)`,
  );
  await db.query(
    `CREATE INDEX appointment_range ON spike.appointment (tenant_id, branch_id, starts_at)`,
  );
  await db.query(`ANALYZE spike.patient; ANALYZE spike.appointment;`);

  const { rows } = await db.query(`
    SELECT (SELECT count(*) FROM spike.patient) AS pacientes,
           (SELECT count(*) FROM spike.appointment) AS turnos
  `);
  console.log(
    `cargado en ${((Date.now() - t0) / 1000).toFixed(1)}s: ${rows[0].pacientes} pacientes, ${rows[0].turnos} turnos`,
  );
  await db.end();
}

async function applyRls(admin) {
  await admin.query(`
    ALTER TABLE spike.patient ENABLE ROW LEVEL SECURITY;
    ALTER TABLE spike.patient FORCE ROW LEVEL SECURITY;
    ALTER TABLE spike.appointment ENABLE ROW LEVEL SECURITY;
    ALTER TABLE spike.appointment FORCE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS tenant_isolation ON spike.patient;
    CREATE POLICY tenant_isolation ON spike.patient
      USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

    DROP POLICY IF EXISTS tenant_isolation ON spike.appointment;
    CREATE POLICY tenant_isolation ON spike.appointment
      USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
  `);
  await admin.query(`GRANT USAGE ON SCHEMA spike TO aurea_app, aurea_ro`);
  await admin.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA spike TO aurea_app`,
  );
  await admin.query(`GRANT SELECT ON ALL TABLES IN SCHEMA spike TO aurea_ro`);
}

function percentile(sorted, p) {
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function summarise(times) {
  times.sort((a, b) => a - b);
  return {
    p50: +percentile(times, 50).toFixed(2),
    p95: +percentile(times, 95).toFixed(2),
    p99: +percentile(times, 99).toFixed(2),
  };
}

const BUSQUEDA = `SELECT count(*) FROM spike.patient WHERE full_name ILIKE $1`;
const RANGO = `SELECT count(*) FROM spike.appointment WHERE branch_id = $1 AND starts_at BETWEEN $2 AND $3`;

// Equivalentes con filtro explícito de negocio: aíslan el costo real de la política.
const BUSQUEDA_BASE = `SELECT count(*) FROM spike.patient WHERE tenant_id = $1 AND full_name ILIKE $2`;
const RANGO_BASE = `SELECT count(*) FROM spike.appointment WHERE tenant_id = $1 AND branch_id = $2 AND starts_at BETWEEN $3 AND $4`;

async function measurePlain(db, sql, params, iterations = 100) {
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const started = process.hrtime.bigint();
    await db.query(sql, params);
    times.push(Number(process.hrtime.bigint() - started) / 1e6);
  }
  return summarise(times);
}

async function measureWithRls(db, sql, params, tenant, iterations = 100) {
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const started = process.hrtime.bigint();
    await db.query("BEGIN");
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [tenant]);
    await db.query(sql, params);
    await db.query("COMMIT");
    times.push(Number(process.hrtime.bigint() - started) / 1e6);
  }
  return summarise(times);
}

async function bench() {
  const usePool = process.argv[3] === "pool";
  const target = usePool ? APP_POOLED : APP;
  const label = usePool ? "pgbouncer (transaction)" : "directo";

  const admin = await connect(ADMIN, "admin (DDL)");

  // permisos primero: la medición base también necesita que la app pueda leer
  await admin.query(`GRANT USAGE ON SCHEMA spike TO aurea_app`);
  await admin.query(`GRANT SELECT ON ALL TABLES IN SCHEMA spike TO aurea_app`);

  const db = await connect(target, label);

  const tenant = tenantId(7);
  const pBusqueda = ["%ana%"];
  const pRango = [2, new Date(Date.now() - 30 * 86400_000), new Date()];

  await admin.query(`ALTER TABLE spike.patient DISABLE ROW LEVEL SECURITY`);
  await admin.query(`ALTER TABLE spike.appointment DISABLE ROW LEVEL SECURITY`);
  const sinRls = {
    busqueda: await measurePlain(db, BUSQUEDA_BASE, [tenant, "%ana%"]),
    rango: await measurePlain(db, RANGO_BASE, [
      tenant,
      2,
      new Date(Date.now() - 30 * 86400_000),
      new Date(),
    ]),
  };

  await applyRls(admin);
  const conRls = {
    busqueda: await measureWithRls(db, BUSQUEDA, pBusqueda, tenant),
    rango: await measureWithRls(db, RANGO, pRango, tenant),
  };

  console.log(JSON.stringify({ target: label, sinRls, conRls }, null, 2));
  await db.end();
  await admin.end();
}

async function leak() {
  const admin = await connect(ADMIN, "admin (DDL)");
  await applyRls(admin);
  const target = process.argv[3] === "pool" ? APP_POOLED : APP;
  const db = await connect(
    target,
    process.argv[3] === "pool" ? "app via pgbouncer" : "app directo",
  );

  const a = tenantId(1);
  const b = tenantId(2);
  const results = {};

  const sinContexto = await db.query("SELECT count(*)::int AS n FROM spike.patient");
  results.sinContexto_filas = sinContexto.rows[0].n;

  await db.query("BEGIN");
  await db.query("SELECT set_config('app.tenant_id', $1, true)", [a]);
  const propio = await db.query(
    "SELECT count(*)::int AS n, count(DISTINCT tenant_id)::int AS negocios FROM spike.patient",
  );
  await db.query("COMMIT");
  results.conContexto = propio.rows[0];

  await db.query("BEGIN");
  await db.query("SELECT set_config('app.tenant_id', $1, true)", [a]);
  const cruzado = await db.query(
    "SELECT count(*)::int AS n FROM spike.patient WHERE tenant_id = $1",
    [b],
  );
  await db.query("COMMIT");
  results.cruzado_filas = cruzado.rows[0].n;

  console.log(JSON.stringify(results, null, 2));
  await db.end();
  await admin.end();
}

async function concurrent() {
  const { Pool } = await import("pg");
  const pool = new Pool({ ...APP_POOLED, max: 20 });
  console.log("pool de 20 conexiones, 40 tareas concurrentes sobre 40 negocios distintos");

  const tareas = Array.from({ length: 40 }, (_, i) => (i % 40) + 1);
  const resultados = await Promise.all(
    tareas.map(async (n) => {
      const esperado = tenantId(n);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [esperado]);
        const r = await client.query(
          "SELECT count(*)::int AS filas, count(DISTINCT tenant_id)::int AS negocios, min(tenant_id::text) AS visto FROM spike.patient",
        );
        await client.query("COMMIT");
        const row = r.rows[0];
        return {
          correcto: row.negocios === 1 && row.visto === esperado && row.filas === 2500,
          filas: row.filas,
          negocios: row.negocios,
          esperado,
          visto: row.visto,
        };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        return { correcto: false, error: error.message, esperado };
      } finally {
        client.release();
      }
    }),
  );

  const fallos = resultados.filter((r) => !r.correcto);
  console.log(
    JSON.stringify(
      { tareas: resultados.length, correctas: resultados.length - fallos.length, fallos },
      null,
      2,
    ),
  );
  await pool.end();
}

const cmd = process.argv[2];
if (cmd === "seed") await seed();
else if (cmd === "bench") await bench();
else if (cmd === "leak") await leak();
else if (cmd === "concurrent") await concurrent();
else {
  console.error("uso: node tools/spikes/rls/spike.mjs seed|bench [pool]|leak");
  process.exit(1);
}
