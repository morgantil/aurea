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
const RESOURCE_B = "a9e9da00-6666-4666-8666-a9e9da00a9e9";
const RESOURCE_C = "a9e9da00-dddd-4ddd-8ddd-a9e9da00a9e9";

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
    await tx.query(
      `INSERT INTO scheduling.resource (tenant_id, id, branch_id, name, kind)
       VALUES ($1, $2, $3, 'Equipo HIFU', 'equipment')`,
      [tenantId, RESOURCE_B, BRANCH],
    );
    await tx.query(
      `INSERT INTO scheduling.resource (tenant_id, id, branch_id, name, kind)
       VALUES ($1, $2, $3, 'Consultorio 2', 'room')`,
      [tenantId, RESOURCE_C, BRANCH],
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

  it("un turno a las 22:00 de Buenos Aires aparece en la agenda de ESE día, aunque en UTC ya sea el día siguiente (regresión)", async () => {
    // Postgres compara fechas en UTC si no se le indica una zona: sin la zona horaria de la
    // sucursal, este turno (22:00 locales) quedaba del lado de "mañana" y la agenda de "hoy" se
    // veía vacía desde las 21:00 en adelante, todos los días.
    const diaLocal = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const diaSiguienteUtc = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10);
    const startsAt = `${diaSiguienteUtc}T01:00:00.000Z`; // 22:00 de `diaLocal` en America/Argentina

    const creado = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt,
        durationMinutes: 60,
      },
    });
    expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);

    const agenda = await app.inject({
      method: "GET",
      url: `/v1/scheduling/agenda?branchId=${BRANCH}&day=${diaLocal}`,
      headers,
    });
    expect(agenda.statusCode).toBe(200);
    const turnoAgenda = agenda
      .json()
      .appointments.find((a: { id: string }) => a.id === creado.json().appointmentId);
    expect(turnoAgenda, JSON.stringify(agenda.json())).toBeDefined();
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

describe("horarios, bloqueos, feriados y sobrecupo (HU-027)", () => {
  const OVERBOOK_PROF = "a9e9da00-5555-4555-8555-a9e9da00a9e9";
  const diaBloqueo = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const weekday = new Date(`${diaBloqueo}T12:00:00.000Z`).getUTCDay();
  let headersSinOverbook: Record<string, string>;

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dr. Horario') ON CONFLICT DO NOTHING`,
        [tenantId, OVERBOOK_PROF, BRANCH],
      );
    });

    const hours = await app.inject({
      method: "POST",
      url: "/v1/scheduling/business-hours",
      headers,
      payload: { branchId: BRANCH, weekday, opensAt: "09:00", closesAt: "12:00" },
    });
    expect(hours.statusCode, JSON.stringify(hours.json())).toBe(201);

    await app.inject({
      method: "POST",
      url: "/v1/scheduling/blocks",
      headers,
      payload: {
        branchId: BRANCH,
        professionalId: OVERBOOK_PROF,
        startsAt: `${diaBloqueo}T10:00:00.000Z`,
        endsAt: `${diaBloqueo}T10:30:00.000Z`,
        reason: "licencia",
      },
    });

    // un rol propio con permiso de agendar pero SIN sobrecupo: admin ya tiene todo el catálogo
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: "sin_overbook",
        name: "Sin sobrecupo",
        permissions: [{ permission: "scheduling.appointment.write", scope: "cartera" }],
      },
    });
    const roleId = rol.json().roleId as string;
    const email = `sin-overbook-${Date.now()}@test.aurea`;
    const password = "Pr#ueba-sin-overbook-12345";
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers,
      payload: { email, fullName: "Sin Overbook", password },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: alta.json().userId, roleId },
    });
    // el rol es de alcance "cartera" (HU-095): sin esto, agendar daría 404 por cliente ajeno,
    // no por el sobrecupo que esta prueba quiere ejercitar.
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/owner`,
      headers,
      payload: { ownerUserId: alta.json().userId },
    });
    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantId },
      payload: { email, password },
    });
    headersSinOverbook = {
      "x-tenant-id": tenantId,
      "x-user-id": alta.json().userId,
      authorization: `Bearer ${login.json().token}`,
    };
  });

  it("la disponibilidad respeta el horario de atención y el bloqueo", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${OVERBOOK_PROF}&dayStart=${diaBloqueo}T00:00:00.000Z&dayEnd=${diaBloqueo}T23:00:00.000Z&durationMinutes=30`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const slots = response.json().slots as string[];
    expect(
      slots.every((slot) => slot >= `${diaBloqueo}T09:00` && slot < `${diaBloqueo}T12:00`),
    ).toBe(true);
    expect(slots.some((slot) => slot.startsWith(`${diaBloqueo}T10:00`))).toBe(false);
  });

  it("sin permiso de sobrecupo, agendar sobre el bloqueo se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers: headersSinOverbook,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: OVERBOOK_PROF,
        startsAt: `${diaBloqueo}T10:00:00.000Z`,
        durationMinutes: 15,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
    expect(response.json().detail).toContain("bloqueo");
  });

  it("con permiso de sobrecupo pero sin motivo, se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: OVERBOOK_PROF,
        startsAt: `${diaBloqueo}T10:00:00.000Z`,
        durationMinutes: 15,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(400);
    expect(response.json().detail).toContain("motivo");
  });

  it("con permiso y motivo, el sobrecupo se acepta", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: OVERBOOK_PROF,
        startsAt: `${diaBloqueo}T10:00:00.000Z`,
        durationMinutes: 15,
        overbookReason: "pedido urgente",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
  });

  it("reprogramar también respeta el bloqueo (antes no se verificaba nada al reprogramar)", async () => {
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: OVERBOOK_PROF,
        startsAt: `${diaBloqueo}T11:00:00.000Z`,
        durationMinutes: 15,
      },
    });
    expect(turno.statusCode, JSON.stringify(turno.json())).toBe(201);
    const idParaReprogramar = turno.json().appointmentId;

    const sinPermiso = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${idParaReprogramar}/reschedule`,
      headers: headersSinOverbook,
      payload: { startsAt: `${diaBloqueo}T10:15:00.000Z`, durationMinutes: 15 },
    });
    expect(sinPermiso.statusCode, JSON.stringify(sinPermiso.json())).toBe(412);
    expect(sinPermiso.json().detail).toContain("bloque");

    const conPermiso = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${idParaReprogramar}/reschedule`,
      headers,
      payload: {
        startsAt: `${diaBloqueo}T10:15:00.000Z`,
        durationMinutes: 15,
        overbookReason: "pedido urgente",
      },
    });
    expect(conPermiso.statusCode, JSON.stringify(conPermiso.json())).toBe(200);
  });

  it("un feriado deja la disponibilidad del día en cero", async () => {
    const feriado = await app.inject({
      method: "POST",
      url: "/v1/scheduling/holidays",
      headers,
      payload: { branchId: BRANCH, date: diaBloqueo, name: "Feriado de prueba" },
    });
    expect(feriado.statusCode, JSON.stringify(feriado.json())).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${OVERBOOK_PROF}&dayStart=${diaBloqueo}T00:00:00.000Z&dayEnd=${diaBloqueo}T23:00:00.000Z&durationMinutes=30`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().slots).toEqual([]);
  });

  // ORG-03/HU-102: un feriado del negocio entero (`app.holiday`, sin sucursal) bloquea igual que
  // uno propio de la sucursal (`scheduling.holiday`) — se suman, uno no reemplaza al otro.
  it("un feriado del negocio entero también deja la disponibilidad en cero", async () => {
    const diaFeriadoNacional = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

    const feriado = await app.inject({
      method: "POST",
      url: "/v1/org/holidays",
      headers,
      payload: { day: diaFeriadoNacional, name: "Feriado nacional de prueba" },
    });
    expect(feriado.statusCode, JSON.stringify(feriado.json())).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${OVERBOOK_PROF}&dayStart=${diaFeriadoNacional}T00:00:00.000Z&dayEnd=${diaFeriadoNacional}T23:00:00.000Z&durationMinutes=30`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().slots).toEqual([]);
  });
});

