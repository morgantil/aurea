/** Muestra la forma real de GET/GET :id de /v1/platform/tenants (ver `scripts/forma-centros.mjs`). */
const base = "http://127.0.0.1:4000";
const token = process.argv[2];
if (!token) {
  console.error("uso: node scripts/forma-detalle.mjs <token>");
  process.exit(1);
}
const cabecera = { authorization: `Bearer ${token}` };

const lista = await (await fetch(`${base}/v1/platform/tenants`, { headers: cabecera })).json();
const id = lista.tenants[0].id;
const respuesta = await fetch(`${base}/v1/platform/tenants/${id}`, { headers: cabecera });
const datos = await respuesta.json();

console.log("estado http:", respuesta.status);
console.log("claves:", Object.keys(datos));
console.log("cuerpo:", JSON.stringify(datos).slice(0, 400));
process.exit(0);
