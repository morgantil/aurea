/**
 * Borra los negocios que crean las pruebas automáticas.
 *
 * Las pruebas de plataforma dan de alta un negocio por corrida y no lo borraban: cien «Clínica
 * Demo» tapaban los centros reales en la consola. Este script borra **solo** los que tienen una
 * dirección que empieza con `test-`, que es el prefijo que usan las pruebas.
 *
 * Sin `--confirmar` no borra: muestra qué haría.
 *
 * Uso: node tools/db/purgar-pruebas.mjs [--confirmar]
 */
import pg from "pg";

const conexion = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

const confirmar = process.argv.includes("--confirmar");
const cliente = new pg.Client(conexion);

await cliente.connect();
try {
  const { rows } = await cliente.query(
    `SELECT t.id, t.name, r.host
       FROM platform.tenant t
       JOIN platform.tenant_route r ON r.tenant_id = t.id
      WHERE r.host LIKE 'test-%'`,
  );

  if (rows.length === 0) {
    console.log("no hay negocios de prueba para borrar");
    process.exit(0);
  }

  console.log(`negocios de prueba encontrados: ${rows.length}`);
  for (const fila of rows.slice(0, 5)) console.log(`  ${fila.host} (${fila.name})`);
  if (rows.length > 5) console.log(`  … y ${rows.length - 5} más`);

  if (!confirmar) {
    console.log("\nno se borró nada. Repetí con --confirmar para eliminar.");
    process.exit(0);
  }

  const ids = rows.map((fila) => fila.id);
  await cliente.query("BEGIN");
  await cliente.query("DELETE FROM platform.tenant_route WHERE tenant_id = ANY($1)", [ids]);
  await cliente.query("DELETE FROM platform.tenant_module WHERE tenant_id = ANY($1)", [ids]);
  const borrados = await cliente.query(
    "DELETE FROM platform.tenant WHERE id = ANY($1) RETURNING id",
    [ids],
  );
  await cliente.query("COMMIT");

  console.log(`borrados: ${borrados.rowCount}`);
} catch (error) {
  await cliente.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await cliente.end();
}