describe("servicios habilitados por profesional (HU-030)", () => {
  const PROF_HABILITADO = "a9e9da00-8888-4888-8888-a9e9da00a9e9";
  let servicioHabilitado = "";
  let servicioNoHabilitado = "";
  let headersSinExcepcion: Record<string, string>;
  const diaServicio = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Especialista') ON CONFLICT DO NOTHING`,
        [tenantId, PROF_HABILITADO, BRANCH],
      );
    });

    // admin ya tiene todo el catálogo (incluido el permiso de excepción): para probar el rechazo
    // hace falta una sesión que tenga permiso de agendar pero NO el de excepción de servicio
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: "sin_excepcion_servicio",
        name: "Sin excepción de servicio",
        permissions: [{ permission: "scheduling.appointment.write", scope: "cartera" }],
      },
    });
    const roleId = rol.json().roleId as string;
    const email = `sin-excepcion-${Date.now()}@test.aurea`;
    const password = "Pr#ueba-sin-excepcion-2026";
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers,
      payload: { email, fullName: "Sin Excepción", password },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: alta.json().userId, roleId },
    });
    // el rol es de alcance "cartera" (HU-095): sin esto, agendar daría 404 por cliente ajeno,
    // no por la excepción de servicio que esta prueba quiere ejercitar.
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/owner`,
      headers,
      payload: { ownerUserId: alta.json().userId },
    });
    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantId },
      payload: { email, password },
    });
    headersSinExcepcion = {
      "x-tenant-id": tenantId,
      "x-user-id": alta.json().userId,
      authorization: `Bearer ${login.json().token}`,
    };

    const a = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `manicura-${Date.now()}`,
        name: "Manicura",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    servicioHabilitado = a.json().serviceId;

    const b = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `depilacion-${Date.now()}`,
        name: "Depilación láser",
        durationMinutes: 30,
        price: "200.00",
      },
    });
    servicioNoHabilitado = b.json().serviceId;
  });

  it("sin declaraciones, cualquier servicio se puede agendar", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: servicioNoHabilitado,
        professionalId: PROF_HABILITADO,
        startsAt: `${diaServicio}T09:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
  });

  it("al habilitar un servicio, uno distinto se rechaza", async () => {
    const habilitar = await app.inject({
      method: "POST",
      url: `/v1/scheduling/professionals/${PROF_HABILITADO}/services`,
      headers,
      payload: { serviceId: servicioHabilitado },
    });
    expect(habilitar.statusCode, JSON.stringify(habilitar.json())).toBe(201);

    const listado = await app.inject({
      method: "GET",
      url: `/v1/scheduling/professionals/${PROF_HABILITADO}/services`,
      headers,
    });
    expect(listado.json().services).toEqual([
      expect.objectContaining({ service_id: servicioHabilitado }),
    ]);

    const permitido = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: servicioHabilitado,
        professionalId: PROF_HABILITADO,
        startsAt: `${diaServicio}T10:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    expect(permitido.statusCode, JSON.stringify(permitido.json())).toBe(201);

    const rechazado = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers: headersSinExcepcion,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: servicioNoHabilitado,
        professionalId: PROF_HABILITADO,
        startsAt: `${diaServicio}T11:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    expect(rechazado.statusCode, JSON.stringify(rechazado.json())).toBe(412);
    expect(rechazado.json().detail).toContain("no está habilitado");
  });

  it("quitar el único servicio habilitado deja al profesional sin restricción otra vez", async () => {
    const quitar = await app.inject({
      method: "DELETE",
      url: `/v1/scheduling/professionals/${PROF_HABILITADO}/services/${servicioHabilitado}`,
      headers,
    });
    expect(quitar.statusCode).toBe(200);

    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: servicioNoHabilitado,
        professionalId: PROF_HABILITADO,
        startsAt: `${diaServicio}T12:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
  });
});

describe("desactivar un profesional también lo desvincula de la agenda (RRH-08)", () => {
  it("deja sus turnos futuros abiertos sin asignar, y no toca uno ya pasado por su estado", async () => {
    const professionalId = "a9e9da00-9999-4999-9999-a9e9da00a9e9";
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Profesional Desactivado') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const dia = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10);
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId,
        startsAt: `${dia}T09:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    const appointmentId = turno.json().appointmentId;

    const baja = await app.inject({
      method: "PATCH",
      url: `/v1/scheduling/professionals/${professionalId}`,
      headers,
      payload: { active: false },
    });
    expect(baja.statusCode, JSON.stringify(baja.json())).toBe(200);
    expect(baja.json().unassignedAppointments).toBe(1);

    const sinAsignar = await app.inject({
      method: "GET",
      url: `/v1/scheduling/appointments/unassigned?branchId=${BRANCH}`,
      headers,
    });
    expect(sinAsignar.json().appointments).toEqual([
      expect.objectContaining({ id: appointmentId }),
    ]);
  });
});

