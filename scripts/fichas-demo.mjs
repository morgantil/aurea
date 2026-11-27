/** Crea una plantilla y una ficha firmada para el negocio de demostración. */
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

const plantilla = await fetch(`${base}/v1/records/templates`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    code: "evolucion-demo",
    name: "Evolución",
    specialty: "Estética",
    fields: [
      { key: "motivo", label: "Motivo de consulta", type: "text", required: true },
      { key: "alergias", label: "Alergias conocidas", type: "text", required: true },
      { key: "observaciones", label: "Observaciones", type: "text", required: false },
    ],
  }),
});
const textoPlantilla = await plantilla.text();
console.log("plantilla", plantilla.status, textoPlantilla.slice(0, 160));

let templateId = null;
try {
  templateId = JSON.parse(textoPlantilla).templateId;
} catch {
  templateId = null;
}

if (!templateId) {
  const lista = await (await fetch(`${base}/v1/records/templates`, { headers: auth })).json();
  templateId = lista.templates?.[0]?.id ?? null;
}

const ramas = await (await fetch(`${base}/v1/org/branches`, { headers: auth })).json();
const rama = ramas.branches[0];
const pacientes = await (await fetch(`${base}/v1/crm/patients?limit=1`, { headers: auth })).json();
const paciente = pacientes.patients[0];

const ficha = await fetch(`${base}/v1/records`, {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    patientId: paciente.id,
    branchId: rama.id,
    templateId,
    professionalId: login.userId,
    content: {
      motivo: "Control de rutina",
      alergias: "ninguna",
      observaciones: "Piel sin lesiones.",
    },
  }),
});
const textoFicha = await ficha.text();
console.log("ficha", ficha.status, textoFicha.slice(0, 160));

const recordId = JSON.parse(textoFicha).recordId;
const firma = await fetch(`${base}/v1/records/${recordId}/sign`, { method: "POST", headers: auth });
console.log("firma", firma.status, (await firma.text()).slice(0, 120));
process.exit(0);
