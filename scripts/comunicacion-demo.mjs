/** Crea una plantilla de recordatorio para el negocio de demostración. */
const base = "http://127.0.0.1:4000";
const tenant = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const headers = { "x-tenant-id": tenant, "content-type": "application/json" };

const login = await (
  await fetch(`${base}/v1/auth/login`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: "demo@aurea.local", password: "arbet-clinica-2026-ok" }),
  })
).json();
const auth = { ...headers, authorization: `Bearer ${login.token}`, "x-user-id": login.userId };

const plantilla = await fetch(`${base}/v1/comms/templates`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    code: "recordatorio-turno",
    channel: "email",
    kind: "transactional",
    subject: "Tu turno de {{tratamiento}}",
    body: "Hola {{nombre}}, te esperamos el {{fecha}} para tu {{tratamiento}}.",
  }),
});
console.log("plantilla", plantilla.status, (await plantilla.text()).slice(0, 160));

const promo = await fetch(`${base}/v1/comms/templates`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    code: "promo-invierno",
    channel: "email",
    kind: "marketing",
    subject: "Promo de invierno",
    body: "Hola {{nombre}}, 20 % en tratamientos faciales este mes.",
  }),
});
console.log("promo", promo.status);
process.exit(0);
