/**
 * Pruebas de aceptación de agenda: el turno no se puede superponer, ni desde la aplicación.
 *
 * La prueba central crea dos turnos a la misma hora sobre el mismo profesional y espera 409.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `a9e9da00-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";
const PROFESSIONAL = "a9e9da00-3333-4333-8333-a9e9da00a9e9";
const RESOURCE = "a9e9da00-4444-4444-8444-a9e9da00a9e9";

let patientId = "";
let serviceId = "";
let appointmentId = "";
const manana = new Date(Date.now() + 86_400_000);
const fecha = `${manana.toISOString().slice(0, 10)}T14:00:00.000Z`;

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Turno Prueba", document: `T${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "consulta", name: "Consulta", durationMinutes: 60, price: "300.00" },
  });
  serviceId = servicio.json().serviceId;

  // profesional y recurso
  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1, $2, $3, 'Dra. Prueba')`,
      [tenantId, PROFESSIONAL, BRANCH],
    );
    await tx.query(
      `INSERT INTO scheduling.resource (tenant_id, id, branch_id, name)
       VALUES ($1, $2, $3, 'Gabinete 1')`,
      [tenantId, RESOURCE, BRANCH],
    );
  });
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("agenda", () => {
  it("crea un turno", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        resourceId: RESOURCE,
        startsAt: fecha,
        durationMinutes: 60,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    appointmentId = response.json().appointmentId;
  });

  it("rechaza el mismo horario para el mismo profesional", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        resourceId: RESOURCE,
        startsAt: fecha,
        durationMinutes: 60,
      },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().detail).toContain("ocupado");
  });

  it("la agenda del día devuelve el turno con sus datos", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/agenda?branchId=${BRANCH}&day=${fecha.slice(0, 10)}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const turno = response.json().appointments.find((a: { id: string }) => a.id === appointmentId);
    expect(turno).toMatchObject({ status: "scheduled", patient_name: "Turno Prueba" });
  });

  it("cancelar libera el horario y permite agendar de nuevo", async () => {
    const cancelado = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${appointmentId}/status`,
      headers,
      payload: { status: "cancelled", reason: "la paciente avisó" },
    });
    expect(cancelado.statusCode).toBe(200);

    const nuevo = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: fecha,
        durationMinutes: 60,
      },
    });
    expect(nuevo.statusCode, JSON.stringify(nuevo.json())).toBe(201);
  });

  it("rechaza una transición de estado inválida", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${appointmentId}/status`,
      headers,
      payload: { status: "attended" },
    });
    expect(response.statusCode).toBe(412);
  });

  it("la disponibilidad no ofrece el horario ocupado", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${PROFESSIONAL}&dayStart=${fecha.slice(0, 10)}T13:00:00.000Z&dayEnd=${fecha.slice(0, 10)}T16:00:00.000Z&durationMinutes=60`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const slots = response.json().slots as string[];
    expect(slots.some((slot) => slot.startsWith(`${fecha.slice(0, 10)}T14:00`))).toBe(false);
    expect(slots.some((slot) => slot.startsWith(`${fecha.slice(0, 10)}T15:00`))).toBe(true);
  });
});
