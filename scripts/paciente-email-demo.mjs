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
const alta = await fetch(`${base}/v1/crm/patients`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    fullName: "Lucía Fernández",
    document: "33111222",
    email: "lucia.fernandez@ejemplo.test",
    phone: "1140002222",
  }),
});
console.log("paciente con correo", alta.status, (await alta.text()).slice(0, 100));
process.exit(0);