describe("horario propio del profesional, con excepciones por fecha (HU-032)", () => {
  const PROF_PROPIO = "a9e9da00-7777-4777-7777-a9e9da00a9e9";
  // +9 días: lejos de los otros turnos de prueba del archivo, para no pisar horarios de sucursal
  const dia = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
  const weekday = new Date(`${dia}T12:00:00.000Z`).getUTCDay();

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Horario Propio') ON CONFLICT DO NOTHING`,
        [tenantId, PROF_PROPIO, BRANCH],
      );
    });

    // la sucursal abre temprano, pero esta profesional solo atiende de tarde
    await app.inject({
      method: "POST",
      url: "/v1/scheduling/business-hours",
      headers,
      payload: { branchId: BRANCH, weekday, opensAt: "08:00", closesAt: "20:00" },
    });
    await app.inject({
      method: "POST",
      url: "/v1/scheduling/business-hours",
      headers,
      payload: {
        branchId: BRANCH,
        weekday,
        opensAt: "14:00",
        closesAt: "20:00",
        professionalId: PROF_PROPIO,
      },
    });
  });

  it("la plantilla propia pisa la de la sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${PROF_PROPIO}&dayStart=${dia}T00:00:00.000Z&dayEnd=${dia}T23:00:00.000Z&durationMinutes=30`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const slots = response.json().slots as string[];
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((slot) => slot >= `${dia}T14:00` && slot < `${dia}T20:00`)).toBe(true);
  });

  it("una excepción puntual pisa la plantilla propia", async () => {
    const excepcion = await app.inject({
      method: "POST",
      url: "/v1/scheduling/schedule-exceptions",
      headers,
      payload: { professionalId: PROF_PROPIO, date: dia, opensAt: "08:00", closesAt: "10:00" },
    });
    expect(excepcion.statusCode, JSON.stringify(excepcion.json())).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${PROF_PROPIO}&dayStart=${dia}T00:00:00.000Z&dayEnd=${dia}T23:00:00.000Z&durationMinutes=30`,
      headers,
    });
    const slots = response.json().slots as string[];
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((slot) => slot >= `${dia}T08:00` && slot < `${dia}T10:00`)).toBe(true);

    const listado = await app.inject({
      method: "GET",
      url: `/v1/scheduling/schedule-exceptions?professionalId=${PROF_PROPIO}`,
      headers,
    });
    expect(listado.json().exceptions).toEqual([
      expect.objectContaining({ on_date: dia, closed: false }),
    ]);
  });

  it("una excepción de día no laborable deja la disponibilidad en cero", async () => {
    const diaLibre = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const excepcion = await app.inject({
      method: "POST",
      url: "/v1/scheduling/schedule-exceptions",
      headers,
      payload: { professionalId: PROF_PROPIO, date: diaLibre, closed: true },
    });
    expect(excepcion.statusCode, JSON.stringify(excepcion.json())).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/availability?professionalId=${PROF_PROPIO}&dayStart=${diaLibre}T00:00:00.000Z&dayEnd=${diaLibre}T23:00:00.000Z&durationMinutes=30`,
      headers,
    });
    expect(response.json().slots).toEqual([]);
  });
});

