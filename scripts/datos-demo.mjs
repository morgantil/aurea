/**
 * Datos de demostración para las capturas.
 *
 * Se hace por HTTP, igual que lo haría la interfaz: si esto funciona, la pantalla tiene datos
 * reales, no un arreglo de mentira.
 */
const base = "http://127.0.0.1:4000";
const tenant = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const email = "demo@aurea.local";
const password = "arbet-clinica-2026-ok";

const headers = { "x-tenant-id": tenant, "content-type": "application/json" };

async function json(ruta, init = {}) {
  const respuesta = await fetch(`${base}${ruta}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });
  const texto = await respuesta.text();
  let cuerpo = null;
  try {
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    cuerpo = texto;
  }
  return { ok: respuesta.ok, status: respuesta.status, cuerpo };
}

const login = await json("/v1/auth/login", {
  method: "POST",
  body: JSON.stringify({ email, password }),
});
if (!login.ok) {
  console.error("login falló", login.status, login.cuerpo);
  process.exit(1);
}

const auth = {
  authorization: `Bearer ${login.cuerpo.token}`,
  "x-user-id": login.cuerpo.userId,
};

const sucursales = await json("/v1/org/branches", { headers: auth });
const branch = sucursales.cuerpo.branches.find((rama) => rama.active);
if (!branch) {
  console.error("el negocio no tiene sucursales");
  process.exit(1);
}

const servicio = await json("/v1/catalog/services", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    code: `limpieza-demo-${Date.now().toString().slice(-5)}`,
    name: "Limpieza facial",
    durationMinutes: 60,
    price: "450.00",
    branchId: branch.id,
  }),
});

// el profesional no tiene endpoint propio: se inserta con el rol de migración, que saltea RLS
const profesional = crypto.randomUUID();
{
  const fs = await import("node:fs");
  const entorno = fs.readFileSync(".env", "utf8");
  const password = entorno.match(/POSTGRES_PASSWORD=(.*)/)?.[1]?.trim();
  const pg = await import("pg");
  const cliente = new pg.Client({
    host: "127.0.0.1",
    port: 5432,
    database: "aurea",
    user: "aurea_migrator",
    password,
  });
  await cliente.connect();
  await cliente.query(
    `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
     VALUES ($1,$2,$3,'Dra. Sofía Ruiz') ON CONFLICT DO NOTHING`,
    [tenant, profesional, branch.id],
  );
  await cliente.end();
}

const pacientes = ["Ana Gómez", "Bruno Pérez", "Carla Ruiz", "Diego Sosa"];
let creados = 0;

for (const [indice, nombre] of pacientes.entries()) {
  const paciente = await json("/v1/crm/patients", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      fullName: nombre,
      document: `30${Date.now().toString().slice(-6)}${indice}`,
    }),
  });
  if (!paciente.ok) continue;

  // instante relativo a "ahora", no a una hora fija del día: una hora fija del tipo "10:00" queda
  // en el pasado apenas se corre el script después de esa hora, y entonces no se crea nada.
  const hora = new Date(Date.now() + (5 + indice * 70) * 60_000).toISOString();
  const turno = await json("/v1/scheduling/appointments", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      branchId: branch.id,
      patientId: paciente.cuerpo.patientId,
      serviceId: servicio.cuerpo.serviceId,
      professionalId: profesional,
      startsAt: hora,
      durationMinutes: 60,
    }),
  });
  if (turno.ok) creados += 1;
  if (turno.ok && indice === 0) {
    await json(`/v1/scheduling/appointments/${turno.cuerpo.appointmentId}/status`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ status: "confirmed" }),
    });
  }
  if (turno.ok && indice === 1) {
    await json(`/v1/scheduling/appointments/${turno.cuerpo.appointmentId}/status`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ status: "in_room" }),
    });
  }
}

// caja abierta con dos cobros
const abierta = await json(`/v1/finance/cash/branch/${branch.id}`, { headers: auth });
let cajaId = abierta.ok ? abierta.cuerpo.cashSessionId : null;
if (!cajaId) {
  const nueva = await json("/v1/finance/cash/open", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ branchId: branch.id, opening: "100.00" }),
  });
  cajaId = nueva.ok ? nueva.cuerpo.cashSessionId : null;
}

const pacientesDemo = await json("/v1/crm/patients?limit=4", { headers: auth });
const primero = pacientesDemo.cuerpo.patients?.[0];
if (primero) {
  await json("/v1/finance/payments", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      patientId: primero.id,
      branchId: branch.id,
      method: "cash",
      amount: "450.00",
    }),
  });
  await json("/v1/finance/payments", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      patientId: primero.id,
      branchId: branch.id,
      method: "card",
      amount: "300.00",
    }),
  });
}

console.log(JSON.stringify({ sucursal: branch.name, turnos: creados, caja: Boolean(cajaId) }));

process.exit(0);
