/** Crea una venta impaga para que la pantalla de cobros tenga deuda real. */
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
const ramas = await (await fetch(`${base}/v1/org/branches`, { headers: auth })).json();
const rama = ramas.branches[0];
const pacientes = await (await fetch(`${base}/v1/crm/patients?limit=3`, { headers: auth })).json();

for (const [indice, paciente] of pacientes.patients.slice(0, 2).entries()) {
  const quote = await (
    await fetch(`${base}/v1/sales/quotes`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ branchId: rama.id, patientId: paciente.id }),
    })
  ).json();

  await fetch(`${base}/v1/sales/quotes/${quote.quoteId}/lines`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      description: indice === 0 ? "Radiofrecuencia facial" : "Peeling químico",
      quantity: 1,
      unitPrice: indice === 0 ? "520.00" : "380.00",
    }),
  });

  const venta = await (
    await fetch(`${base}/v1/sales/quotes/${quote.quoteId}/convert`, {
      method: "POST",
      headers: auth,
    })
  ).json();

  await fetch(`${base}/v1/finance/charges`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      saleId: venta.saleId,
      patientId: paciente.id,
      amount: (Number(venta.totalMinor) / 100).toFixed(2),
    }),
  });
}

console.log("ventas impagas creadas");
process.exit(0);