describe("alta y listado de recursos (AGE-04, HU-049)", () => {
  it("se da de alta un recurso y aparece en el listado de su sucursal", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/scheduling/resources",
      headers,
      payload: { branchId: BRANCH, name: "Camilla de prueba", kind: "equipment" },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    const resourceId = alta.json().resourceId;

    const lista = await app.inject({
      method: "GET",
      url: `/v1/scheduling/resources?branchId=${BRANCH}`,
      headers,
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: resourceId, name: "Camilla de prueba", kind: "equipment" }),
      ]),
    );
  });

  it("sin nombre o sin sucursal se rechaza", async () => {
    const sinNombre = await app.inject({
      method: "POST",
      url: "/v1/scheduling/resources",
      headers,
      payload: { branchId: BRANCH },
    });
    expect(sinNombre.statusCode).toBe(400);

    const sinSucursal = await app.inject({
      method: "POST",
      url: "/v1/scheduling/resources",
      headers,
      payload: { name: "Sin sucursal" },
    });
    expect(sinSucursal.statusCode).toBe(400);
  });

  it("sin el permiso, no se puede dar de alta un recurso", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const admin = {
      tenantId,
      userId: headers["x-user-id"] as string,
      token: (headers.authorization as string).replace("Bearer ", ""),
      headers: {
        "x-tenant-id": headers["x-tenant-id"] as string,
        "x-user-id": headers["x-user-id"] as string,
        authorization: headers.authorization as string,
      },
    };
    const sinPermisos = (await crearUsuarioSinPermisos(app, tenantId, admin)).headers;

    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/resources",
      headers: sinPermisos,
      payload: { branchId: BRANCH, name: "Otra camilla" },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe("reserva con varios recursos (AGE-04, HU-002)", () => {
  const dia = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
  const horaMultirecurso = `${dia}T09:00:00.000Z`;
  let turnoMultirecurso = "";

  it("CA-01: reserva el profesional y los dos recursos en una sola operación", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        resourceIds: [RESOURCE, RESOURCE_B],
        startsAt: horaMultirecurso,
        durationMinutes: 60,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    turnoMultirecurso = response.json().appointmentId;

    const { withTenantTx } = await import("@aurea/db");
    const ocupados = await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        "SELECT resource_id FROM scheduling.appointment_resource WHERE appointment_id = $1 ORDER BY resource_id",
        [turnoMultirecurso],
      ),
    );
    expect(ocupados.rows.map((row: { resource_id: string }) => row.resource_id).sort()).toEqual(
      [RESOURCE, RESOURCE_B].sort(),
    );
  });

  it("CA-03/CA-01: si uno de los recursos ya está ocupado, no se reserva ninguno de los dos", async () => {
    // RESOURCE ya está ocupado por el turno anterior; RESOURCE_C está completamente libre — si la
    // reserva fuera "a medias" en vez de atómica, este intento dejaría a RESOURCE_C ocupado igual
    const otroProfesional = "a9e9da00-bbbb-4bbb-8bbb-a9e9da00a9e9";
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dr. Multirrecurso') ON CONFLICT DO NOTHING`,
        [tenantId, otroProfesional, BRANCH],
      ),
    );

    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: otroProfesional,
        resourceIds: [RESOURCE, RESOURCE_C],
        startsAt: horaMultirecurso,
        durationMinutes: 60,
      },
    });
    expect(response.statusCode).toBe(409);
    // CA-02 (parcial): el error nombra el recurso en conflicto, no un 409 genérico
    expect(response.json().detail).toContain("Gabinete 1");

    // atomicidad: RESOURCE_C sigue libre después del rechazo — nunca quedó reservado "a medias"
    const elQueSeguiaLibre = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: otroProfesional,
        resourceIds: [RESOURCE_C],
        startsAt: horaMultirecurso,
        durationMinutes: 60,
      },
    });
    expect(elQueSeguiaLibre.statusCode, JSON.stringify(elQueSeguiaLibre.json())).toBe(201);
  });

  it("cancelar el turno libera los dos recursos (caso borde)", async () => {
    const cancelado = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${turnoMultirecurso}/status`,
      headers,
      payload: { status: "cancelled", reason: "prueba AGE-04" },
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
        resourceIds: [RESOURCE],
        startsAt: horaMultirecurso,
        durationMinutes: 60,
      },
    });
    expect(nuevo.statusCode, JSON.stringify(nuevo.json())).toBe(201);
  });

  it("la base rechaza la superposición de un recurso aunque se la escriba directo, sin pasar por la aplicación (CA-03)", async () => {
    // prueba de la garantía de la base: ni saltándose `createAppointment` se puede superponer
    const { withTenantTx } = await import("@aurea/db");
    const { uuidv7 } = await import("@aurea/kernel");
    const horaDirecta = `${dia}T18:00:00.000Z`;
    const finDirecto = `${dia}T19:00:00.000Z`;
    const recursoDirecto = "a9e9da00-cccc-4ccc-8ccc-a9e9da00a9e9";

    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.resource (tenant_id, id, branch_id, name)
         VALUES ($1, $2, $3, 'Directo') ON CONFLICT DO NOTHING`,
        [tenantId, recursoDirecto, BRANCH],
      );
      const idA = uuidv7();
      await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [tenantId, idA, BRANCH, patientId, serviceId, PROFESSIONAL, horaDirecta, finDirecto],
      );
      await tx.query(
        `INSERT INTO scheduling.appointment_resource
           (tenant_id, appointment_id, resource_id, starts_at, ends_at, status)
         VALUES ($1,$2,$3,$4,$5,'scheduled')`,
        [tenantId, idA, recursoDirecto, horaDirecta, finDirecto],
      );
    });

    await expect(
      withTenantTx({ tenantId: tenantId as never }, async (tx) => {
        const idB = uuidv7();
        await tx.query(
          `INSERT INTO scheduling.appointment
             (tenant_id, id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [tenantId, idB, BRANCH, patientId, serviceId, PROFESSIONAL, horaDirecta, finDirecto],
        );
        await tx.query(
          `INSERT INTO scheduling.appointment_resource
             (tenant_id, appointment_id, resource_id, starts_at, ends_at, status)
           VALUES ($1,$2,$3,$4,$5,'scheduled')`,
          [tenantId, idB, recursoDirecto, horaDirecta, finDirecto],
        );
      }),
    ).rejects.toMatchObject({ code: "23P01" });
  });
});

describe("series y recurrencias de turnos (AGE-12, HU-041)", () => {
  const PROF_SERIE = "a9e9da00-eeee-4eee-8eee-a9e9da00a9e9";
  const inicioSerie = new Date(Date.now() + 30 * 86_400_000).toISOString();
  let seriesId = "";
  let segundaOcurrenciaId = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Series') ON CONFLICT DO NOTHING`,
        [tenantId, PROF_SERIE, BRANCH],
      ),
    );
    // horario propio bien amplio: otras pruebas de este archivo dejan cargado un horario
    // general de la sucursal que no cubre la hora de esta serie, y una plantilla propia pisa
    // la general (RRH-03)
    await app.inject({
      method: "POST",
      url: "/v1/scheduling/business-hours",
      headers,
      payload: {
        branchId: BRANCH,
        professionalId: PROF_SERIE,
        weekday: new Date(inicioSerie).getUTCDay(),
        opensAt: "00:00",
        closesAt: "23:59",
      },
    });
  });

  it("genera una ocurrencia por semana", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments/series",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROF_SERIE,
        startsAt: inicioSerie,
        durationMinutes: 60,
        intervalWeeks: 1,
        occurrences: 4,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().created).toHaveLength(4);
    expect(response.json().skipped).toEqual([]);
    seriesId = response.json().seriesId;

    const fechas = response
      .json()
      .created.map((c: { startsAt: string }) => new Date(c.startsAt).getTime());
    for (let i = 1; i < fechas.length; i += 1) {
      expect(fechas[i] - fechas[i - 1]).toBe(7 * 24 * 60 * 60 * 1000);
    }
  });

  it("una fecha en conflicto se omite, el resto se crea igual", async () => {
    // se pre-ocupa una fecha lejos de la primera serie (10 semanas después) con un turno suelto
    const horaConflicto = new Date(
      new Date(inicioSerie).getTime() + 10 * 7 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const turnoSuelto = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROF_SERIE,
        startsAt: horaConflicto,
        durationMinutes: 60,
      },
    });
    expect(turnoSuelto.statusCode, JSON.stringify(turnoSuelto.json())).toBe(201);

    // una serie de 2, cuya primera ocurrencia cae justo sobre ese turno suelto
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments/series",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROF_SERIE,
        startsAt: horaConflicto,
        durationMinutes: 60,
        intervalWeeks: 1,
        occurrences: 2,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().created).toHaveLength(1);
    expect(response.json().skipped).toHaveLength(1);
  });

  it("lista las ocurrencias de la serie", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/appointments/series/${seriesId}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().occurrences).toHaveLength(4);
    segundaOcurrenciaId = response.json().occurrences[1].id;
  });

  it("cancelar una ocurrencia no afecta a las demás", async () => {
    const cancelar = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${segundaOcurrenciaId}/status`,
      headers,
      payload: { status: "cancelled", reason: "prueba de serie" },
    });
    expect(cancelar.statusCode).toBe(200);

    const listado = await app.inject({
      method: "GET",
      url: `/v1/scheduling/appointments/series/${seriesId}`,
      headers,
    });
    const estados = listado.json().occurrences.map((o: { status: string }) => o.status);
    expect(estados.filter((s: string) => s === "cancelled")).toHaveLength(1);
    expect(estados.filter((s: string) => s === "scheduled")).toHaveLength(3);
  });

  it("cancelar la serie cancela las futuras y no canceladas, no la que ya estaba cancelada", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/series/${seriesId}/cancel`,
      headers,
      payload: { reason: "se cierra la serie" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().cancelled).toBe(3);

    const listado = await app.inject({
      method: "GET",
      url: `/v1/scheduling/appointments/series/${seriesId}`,
      headers,
    });
    const estados = listado.json().occurrences.map((o: { status: string }) => o.status);
    expect(estados.every((s: string) => s === "cancelled")).toBe(true);
  });
});

