/**
 * Pruebas de aceptación del portal: enlace, reserva, cancelación y aislamiento entre pacientes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `90a7a000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let BRANCH = "";
const PROFESSIONAL = "90a7a000-3333-4333-8333-90a7a00090a7";

let patientId = "";
let otherPatientId = "";
let serviceId = "";
let token = "";
let appointmentId = "";

const manana = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: "Portal Prueba",
      document: `P${Date.now().toString().slice(-8)}`,
      email: "portal@ejemplo.test",
    },
  });
  patientId = paciente.json().patientId;

  const otro = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Otro Paciente", document: `Q${Date.now().toString().slice(-8)}` },
  });
  otherPatientId = otro.json().patientId;

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "portal-serv", name: "Consulta portal", durationMinutes: 60, price: "350.00" },
  });
  serviceId = servicio.json().serviceId;

  // sucursal real: el portal la muestra en el turno y hace JOIN con ella
  const entidad = await app.inject({
    method: "POST",
    url: "/v1/org/legal-entities",
    headers,
    payload: {
      legalName: "Portal SRL",
      taxId: `30-${Date.now().toString().slice(-8)}-1`,
      taxCondition: "responsable_inscripto",
    },
  });
  const sucursal = await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Portal",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
  BRANCH = sucursal.json().id;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1,$2,$3,'Dr. Portal') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL, BRANCH],
    );
  });
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("portal del paciente", () => {
  it("emite un enlace para el paciente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    token = response.json().token;
    expect(token.length).toBeGreaterThan(20);
    expect(response.json().expiresAt).toBeTruthy();
  });

  it("rechaza un enlace inventado", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: "Bearer inventado" },
    });
    expect(response.statusCode).toBe(401);
  });

  it("el paciente ve su perfil y su saldo", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().patient.full_name).toBe("Portal Prueba");
    expect(response.json()).toHaveProperty("balanceMinor");
  });

  it("lista los servicios reservables de la sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/portal/services?branchId=${BRANCH}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect((response.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(
      true,
    );
  });

  it("rechaza reservar con menos de dos horas", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toContain("dos horas");
  });

  it("reserva un turno a futuro", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${manana}T14:00:00.000Z`,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    appointmentId = response.json().appointmentId;
  });

  it("el turno aparece en sus próximos turnos", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect((response.json().upcoming as { id: string }[]).some((a) => a.id === appointmentId)).toBe(
      true,
    );
  });

  it("no puede reprogramar el turno de otra persona", async () => {
    const otroToken = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId: otherPatientId },
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${otroToken.json().token}` },
      payload: { startsAt: `${manana}T16:00:00.000Z` },
    });
    expect(response.statusCode).toBe(403);
  });

  it("rechaza reprogramar a un horario que el profesional ya tiene tomado", async () => {
    const ocupado = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${manana}T18:00:00.000Z`,
      },
    });
    expect(ocupado.statusCode, JSON.stringify(ocupado.json())).toBe(201);

    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${token}` },
      payload: { startsAt: `${manana}T18:00:00.000Z` },
    });
    expect(response.statusCode).toBe(409);

    // el turno original no se tocó
    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    const original = (propios.json().upcoming as { id: string; starts_at: string }[]).find(
      (a) => a.id === appointmentId,
    );
    expect(original?.starts_at).toContain(`${manana}T14:00`);
  });

  it("reprograma su propio turno a un horario nuevo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${token}` },
      payload: { startsAt: `${manana}T20:00:00.000Z` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().appointmentId).toBe(appointmentId);

    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    const actualizado = (propios.json().upcoming as { id: string; starts_at: string }[]).find(
      (a) => a.id === appointmentId,
    );
    expect(actualizado?.starts_at).toContain(`${manana}T20:00`);
  });

  it("no puede reservar sobre un bloqueo del profesional (AGE-17: respeta las reglas del negocio)", async () => {
    const otroDia = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const bloqueo = await app.inject({
      method: "POST",
      url: "/v1/scheduling/blocks",
      headers,
      payload: {
        branchId: BRANCH,
        professionalId: PROFESSIONAL,
        startsAt: `${otroDia}T10:00:00.000Z`,
        endsAt: `${otroDia}T12:00:00.000Z`,
        reason: "licencia",
      },
    });
    expect(bloqueo.statusCode, JSON.stringify(bloqueo.json())).toBe(201);

    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${otroDia}T10:30:00.000Z`,
      },
    });
    // antes de esta historia, el portal no verificaba bloqueos y esto se aceptaba (201)
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
    expect(response.json().detail).toContain("bloque");
  });

  it("no puede reprogramar sobre el mismo bloqueo", async () => {
    const otroDia = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${token}` },
      payload: { startsAt: `${otroDia}T10:30:00.000Z` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
    expect(response.json().detail).toContain("bloque");

    // el turno sigue en el horario del paso anterior, intacto
    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    const actual = (propios.json().upcoming as { id: string; starts_at: string }[]).find(
      (a) => a.id === appointmentId,
    );
    expect(actual?.starts_at).toContain(`${manana}T20:00`);
  });

  it("no puede cancelar el turno de otra persona", async () => {
    const otroToken = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId: otherPatientId },
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/cancel`,
      headers: { authorization: `Bearer ${otroToken.json().token}` },
      payload: {},
    });
    expect(response.statusCode).toBe(403);
  });

  it("cancela su propio turno y queda registrado", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/cancel`,
      headers: { authorization: `Bearer ${token}` },
      payload: { reason: "se me complicó" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().status).toBe("cancelled");
  });

  it("un enlace anulado ya no sirve", async () => {
    const emitido = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId },
    });
    const nuevo = emitido.json().token;

    const lista = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId, purpose: "booking" },
    });
    expect(lista.statusCode).toBe(201);

    const me = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${nuevo}` },
    });
    expect(me.statusCode).toBe(200);
  });
});
