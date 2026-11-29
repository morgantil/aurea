/**
 * Deja los datos de demostración en estado conocido.
 *
 * Las pruebas automáticas ensucian la base: agendan turnos, cambian el teléfono del primer paciente,
 * agregan versiones a la ficha y crean negocios. Un QA que reciba eso va a reportar como defectos
 * cosas que son nuestras pruebas.
 *
 * **Solo borra filas del negocio de demostración**, una por una y acotadas por `tenant_id`. Nunca un
 * TRUNCATE: eso se llevaría por delante los datos de los negocios reales que convivan en la base.
 *
 * Uso: node tools/db/datos-frescos.mjs
 */
import { spawnSync } from "node:child_process";
import pg from "pg";

const DEMO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const EXCLUIDOS = new Set(["public", "platform", "information_schema", "pg_catalog"]);

const conexion = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

const cliente = new pg.Client(conexion);
/* Las funciones se declaran con `function`, así que se pueden usar antes de su definición. */
await cliente.connect();

try {
  const existe = await cliente.query("SELECT 1 FROM app.branch WHERE tenant_id = $1 LIMIT 1", [
    DEMO,
  ]);
  if (existe.rowCount === 0) {
    // base recién creada o ya limpia: se sigue, las semillas crean todo
    await cliente.end();
    console.log("el negocio demo no tenía datos: se siembra de cero");
    semilla("scripts/instalar.mjs");
    await asegurarUsuarioDemo();
    await asegurarSucursal();
    semilla("scripts/datos-demo.mjs");
    semilla("scripts/inventario-demo.mjs");
    semilla("scripts/comunicacion-demo.mjs");
    semilla("scripts/fichas-demo.mjs");
    console.log("\ndatos frescos listos. Credenciales: demo@aurea.local / arbet-clinica-2026-ok");
    process.exit(0);
    process.exit(0);
  }

  const { rows } = await cliente.query(
    `SELECT table_schema, table_name
       FROM information_schema.columns
      WHERE column_name = 'tenant_id'
        AND table_schema NOT IN (${[...EXCLUIDOS].map((_, i) => `$${i + 1}`).join(", ")})`,
    [...EXCLUIDOS],
  );
  const tablas = rows.map((fila) => `"${fila.table_schema}"."${fila.table_name}"`);
  console.log(`tablas de negocio: ${tablas.length}`);

  // borrado por aproximación: se repite hasta que no quede nada y las claves foráneas lo permitan
  let total = 0;
  for (let pasada = 1; pasada <= 8; pasada++) {
    let borradas = 0;
    for (const tabla of tablas) {
      try {
        const r = await cliente.query(`DELETE FROM ${tabla} WHERE tenant_id = $1`, [DEMO]);
        borradas += r.rowCount ?? 0;
      } catch {
        // la tabla todavía tiene hijos: se resuelve en la pasada siguiente
      }
    }
    total += borradas;
    if (borradas === 0) break;
  }
  console.log(`filas del negocio demo borradas: ${total}`);

  const pruebas = await cliente.query(
    "DELETE FROM platform.tenant_route WHERE host LIKE 'test-%' RETURNING tenant_id",
  );
  if ((pruebas.rowCount ?? 0) > 0) {
    const ids = pruebas.rows.map((fila) => fila.tenant_id);
    await cliente.query("DELETE FROM platform.tenant_module WHERE tenant_id = ANY($1)", [ids]);
    await cliente.query("DELETE FROM platform.tenant WHERE id = ANY($1)", [ids]);
    console.log(`negocios de prueba borrados: ${pruebas.rowCount}`);
  }
} finally {
  await cliente.end();
}

/** Las semillas se corren tal cual: si una falla, se ve su salida y el proceso termina mal. */
function semilla(script) {
  console.log(`\n— ${script}`);
  const resultado = spawnSync(process.execPath, [script], { stdio: "inherit" });
  if (resultado.status !== 0) {
    console.error(`falló ${script} (código ${resultado.status})`);
    process.exit(1);
  }
}