describe("lista de espera (AGE-13, HU-042)", () => {
  const PROF_ESPERA = "a9e9da00-ffff-4fff-8fff-a9e9da00a9e9";
  let entryMiercolesId = "";
  let entryCualquieraId = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Espera') ON CONFLICT DO NOTHING`,
        [tenantId, PROF_ESPERA, BRANCH],
      ),
    );
  });

  it("anotarse guarda las preferencias", async () => {
    const miercoles = await app.inject({
      method: "POST",
      url: "/v1/scheduling/waitlist",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROF_ESPERA,
        preferredWeekdays: [3],
        preferredFrom: "09:00",
        preferredTo: "12:00",
      },
    });
    expect(miercoles.statusCode, JSON.stringify(miercoles.json())).toBe(201);
    entryMiercolesId = miercoles.json().id;

    const cualquiera = await app.inject({
      method: "POST",
      url: "/v1/scheduling/waitlist",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        preferredWeekdays: [1, 2, 3, 4, 5],
        preferredFrom: "08:00",
        preferredTo: "20:00",
      },
    });
    expect(cualquiera.statusCode, JSON.stringify(cualquiera.json())).toBe(201);
    entryCualquieraId = cualquiera.json().id;

    const listado = await app.inject({
      method: "GET",
      url: `/v1/scheduling/waitlist?branchId=${BRANCH}`,
      headers,
    });
    expect(listado.statusCode).toBe(200);
    const ids = listado.json().entries.map((e: { id: string }) => e.id);
    expect(ids).toContain(entryMiercolesId);
    expect(ids).toContain(entryCualquieraId);
  });

  it("un hueco de miércoles a las 10 encaja con los dos anotados", async () => {
    // el próximo miércoles (día de semana 3) a las 10:00 UTC
    let cursor = new Date(Date.now() + 86_400_000);
    while (cursor.getUTCDay() !== 3) cursor = new Date(cursor.getTime() + 86_400_000);
    const fecha = cursor.toISOString().slice(0, 10);

    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/waitlist/matches?branchId=${BRANCH}&professionalId=${PROF_ESPERA}&startsAt=${fecha}T10:00:00.000Z&endsAt=${fecha}T10:30:00.000Z`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const ids = response.json().matches.map((m: { id: string }) => m.id);
    expect(ids).toContain(entryMiercolesId);
    expect(ids).toContain(entryCualquieraId);
  });

  it("un hueco fuera de franja no encaja con el que pidió un profesional puntual", async () => {
    let cursor = new Date(Date.now() + 86_400_000);
    while (cursor.getUTCDay() !== 3) cursor = new Date(cursor.getTime() + 86_400_000);
    const fecha = cursor.toISOString().slice(0, 10);

    // a las 15:00 ya no entra en la franja 09:00-12:00 del anotado puntual, pero sí en la amplia
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/waitlist/matches?branchId=${BRANCH}&professionalId=${PROF_ESPERA}&startsAt=${fecha}T15:00:00.000Z&endsAt=${fecha}T15:30:00.000Z`,
      headers,
    });
    const ids = response.json().matches.map((m: { id: string }) => m.id);
    expect(ids).not.toContain(entryMiercolesId);
    expect(ids).toContain(entryCualquieraId);
  });

  it("cancelar la anotación la saca de la lista y de cualquier coincidencia", async () => {
    const cancelar = await app.inject({
      method: "POST",
      url: `/v1/scheduling/waitlist/${entryCualquieraId}/cancel`,
      headers,
    });
    expect(cancelar.statusCode, JSON.stringify(cancelar.json())).toBe(200);

    const listado = await app.inject({
      method: "GET",
      url: `/v1/scheduling/waitlist?branchId=${BRANCH}`,
      headers,
    });
    const ids = listado.json().entries.map((e: { id: string }) => e.id);
    expect(ids).not.toContain(entryCualquieraId);

    let cursor = new Date(Date.now() + 86_400_000);
    while (cursor.getUTCDay() !== 3) cursor = new Date(cursor.getTime() + 86_400_000);
    const fecha = cursor.toISOString().slice(0, 10);
    const matches = await app.inject({
      method: "GET",
      url: `/v1/scheduling/waitlist/matches?branchId=${BRANCH}&professionalId=${PROF_ESPERA}&startsAt=${fecha}T10:00:00.000Z&endsAt=${fecha}T10:30:00.000Z`,
      headers,
    });
    expect(matches.json().matches.map((m: { id: string }) => m.id)).not.toContain(
      entryCualquieraId,
    );
  });
});

