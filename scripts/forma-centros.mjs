/** Muestra la forma real de GET /v1/platform/tenants para ajustar el mapeo de la consola. */
const base = "http://127.0.0.1:4000";
const token = process.argv[2];
if (!token) {
  console.error("uso: node scripts/forma-centros.mjs <token>");
  process.exit(1);
}

const respuesta = await fetch(`${base}/v1/platform/tenants`, {
  headers: { authorization: `Bearer ${token}` },
});
const datos = await respuesta.json();

console.log("estado http:", respuesta.status);
console.log("claves de nivel superior:", Object.keys(datos));

const lista = Array.isArray(datos) ? datos : (datos.tenants ?? []);
console.log("cantidad:", lista.length);
console.log("claves de una fila:", Object.keys(lista[0] ?? {}));
console.log("primera fila:", JSON.stringify(lista[0], null, 2));
process.exit(0);
