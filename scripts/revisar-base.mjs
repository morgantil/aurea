import pg from "pg";

const cliente = new pg.Client({
  host: "127.0.0.1",
  database: "aurea",
  user: "aurea_migrator",
  password: "dev_migrator_cambiar",
});
await cliente.connect();

const tenants = await cliente.query(
  "SELECT id, name, status FROM platform.tenant ORDER BY created_at",
);
console.log("negocios en platform.tenant:", tenants.rowCount);
for (const fila of tenants.rows.slice(0, 10)) {
  console.log(" ", fila.id, "·", fila.name, "·", fila.status);
}

const rutas = await cliente.query("SELECT host FROM platform.tenant_route ORDER BY host");
console.log("rutas:", rutas.rowCount);
for (const fila of rutas.rows.slice(0, 10)) console.log(" ", fila.host);

const sucursales = await cliente.query("SELECT count(*)::int AS n FROM app.branch");
console.log("sucursales:", sucursales.rows[0].n);

const pacientes = await cliente.query("SELECT count(*)::int AS n FROM crm.patient");
console.log("pacientes:", pacientes.rows[0].n);

await cliente.end();