describe("datos para la oferta automática de huecos liberados (AGE-14, HU-057)", () => {
  let turnoParaLiberarId = "";
  let otroServicioId = "";
  let turnoStartsAt = "";
  let turnoEndsAt = "";

  beforeAll(async () => {
    const otroServicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `otro-${Date.now()}`,
        name: "Otro tratamiento",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    otroServicioId = otroServicio.json().serviceId;

    const manana2 = new Date(Date.now() + 2 * 86_400_000);
    turnoStartsAt = `${manana2.toISOString().slice(0, 10)}T11:00:00.000Z`;
    turnoEndsAt = `${manana2.toISOString().slice(0, 10)}T11:30:00.000Z`;

    const nuevoTurno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        resourceId: RESOURCE_B,
        startsAt: turnoStartsAt,
        durationMinutes: 30,
      },
    });
    expect(nuevoTurno.statusCode, JSON.stringify(nuevoTurno.json())).toBe(201);
    turnoParaLiberarId = nuevoTurno.json().appointmentId;
  });

  it("getAppointmentSlot devuelve el turno con el nombre del profesional y del servicio", async () => {
    const { getAppointmentSlot } = await import("@aurea/module-scheduling");
    const turno = await getAppointmentSlot({ tenantId: tenantId as never }, turnoParaLiberarId);
    expect(turno?.branchId).toBe(BRANCH);
    expect(turno?.professionalId).toBe(PROFESSIONAL);
    expect(turno?.professionalName).toBe("Dra. Prueba");
    expect(turno?.serviceId).toBe(serviceId);
    expect(turno?.startsAt).toBe(turnoStartsAt);
  });

  it("getAppointmentSlot devuelve null si el turno no existe", async () => {
    const { getAppointmentSlot } = await import("@aurea/module-scheduling");
    const turno = await getAppointmentSlot(
      { tenantId: tenantId as never },
      "00000000-0000-4000-8000-000000000000",
    );
    expect(turno).toBeNull();
  });

  it("waitlistMatches con serviceId descarta a quien pidió otro tratamiento", async () => {
    const correcto = await app.inject({
      method: "POST",
      url: "/v1/scheduling/waitlist",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        preferredWeekdays: [0, 1, 2, 3, 4, 5, 6],
        preferredFrom: "00:00",
        preferredTo: "23:59",
      },
    });
    expect(correcto.statusCode, JSON.stringify(correcto.json())).toBe(201);

    const otro = await app.inject({
      method: "POST",
      url: "/v1/scheduling/waitlist",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: otroServicioId,
        preferredWeekdays: [0, 1, 2, 3, 4, 5, 6],
        preferredFrom: "00:00",
        preferredTo: "23:59",
      },
    });
    expect(otro.statusCode, JSON.stringify(otro.json())).toBe(201);

    const { waitlistMatches } = await import("@aurea/module-scheduling");
    const coincidencias = await waitlistMatches(
      { tenantId: tenantId as never },
      {
        branchId: BRANCH,
        professionalId: PROFESSIONAL,
        serviceId,
        startsAt: turnoStartsAt,
        endsAt: turnoEndsAt,
      },
    );
    const ids = coincidencias.map((m: { id: string }) => m.id);
    expect(ids).toContain(correcto.json().id);
    expect(ids).not.toContain(otro.json().id);
  });
});