semilla("scripts/instalar.mjs");

/**
 * El usuario de demostración se crea por la API: así la clave queda con el mismo hash que usa el
 * sistema. `instalar.mjs` solo imprime el comando, no lo ejecuta.
 */
/**
 * Un negocio sin sucursal no sirve: se crea la entidad legal y la sucursal inicial por la API.
 * Se hace acá porque `instalar.mjs` solo explica cómo hacerlo a mano.
 */
async function asegurarSucursal() {
  const login = await fetch("http://127.0.0.1:4000/v1/auth/login", {
    method: "POST",
    headers: { "x-tenant-id": DEMO, "content-type": "application/json" },
    body: JSON.stringify({ email: "demo@aurea.local", password: "arbet-clinica-2026-ok" }),
  });
  if (!login.ok) {
    console.error(`no se pudo ingresar como demo (HTTP ${login.status})`);
    process.exit(1);
  }
  const sesion = await login.json();
  const auth = {
    "x-tenant-id": DEMO,
    "x-user-id": sesion.userId,
    authorization: `Bearer ${sesion.token}`,
    "content-type": "application/json",
  };

  const entidad = await fetch("http://127.0.0.1:4000/v1/org/legal-entities", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      legalName: "Estética Demo SRL",
      taxId: "30-71234567-8",
      taxCondition: "responsable_inscripto",
    }),
  });
  if (!entidad.ok) {
    console.error(`no se pudo crear la entidad legal (HTTP ${entidad.status})`);
    process.exit(1);
  }
  const { id: legalEntityId } = await entidad.json();

  for (const nombre of ["Sede Centro", "Sede Norte", "Sede Ñandú"]) {
    const rama = await fetch("http://127.0.0.1:4000/v1/org/branches", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        name: nombre,
        legalEntityId,
        timeZone: "America/Argentina/Buenos_Aires",
      }),
    });
    if (!rama.ok) {
      console.error(`no se pudo crear la sucursal ${nombre} (HTTP ${rama.status})`);
      process.exit(1);
    }
  }
  console.log("negocio demo: entidad legal y 3 sucursales creadas");
}

async function asegurarUsuarioDemo() {
  const yaEntra = await fetch("http://127.0.0.1:4000/v1/auth/login", {
    method: "POST",
    headers: { "x-tenant-id": DEMO, "content-type": "application/json" },
    body: JSON.stringify({ email: "demo@aurea.local", password: "arbet-clinica-2026-ok" }),
  }).catch(() => null);

  if (yaEntra?.ok) {
    console.log("usuario demo: ya existía");
    return;
  }

  const respuesta = await fetch("http://127.0.0.1:4000/v1/iam/users", {
    method: "POST",
    headers: { "x-tenant-id": DEMO, "content-type": "application/json" },
    body: JSON.stringify({
      email: "demo@aurea.local",
      fullName: "Demo AUREA",
      password: "arbet-clinica-2026-ok",
    }),
  }).catch(() => null);

  if (!respuesta) {
    console.error("no se pudo hablar con la API en :4000; levantala antes de correr esto");
    process.exit(1);
  }
  if (respuesta.status === 201 || respuesta.status === 409) {
    console.log(`usuario demo: ${respuesta.status === 201 ? "creado" : "ya existía"}`);
    return;
  }
  console.error(`no se pudo crear el usuario demo (HTTP ${respuesta.status})`);
  process.exit(1);
}

await asegurarUsuarioDemo();
await asegurarSucursal();
semilla("scripts/datos-demo.mjs");
semilla("scripts/inventario-demo.mjs");
semilla("scripts/comunicacion-demo.mjs");
semilla("scripts/fichas-demo.mjs");

console.log("\ndatos frescos listos. Credenciales: demo@aurea.local / arbet-clinica-2026-ok");
process.exit(0);
