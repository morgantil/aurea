/**
 * Pruebas de aceptación de planes prepagos de sesiones del cliente (PLN-01 a 06, 09, HU-098).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `3e946000-5555-4555-8555-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let BRANCH = "";
let BRANCH2 = "";
const PROFESSIONAL = "3e946000-6666-4666-8666-394600001480";
const PROFESSIONAL2 = "3e946000-7777-4777-8777-394600001481";
let serviceId = "";

let patient = "";

async function crearPaciente(nombre: string): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: nombre,
      document: `PL${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`,
    },
  });
  return res.json().patientId;
}

async function crearDefinicion(payload: Record<string, unknown>) {
  const res = await app.inject({
    method: "POST",
    url: "/v1/plans/catalog",
    headers,
    payload,
  });
  return res;
}

async function emitirPlan(patientId: string, planDefinitionId: string) {
  return app.inject({
    method: "POST",
    url: `/v1/plans/patients/${patientId}/plans`,
    headers,
    payload: { planDefinitionId, sourceType: "manual" },
  });
}

// cada turno ocupa su propio horario, nunca se solapan entre sí aunque compartan profesional
let proximoTurno = 0;

async function crearTurnoAtendido(
  patientId: string,
  branchId: string,
  professionalId: string,
): Promise<string> {
  const horas = 3 + proximoTurno;
  proximoTurno += 1;
  const turno = await app.inject({
    method: "POST",
    url: "/v1/scheduling/appointments",
    headers,
    payload: {
      branchId,
      patientId,
      serviceId,
      professionalId,
      startsAt: new Date(Date.now() + horas * 3_600_000).toISOString(),
      durationMinutes: 30,
    },
  });
  if (turno.statusCode !== 201) {
    throw new Error(`crearTurnoAtendido: no se pudo agendar (${turno.body})`);
  }
  const appointmentId = turno.json().appointmentId;
  await app.inject({
    method: "POST",
    url: `/v1/scheduling/appointments/${appointmentId}/status`,
    headers,
    payload: { status: "in_room" },
  });
  await app.inject({
    method: "POST",
    url: `/v1/scheduling/appointments/${appointmentId}/status`,
    headers,
    payload: { status: "attended" },
  });
  return appointmentId;
}

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const entidad = await app.inject({
    method: "POST",
    url: "/v1/org/legal-entities",
    headers,
    payload: {
      legalName: "Planes SRL",
      taxId: `30-${Date.now().toString().slice(-8)}-9`,
      taxCondition: "responsable_inscripto",
    },
  });
  const sucursal = await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Planes",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
  BRANCH = sucursal.json().id;
  const sucursal2 = await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Planes Secundaria",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
  BRANCH2 = sucursal2.json().id;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1,$2,$3,'Dr. Planes') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL, BRANCH],
    );
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1,$2,$3,'Dr. Planes Secundaria') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL2, BRANCH2],
    );
  });

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "plan-serv", name: "Sesión", durationMinutes: 30, price: "100.00" },
  });
  serviceId = servicio.json().serviceId;

  patient = await crearPaciente("Cliente con plan");
});

afterAll(async () => {
  await app.close();
});

describe("catálogo de planes (PLN-01)", () => {
  it("crea un plan del catálogo", async () => {
    const res = await crearDefinicion({ name: "Paquete de 5", totalUnits: 5 });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: "Paquete de 5", totalUnits: 5, active: true });
  });

  it("un plan inactivo no se puede emitir", async () => {
    const definicion = await crearDefinicion({ name: "Paquete a desactivar", totalUnits: 3 });
    const id = definicion.json().id;
    const desactivado = await app.inject({
      method: "PATCH",
      url: `/v1/plans/catalog/${id}`,
      headers,
      payload: { active: false },
    });
    expect(desactivado.json().active).toBe(false);

    const unPaciente = await crearPaciente("Paciente plan inactivo");
    const emision = await emitirPlan(unPaciente, id);
    expect(emision.statusCode).toBe(412);
  });
});

describe("alta y detalle de un plan (PLN-02/03)", () => {
  it("emite un plan a un cliente con su saldo inicial", async () => {
    const definicion = await crearDefinicion({ name: "Paquete alta", totalUnits: 4 });
    const emision = await emitirPlan(patient, definicion.json().id);
    expect(emision.statusCode).toBe(201);
    expect(emision.json()).toMatchObject({
      patientId: patient,
      totalUnits: 4,
      consumedUnits: 0,
      availableUnits: 4,
      status: "active",
    });
  });

  it("el detalle coincide con los movimientos", async () => {
    const definicion = await crearDefinicion({ name: "Paquete detalle", totalUnits: 2 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;

    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });

    const detalle = await app.inject({ method: "GET", url: `/v1/plans/${planId}`, headers });
    expect(detalle.json()).toMatchObject({ totalUnits: 2, consumedUnits: 1, availableUnits: 1 });
  });

  it("la vigencia se calcula desde la emisión", async () => {
    const definicion = await crearDefinicion({
      name: "Paquete con vigencia",
      totalUnits: 1,
      validityDays: 30,
    });
    const emision = await emitirPlan(patient, definicion.json().id);
    expect(emision.json().expiresAt).not.toBeNull();
  });
});

describe("consumo de sesión (PLN-04)", () => {
  it("consume una sesión vinculada al turno y al profesional", async () => {
    const definicion = await crearDefinicion({ name: "Paquete consumo", totalUnits: 3 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);

    const consumo = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });
    expect(consumo.statusCode).toBe(200);
    expect(consumo.json()).toMatchObject({ availableUnits: 2 });

    const movimientos = await app.inject({
      method: "GET",
      url: `/v1/plans/${planId}/movements`,
      headers,
    });
    const consumoRegistrado = movimientos
      .json()
      .movements.find((m: { kind: string }) => m.kind === "consumption");
    expect(consumoRegistrado).toMatchObject({
      appointmentId: turno,
      professionalId: PROFESSIONAL,
      units: -1,
    });
  });

  it("no se puede consumir un plan vencido", async () => {
    const definicion = await crearDefinicion({ name: "Paquete vencido", totalUnits: 2 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query("UPDATE plans.plan SET expires_at = now() - interval '1 day' WHERE id = $1", [
        planId,
      ]);
    });

    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    const consumo = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });
    expect(consumo.statusCode).toBe(412);
  });

  it("no se puede consumir en una sucursal no habilitada", async () => {
    const definicion = await crearDefinicion({
      name: "Paquete sucursal única",
      totalUnits: 2,
      branchIds: [BRANCH],
    });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;

    const turnoOtraSucursal = await crearTurnoAtendido(patient, BRANCH2, PROFESSIONAL2);
    const consumo = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turnoOtraSucursal },
    });
    expect(consumo.statusCode).toBe(412);

    const turnoSucursalHabilitada = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    const consumoOk = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turnoSucursalHabilitada },
    });
    expect(consumoOk.statusCode).toBe(200);
  });

  it("reintentar el mismo consumo no lo duplica", async () => {
    const definicion = await crearDefinicion({ name: "Paquete reintento", totalUnits: 3 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);

    const primero = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });
    const segundo = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });
    expect(segundo.json().movementId).toBe(primero.json().movementId);
    expect(segundo.json().availableUnits).toBe(primero.json().availableUnits);

    const movimientos = await app.inject({
      method: "GET",
      url: `/v1/plans/${planId}/movements`,
      headers,
    });
    const consumos = movimientos
      .json()
      .movements.filter((m: { kind: string }) => m.kind === "consumption");
    expect(consumos).toHaveLength(1);
  });
});

describe("movimientos, saldo y reversa (PLN-05/06)", () => {
  it("el historial permite reconstruir el saldo en una fecha pasada", async () => {
    const definicion = await crearDefinicion({ name: "Paquete historial", totalUnits: 3 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;

    const antesDeConsumir = new Date().toISOString();
    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });

    const saldoActual = await app.inject({ method: "GET", url: `/v1/plans/${planId}`, headers });
    expect(saldoActual.json().availableUnits).toBe(2);

    const historial = await app.inject({
      method: "GET",
      url: `/v1/plans/${planId}/movements?asOf=${antesDeConsumir}`,
      headers,
    });
    const saldoPasado = historial
      .json()
      .movements.reduce((acc: number, m: { units: number }) => acc + m.units, 0);
    expect(saldoPasado).toBe(3);
  });

  it("dos consumos simultáneos sobre la última unidad dejan uno solo exitoso", async () => {
    const definicion = await crearDefinicion({ name: "Paquete concurrencia", totalUnits: 1 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const [turnoA, turnoB] = await Promise.all([
      crearTurnoAtendido(patient, BRANCH, PROFESSIONAL),
      crearTurnoAtendido(patient, BRANCH, PROFESSIONAL),
    ]);

    const { consumeSession } = await import("@aurea/module-plans");
    const context = { tenantId: tenantId as never };
    const resultados = await Promise.allSettled([
      consumeSession(context, planId, { appointmentId: turnoA }),
      consumeSession(context, planId, { appointmentId: turnoB }),
    ]);

    const exitosos = resultados.filter((r) => r.status === "fulfilled");
    const fallidos = resultados.filter((r) => r.status === "rejected");
    expect(exitosos).toHaveLength(1);
    expect(fallidos).toHaveLength(1);
  });

  it("revierte un consumo: el saldo vuelve y el movimiento original queda intacto", async () => {
    const definicion = await crearDefinicion({ name: "Paquete reversa", totalUnits: 2 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);

    const consumo = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });
    const movementId = consumo.json().movementId;

    const reversa = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/movements/${movementId}/reverse`,
      headers,
      payload: { reason: "turno reprogramado por error" },
    });
    expect(reversa.statusCode).toBe(200);
    expect(reversa.json()).toMatchObject({ availableUnits: 2 });

    const movimientos = await app.inject({
      method: "GET",
      url: `/v1/plans/${planId}/movements`,
      headers,
    });
    const original = movimientos.json().movements.find((m: { id: string }) => m.id === movementId);
    expect(original).toMatchObject({ kind: "consumption", units: -1 });
  });

  it("una reversa sin motivo se rechaza", async () => {
    const definicion = await crearDefinicion({ name: "Paquete reversa sin motivo", totalUnits: 1 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const turno = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    const consumo = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });

    const reversa = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/movements/${consumo.json().movementId}/reverse`,
      headers,
      payload: {},
    });
    expect(reversa.statusCode).toBe(400);
  });
});

describe("excepción de consumo sin saldo (PLN-09)", () => {
  it("sin el permiso de excepción, consumir sin saldo se rechaza", async () => {
    const definicion = await crearDefinicion({ name: "Paquete sin saldo", totalUnits: 1 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const turno1 = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno1 },
    });

    const turno2 = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    const sinExcepcion = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno2 },
    });
    expect(sinExcepcion.statusCode).toBe(412);

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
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
        key: `plans-sin-excepcion-${Date.now()}`,
        name: "Planes sin excepción",
        permissions: [{ permission: "plans.plan.write", scope: "tenant" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: sinPermiso.userId, roleId: rol.json().roleId },
    });

    const conAllowDebtPeroSinPermiso = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers: sinPermiso.headers,
      payload: { appointmentId: turno2, allowDebt: true },
    });
    expect(conAllowDebtPeroSinPermiso.statusCode).toBe(403);
  });

  it("con el permiso, se registra y la cuenta corriente refleja la deuda", async () => {
    const definicion = await crearDefinicion({
      name: "Paquete deuda",
      totalUnits: 1,
      unitValueMinor: "15000",
    });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;
    const turno1 = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno1 },
    });

    const antes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patient}/account`,
      headers,
    });

    const turno2 = await crearTurnoAtendido(patient, BRANCH, PROFESSIONAL);
    const conExcepcion = await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno2, allowDebt: true },
    });
    expect(conExcepcion.statusCode).toBe(200);
    expect(conExcepcion.json().debtChargedMinor).toBe("15000");

    const despues = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patient}/account`,
      headers,
    });
    expect(BigInt(despues.json().balanceMinor)).toBe(BigInt(antes.json().balanceMinor) + 15000n);
  });
});

describe("alcance de cartera en planes (HU-098)", () => {
  const tenantIdCartera = `3e946000-8888-4888-8888-${Date.now().toString().slice(-12)}`;
  let headersAdmin: Record<string, string>;
  let headersCartera: Record<string, string>;
  let userIdCartera = "";
  let definicionId = "";
  let patientPropio = "";
  let patientAjeno = "";
  let planPropioId = "";
  let planAjenoId = "";

  beforeAll(async () => {
    headersAdmin = (await crearSesionDePrueba(app, tenantIdCartera)).headers;

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const rep = await crearUsuarioSinPermisos(app, tenantIdCartera, {
      tenantId: tenantIdCartera,
      userId: "",
      token: "",
      headers: headersAdmin as {
        "x-tenant-id": string;
        "x-user-id": string;
        authorization: string;
      },
    });
    headersCartera = rep.headers;
    userIdCartera = rep.userId;

    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers: headersAdmin,
      payload: {
        key: `plans-cartera-${Date.now()}`,
        name: "Planes con cartera",
        permissions: [
          { permission: "plans.plan.read", scope: "cartera" },
          { permission: "plans.plan.write", scope: "cartera" },
          { permission: "plans.catalog.read", scope: "tenant" },
        ],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers: headersAdmin,
      payload: { userId: userIdCartera, roleId: rol.json().roleId },
    });

    const definicion = await app.inject({
      method: "POST",
      url: "/v1/plans/catalog",
      headers: headersAdmin,
      payload: { name: "Paquete cartera", totalUnits: 3 },
    });
    definicionId = definicion.json().id;

    const propio = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersAdmin,
      payload: {
        fullName: "Cliente Propio Planes",
        document: `PLP${Date.now().toString().slice(-6)}`,
      },
    });
    patientPropio = propio.json().patientId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientPropio}/owner`,
      headers: headersAdmin,
      payload: { ownerUserId: userIdCartera },
    });

    const ajeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersAdmin,
      payload: {
        fullName: "Cliente Ajeno Planes",
        document: `PLA${Date.now().toString().slice(-6)}`,
      },
    });
    patientAjeno = ajeno.json().patientId;

    const planPropio = await app.inject({
      method: "POST",
      url: `/v1/plans/patients/${patientPropio}/plans`,
      headers: headersAdmin,
      payload: { planDefinitionId: definicionId, sourceType: "manual" },
    });
    planPropioId = planPropio.json().id;

    const planAjeno = await app.inject({
      method: "POST",
      url: `/v1/plans/patients/${patientAjeno}/plans`,
      headers: headersAdmin,
      payload: { planDefinitionId: definicionId, sourceType: "manual" },
    });
    planAjenoId = planAjeno.json().id;
  });

  it("un plan de un cliente ajeno no se puede consultar", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/v1/plans/${planAjenoId}`,
      headers: headersCartera,
    });
    expect(res.statusCode).toBe(404);
  });

  it("un plan de un cliente propio se puede consultar", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/v1/plans/${planPropioId}`,
      headers: headersCartera,
    });
    expect(res.statusCode).toBe(200);
  });

  it("no se puede emitir un plan a un cliente ajeno", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/v1/plans/patients/${patientAjeno}/plans`,
      headers: headersCartera,
      payload: { planDefinitionId: definicionId, sourceType: "manual" },
    });
    expect(res.statusCode).toBe(404);
  });

  it("el catálogo no cambia con el alcance de cartera", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/v1/plans/catalog",
      headers: headersCartera,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().definitions.length).toBeGreaterThan(0);
  });
});

describe("vencimiento automático (PLN-07, HU-146)", () => {
  let patientConEmail = "";

  beforeAll(async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Paciente con aviso",
        email: `aviso-${Date.now().toString(36)}@test.aurea`,
      },
    });
    patientConEmail = res.json().patientId;
  });

  it("un plan cuya fecha ya pasó queda 'expired' con evento y bitácora", async () => {
    const { expirePlans } = await import("@aurea/module-plans");
    const { withTenantTx } = await import("@aurea/db");

    const definicion = await crearDefinicion({ name: "Paquete a vencer", totalUnits: 3 });
    const emision = await emitirPlan(patient, definicion.json().id);
    const planId = emision.json().id;

    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query("UPDATE plans.plan SET expires_at = now() - interval '1 day' WHERE id = $1", [
        planId,
      ]),
    );

    const vencidos = await expirePlans({ tenantId: tenantId as never });
    expect(vencidos.map((v) => v.planId)).toContain(planId);

    const detalle = await app.inject({ method: "GET", url: `/v1/plans/${planId}`, headers });
    expect(detalle.json().status).toBe("expired");

    const historial = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/plans.plan/${planId}`,
      headers,
    });
    expect(
      historial
        .json()
        .history.some((fila: { action: string }) => fila.action === "plans.plan.expired"),
    ).toBe(true);

    // correr de nuevo no lo vuelve a tocar: ya no está 'active'
    const segunda = await expirePlans({ tenantId: tenantId as never });
    expect(segunda.map((v) => v.planId)).not.toContain(planId);
  });

  it("avisa una sola vez antes de vencer, solo si quedan unidades sin consumir", async () => {
    const { sendExpiryNotices } = await import("@aurea/module-plans");
    const { withTenantTx } = await import("@aurea/db");

    const definicion = await crearDefinicion({ name: "Paquete con aviso", totalUnits: 2 });
    const emision = await emitirPlan(patientConEmail, definicion.json().id);
    const planId = emision.json().id;

    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query("UPDATE plans.plan SET expires_at = now() + interval '2 days' WHERE id = $1", [
        planId,
      ]),
    );

    const primeraVez = await sendExpiryNotices({ tenantId: tenantId as never }, 7);
    expect(primeraVez.map((n) => n.planId)).toContain(planId);

    // ya se avisó: correr de nuevo no lo manda otra vez
    const segundaVez = await sendExpiryNotices({ tenantId: tenantId as never }, 7);
    expect(segundaVez.map((n) => n.planId)).not.toContain(planId);
  });

  it("sin unidades disponibles, no avisa aunque esté por vencer", async () => {
    const { sendExpiryNotices } = await import("@aurea/module-plans");
    const { withTenantTx } = await import("@aurea/db");

    const definicion = await crearDefinicion({ name: "Paquete agotado", totalUnits: 1 });
    const emision = await emitirPlan(patientConEmail, definicion.json().id);
    const planId = emision.json().id;
    const turno = await crearTurnoAtendido(patientConEmail, BRANCH, PROFESSIONAL);
    await app.inject({
      method: "POST",
      url: `/v1/plans/${planId}/consume`,
      headers,
      payload: { appointmentId: turno },
    });

    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query("UPDATE plans.plan SET expires_at = now() + interval '2 days' WHERE id = $1", [
        planId,
      ]),
    );

    const avisos = await sendExpiryNotices({ tenantId: tenantId as never }, 7);
    expect(avisos.map((n) => n.planId)).not.toContain(planId);
  });
});