describe("bloqueos identifican turnos en conflicto (RRH-04, HU-043)", () => {
  const PROF_AUSENCIA = "a9e9da00-aaaa-4aaa-8aaa-a9e9da00a9e9";
  const diaAusencia = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  let turnoEnConflictoId = "";
  let turnoCanceladoId = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Ausencia') ON CONFLICT DO NOTHING`,
        [tenantId, PROF_AUSENCIA, BRANCH],
      ),
    );

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROF_AUSENCIA,
        startsAt: `${diaAusencia}T14:00:00.000Z`,
        durationMinutes: 60,
      },
    });
    expect(turno.statusCode, JSON.stringify(turno.json())).toBe(201);
    turnoEnConflictoId = turno.json().appointmentId;

    const cancelado = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROF_AUSENCIA,
        startsAt: `${diaAusencia}T16:00:00.000Z`,
        durationMinutes: 60,
      },
    });
    turnoCanceladoId = cancelado.json().appointmentId;
    await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${turnoCanceladoId}/status`,
      headers,
      payload: { status: "cancelled", reason: "no viene" },
    });
  });

  it("cargar la ausencia identifica el turno confirmado, no el cancelado", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/blocks",
      headers,
      payload: {
        branchId: BRANCH,
        professionalId: PROF_AUSENCIA,
        startsAt: `${diaAusencia}T00:00:00.000Z`,
        endsAt: `${diaAusencia}T23:59:00.000Z`,
        reason: "licencia por enfermedad",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    const ids = response.json().conflicts.map((c: { appointmentId: string }) => c.appointmentId);
    expect(ids).toContain(turnoEnConflictoId);
    expect(ids).not.toContain(turnoCanceladoId);
  });

  it("el turno en conflicto no cambia de estado por crearse el bloqueo", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/agenda?branchId=${BRANCH}&day=${diaAusencia}`,
      headers,
    });
    const turno = response
      .json()
      .appointments.find((a: { id: string }) => a.id === turnoEnConflictoId);
    expect(turno.status).toBe("scheduled");
  });

  it("una ventana sin turnos no encuentra conflictos", async () => {
    const otroProfesional = "a9e9da00-bbbb-4bbb-8bbb-a9e9da00a9e9";
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/blocks",
      headers,
      payload: {
        branchId: BRANCH,
        professionalId: otroProfesional,
        startsAt: `${diaAusencia}T00:00:00.000Z`,
        endsAt: `${diaAusencia}T23:59:00.000Z`,
        reason: "sin turnos previos",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().conflicts).toEqual([]);
  });
});

describe("check-in y pantalla de llamado (AGE-10/11, HU-051)", () => {
  const dia = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  let pacienteEspontaneo = "";
  let turnoId = "";
  let checkinConTurnoId = "";
  let checkinEspontaneoId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Espontáneo Prueba", document: `E${Date.now().toString().slice(-8)}` },
    });
    pacienteEspontaneo = paciente.json().patientId;

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${dia}T09:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    turnoId = turno.json().appointmentId;
  });

  it("registrar la llegada de alguien con turno lo pasa a 'en sala'", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/checkins",
      headers,
      payload: { branchId: BRANCH, patientId, appointmentId: turnoId },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    checkinConTurnoId = response.json().id;
    expect(response.json().ticketNumber).toBeGreaterThan(0);

    const agenda = await app.inject({
      method: "GET",
      url: `/v1/scheduling/agenda?branchId=${BRANCH}&day=${dia}`,
      headers,
    });
    const elTurno = agenda.json().appointments.find((a: { id: string }) => a.id === turnoId);
    expect(elTurno.status).toBe("in_room");
  });

  it("registrar la llegada de un espontáneo no exige turno", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/checkins",
      headers,
      payload: { branchId: BRANCH, patientId: pacienteEspontaneo },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    checkinEspontaneoId = response.json().id;
    expect(response.json().ticketNumber).toBeGreaterThan(0);
  });

  it("la sala de espera (staff) lista a los dos, con nombre", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/checkins?branchId=${BRANCH}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const nombres = response.json().entries.map((e: { patient_name: string }) => e.patient_name);
    expect(nombres).toContain("Espontáneo Prueba");
    expect(
      response.json().entries.find((e: { id: string }) => e.id === checkinConTurnoId).kind,
    ).toBe("appointment");
    expect(
      response.json().entries.find((e: { id: string }) => e.id === checkinEspontaneoId).kind,
    ).toBe("walk_in");
  });

  it("sin el permiso, no se puede registrar una llegada", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const admin = {
      tenantId,
      userId: headers["x-user-id"] as string,
      token: (headers.authorization as string).replace("Bearer ", ""),
      headers: {
        "x-tenant-id": headers["x-tenant-id"] as string,
        "x-user-id": headers["x-user-id"] as string,
        authorization: headers.authorization as string,
      },
    };
    const sinPermisos = (await crearUsuarioSinPermisos(app, tenantId, admin)).headers;

    const response = await app.inject({
      method: "POST",
      url: "/v1/scheduling/checkins",
      headers: sinPermisos,
      payload: { branchId: BRANCH, patientId: pacienteEspontaneo },
    });
    expect(response.statusCode).toBe(403);
  });

  it("la pantalla pública no expone el nombre del paciente", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/scheduling/checkins/public?branchId=${BRANCH}`,
      headers: { "x-tenant-id": tenantId },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(JSON.stringify(response.json())).not.toContain("patient_name");
    expect(JSON.stringify(response.json())).not.toContain("Espontáneo");
    expect(response.json().current).toBeNull();
    expect(response.json().next.length).toBeGreaterThanOrEqual(2);
  });

  it("llamar a alguien lo muestra como 'actual' en la pantalla pública", async () => {
    const llamar = await app.inject({
      method: "POST",
      url: `/v1/scheduling/checkins/${checkinConTurnoId}/call`,
      headers,
    });
    expect(llamar.statusCode, JSON.stringify(llamar.json())).toBe(200);

    const publica = await app.inject({
      method: "GET",
      url: `/v1/scheduling/checkins/public?branchId=${BRANCH}`,
      headers: { "x-tenant-id": tenantId },
    });
    expect(publica.json().current).not.toBeNull();
  });

  it("completar lo saca de la sala de espera y de la pantalla pública", async () => {
    const completar = await app.inject({
      method: "POST",
      url: `/v1/scheduling/checkins/${checkinConTurnoId}/complete`,
      headers,
    });
    expect(completar.statusCode, JSON.stringify(completar.json())).toBe(200);

    const sala = await app.inject({
      method: "GET",
      url: `/v1/scheduling/checkins?branchId=${BRANCH}`,
      headers,
    });
    expect(sala.json().entries.some((e: { id: string }) => e.id === checkinConTurnoId)).toBe(false);

    const publica = await app.inject({
      method: "GET",
      url: `/v1/scheduling/checkins/public?branchId=${BRANCH}`,
      headers: { "x-tenant-id": tenantId },
    });
    expect(publica.json().current).toBeNull();
  });

  it("completar dos veces la misma fila se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/scheduling/checkins/${checkinConTurnoId}/complete`,
      headers,
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("política de cancelación (AGE-15, HU-091)", () => {
  it("se configura, se lista y se puede desactivar", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/scheduling/cancellation-policies",
      headers,
      payload: { minimumNoticeHours: 24, penalty: "1000.00" },
    });
    expect(creada.statusCode, JSON.stringify(creada.json())).toBe(201);
    const id = creada.json().id;

    const listado = await app.inject({
      method: "GET",
      url: "/v1/scheduling/cancellation-policies",
      headers,
    });
    expect(listado.statusCode).toBe(200);
    const fila = listado.json().policies.find((p: { id: string }) => p.id === id);
    expect(fila).toMatchObject({ minimumNoticeHours: 24, penaltyMinor: "100000", active: true });

    const desactivada = await app.inject({
      method: "POST",
      url: `/v1/scheduling/cancellation-policies/${id}/deactivate`,
      headers,
    });
    expect(desactivada.statusCode, JSON.stringify(desactivada.json())).toBe(200);
    expect(desactivada.json().active).toBe(false);
  });

  it("rechaza un plazo negativo o una penalidad sin monto", async () => {
    const sinMonto = await app.inject({
      method: "POST",
      url: "/v1/scheduling/cancellation-policies",
      headers,
      payload: { minimumNoticeHours: 24 },
    });
    expect(sinMonto.statusCode).toBe(400);

    const plazoNegativo = await app.inject({
      method: "POST",
      url: "/v1/scheduling/cancellation-policies",
      headers,
      payload: { minimumNoticeHours: -1, penalty: "1000.00" },
    });
    expect(plazoNegativo.statusCode).toBe(400);
  });
});

describe("alcance de cartera en agenda (HU-095)", () => {
  it("con alcance de cartera, no puede agendar, reprogramar, cancelar ni anotar en lista de espera a un cliente ajeno", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const rep = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `recepcion-agenda-${Date.now()}`,
        name: "Recepción con cartera",
        permissions: [{ permission: "scheduling.appointment.write", scope: "cartera" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: rep.userId, roleId: rol.json().roleId },
    });

    const ajeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Cliente Ajeno Agenda" },
    });
    const ajenoId = ajeno.json().patientId;
    const horaAjena = new Date(manana.getTime() + 3 * 3_600_000).toISOString();

    const intentoCrear = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers: rep.headers,
      payload: {
        branchId: BRANCH,
        patientId: ajenoId,
        serviceId,
        professionalId: PROFESSIONAL,
        resourceId: RESOURCE,
        startsAt: horaAjena,
        durationMinutes: 60,
      },
    });
    expect(intentoCrear.statusCode).toBe(404);

    const intentoAnotar = await app.inject({
      method: "POST",
      url: "/v1/scheduling/waitlist",
      headers: rep.headers,
      payload: {
        branchId: BRANCH,
        patientId: ajenoId,
        serviceId,
        preferredWeekdays: [1, 2, 3],
        preferredFrom: "09:00",
        preferredTo: "12:00",
      },
    });
    expect(intentoAnotar.statusCode).toBe(404);

    // un turno ya existente del cliente ajeno (creado por el admin) tampoco se puede tocar
    const turnoAjeno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId: ajenoId,
        serviceId,
        professionalId: PROFESSIONAL,
        resourceId: RESOURCE,
        startsAt: horaAjena,
        durationMinutes: 60,
      },
    });
    const turnoAjenoId = turnoAjeno.json().appointmentId;

    const intentoCambiarEstado = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${turnoAjenoId}/status`,
      headers: rep.headers,
      payload: { status: "confirmed" },
    });
    expect(intentoCambiarEstado.statusCode).toBe(404);

    const intentoReprogramar = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${turnoAjenoId}/reschedule`,
      headers: rep.headers,
      payload: {
        startsAt: new Date(new Date(horaAjena).getTime() + 3_600_000).toISOString(),
        durationMinutes: 60,
      },
    });
    expect(intentoReprogramar.statusCode).toBe(404);

    // asignado como propio, sí puede
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${turnoAjenoId}/status`,
      headers: rep.headers,
      payload: { status: "confirmed" },
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(200);
  });
});
