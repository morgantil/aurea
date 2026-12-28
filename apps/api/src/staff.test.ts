/**
 * Pruebas de aceptación de comisiones: devengo sobre turno atendido y liquidación quincenal.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `57aff000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";
const PROFESSIONAL = "57aff000-3333-4333-8333-57aff00057af";

let patientId = "";
let serviceId = "";
let appointmentId = "";

const fecha = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Comisión Prueba", document: `C${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "comision-test", name: "Tratamiento", durationMinutes: 60, price: "500.00" },
  });
  serviceId = servicio.json().serviceId;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1, $2, $3, 'Dra. Comisión') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL, BRANCH],
    );
  });

  const turno = await app.inject({
    method: "POST",
    url: "/v1/scheduling/appointments",
    headers,
    payload: {
      branchId: BRANCH,
      patientId,
      serviceId,
      professionalId: PROFESSIONAL,
      startsAt: `${fecha}T15:00:00.000Z`,
      durationMinutes: 60,
    },
  });
  appointmentId = turno.json().appointmentId;

  // se marca como atendido para que devengue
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
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("comisiones", () => {
  it("un turno no atendido no devenga", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const otroTurno = "57aff000-4444-4444-8444-57aff00057af";
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at, price_minor)
         VALUES ($1,$2,$3,$4,$5,$6, now() + interval '3 days', now() + interval '3 days 1 hour', 50000)`,
        [tenantId, otroTurno, BRANCH, patientId, serviceId, PROFESSIONAL],
      );
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/staff/appointments/${otroTurno}/accrue`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().amountMinor).toBe("0");
    expect(response.json().skipped).toContain("scheduled");
  });

  it("crea la regla del 30 % y devenga sobre el turno atendido", async () => {
    const regla = await app.inject({
      method: "POST",
      url: "/v1/staff/rules",
      headers,
      payload: { professionalId: PROFESSIONAL, kind: "percent", value: 3000 },
    });
    expect(regla.statusCode, JSON.stringify(regla.json())).toBe(201);

    const devengo = await app.inject({
      method: "POST",
      url: `/v1/staff/appointments/${appointmentId}/accrue`,
      headers,
    });
    expect(devengo.statusCode, JSON.stringify(devengo.json())).toBe(200);
    // el turno se creó sin precio: la base es cero, así que no hay comisión
    expect(devengo.json().amountMinor).toBe("0");
  });

  it("no devenga dos veces el mismo turno", async () => {
    const { withTenantTx } = await import("@aurea/db");
    // se le pone precio al turno para que la comisión exista
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query("UPDATE scheduling.appointment SET price_minor = 50000 WHERE id = $1", [
        appointmentId,
      ]);
    });

    const primero = await app.inject({
      method: "POST",
      url: `/v1/staff/appointments/${appointmentId}/accrue`,
      headers,
    });
    expect(primero.json().amountMinor).toBe("15000");

    const segundo = await app.inject({
      method: "POST",
      url: `/v1/staff/appointments/${appointmentId}/accrue`,
      headers,
    });
    expect(segundo.json().amountMinor).toBe("0");
    expect(segundo.json().skipped).toContain("ya devengado");
  });

  it("las comisiones pendientes se listan", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/staff/professionals/${PROFESSIONAL}/commissions`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().commissions.length).toBe(1);
    expect(response.json().commissions[0].amountMinor).toBe("15000");
  });

  it("liquida la quincena y deja el comprobante", async () => {
    const mes = fecha.slice(0, 7);
    const quincena = Number(fecha.slice(8, 10)) <= 15 ? 1 : 2;

    const liquidacion = await app.inject({
      method: "POST",
      url: `/v1/staff/professionals/${PROFESSIONAL}/settle`,
      headers,
      payload: { month: mes, half: quincena },
    });
    expect(liquidacion.statusCode, JSON.stringify(liquidacion.json())).toBe(201);
    expect(liquidacion.json().totalMinor).toBe("15000");

    const pendientes = await app.inject({
      method: "GET",
      url: `/v1/staff/professionals/${PROFESSIONAL}/commissions`,
      headers,
    });
    expect(pendientes.json().commissions).toEqual([]);

    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/settlements?professionalId=${PROFESSIONAL}`,
      headers,
    });
    expect(lista.json().settlements.length).toBe(1);
  });

  it("no se liquida dos veces la misma quincena", async () => {
    const mes = fecha.slice(0, 7);
    const quincena = Number(fecha.slice(8, 10)) <= 15 ? 1 : 2;
    const response = await app.inject({
      method: "POST",
      url: `/v1/staff/professionals/${PROFESSIONAL}/settle`,
      headers,
      payload: { month: mes, half: quincena },
    });
    // assertPeriodNotSettled corta antes: el período ya tiene una liquidación vigente, con mensaje
    // claro, en vez del más confuso "no hay comisiones pendientes" (412) de antes.
    expect(response.statusCode, JSON.stringify(response.json())).toBe(409);
  });

  it("pagina las liquidaciones por cursor, sin repetir ni saltar (RT-10, HU-148)", async () => {
    const profesionalCursor = "57aff000-4444-4444-8444-57aff000cccc";
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      for (let i = 0; i < 3; i++) {
        await tx.query(
          `INSERT INTO staff.settlement (tenant_id, professional_id, period_start, period_end, total_minor)
           VALUES ($1, $2, $3::date, ($3::date + interval '14 days')::date, 10000)`,
          [tenantId, profesionalCursor, `2025-0${i + 1}-01`],
        );
      }
    });

    const primera = await app.inject({
      method: "GET",
      url: `/v1/staff/settlements?professionalId=${profesionalCursor}&limit=2`,
      headers,
    });
    const primeraBody = primera.json();
    expect(primeraBody.settlements).toHaveLength(2);
    expect(typeof primeraBody.nextCursor).toBe("string");

    const segunda = await app.inject({
      method: "GET",
      url: `/v1/staff/settlements?professionalId=${profesionalCursor}&limit=2&cursor=${primeraBody.nextCursor}`,
      headers,
    });
    const segundaBody = segunda.json();
    expect(segundaBody.settlements).toHaveLength(1);
    expect(segundaBody.nextCursor).toBeNull();
    const idsPrimera = primeraBody.settlements.map((s: { id: string }) => s.id);
    const idsSegunda = segundaBody.settlements.map((s: { id: string }) => s.id);
    expect(idsPrimera.some((id: string) => idsSegunda.includes(id))).toBe(false);
  });

  it("si un turno se corrige después de liquidar, se rechaza en vez de duplicar la liquidación", async () => {
    const { settlementPeriod } = await import("@aurea/module-staff");
    const mes = fecha.slice(0, 7);
    const quincena = Number(fecha.slice(8, 10)) <= 15 ? 1 : 2;
    const periodo = settlementPeriod(mes, quincena);

    // un turno se corrige después de la liquidación y vuelve a devengar dentro del mismo período
    const { withTenantTx } = await import("@aurea/db");
    const otroTurno = "57aff000-5555-4555-8555-57aff00057af";
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO staff.commission_entry
           (tenant_id, id, professional_id, appointment_id, base_minor, amount_minor, earned_on)
         VALUES ($1, gen_random_uuid(), $2, $3, 50000, 15000, $4::date)`,
        [tenantId, PROFESSIONAL, otroTurno, periodo.start],
      );
    });

    const response = await app.inject({
      method: "POST",
      url: `/v1/staff/professionals/${PROFESSIONAL}/settle`,
      headers,
      payload: { month: mes, half: quincena },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(409);

    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/settlements?professionalId=${PROFESSIONAL}`,
      headers,
    });
    expect(lista.json().settlements.length).toBe(1);
  });

  it("paga la liquidación y asienta el gasto contra caja, sin pagarla dos veces", async () => {
    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/settlements?professionalId=${PROFESSIONAL}`,
      headers,
    });
    const settlementId = lista.json().settlements[0].id;

    // pagar en efectivo exige una caja abierta en la sucursal del profesional
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO finance.cash_session (tenant_id, id, branch_id, status, created_by)
         VALUES ($1, gen_random_uuid(), $2, 'open', $3)
         ON CONFLICT DO NOTHING`,
        [tenantId, BRANCH, headers["x-user-id"]],
      );
    });

    const pago = await app.inject({
      method: "POST",
      url: `/v1/staff/settlements/${settlementId}/pay`,
      headers,
      payload: { method: "cash" },
    });
    expect(pago.statusCode, JSON.stringify(pago.json())).toBe(201);
    expect(pago.json().journalEntryId).toBeTruthy();

    const segunda = await app.inject({
      method: "POST",
      url: `/v1/staff/settlements/${settlementId}/pay`,
      headers,
      payload: { method: "cash" },
    });
    expect(segunda.statusCode, JSON.stringify(segunda.json())).toBe(409);

    const listaPagada = await app.inject({
      method: "GET",
      url: `/v1/staff/settlements?professionalId=${PROFESSIONAL}`,
      headers,
    });
    expect(listaPagada.json().settlements[0].status).toBe("paid");
  });
});

describe("derivador, honorario y reversa (HU-026)", () => {
  const DERIVADOR = "57aff000-6666-4666-8666-57aff00057af";
  const SENIOR = "57aff000-7777-4777-8777-57aff00057af";
  let turnoDerivado = "";
  let turnoSenior = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Derivadora'), ($1, $4, $3, 'Dra. Senior')
         ON CONFLICT DO NOTHING`,
        [tenantId, DERIVADOR, BRANCH, SENIOR],
      );
    });

    await app.inject({
      method: "POST",
      url: "/v1/staff/rules",
      headers,
      payload: { professionalId: DERIVADOR, kind: "percent", value: 1000 },
    });

    const derivado = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${fecha}T16:00:00.000Z`,
        durationMinutes: 60,
      },
    });
    turnoDerivado = derivado.json().appointmentId;
    const { withTenantTx: tx2 } = await import("@aurea/db");
    await tx2({ tenantId: tenantId as never }, async (tx) => {
      await tx.query("UPDATE scheduling.appointment SET price_minor = 50000 WHERE id = $1", [
        turnoDerivado,
      ]);
    });

    const conSenior = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: SENIOR,
        startsAt: `${fecha}T17:00:00.000Z`,
        durationMinutes: 60,
      },
    });
    turnoSenior = conSenior.json().appointmentId;

    for (const turno of [turnoDerivado, turnoSenior]) {
      await app.inject({
        method: "POST",
        url: `/v1/scheduling/appointments/${turno}/status`,
        headers,
        payload: { status: "in_room" },
      });
      await app.inject({
        method: "POST",
        url: `/v1/scheduling/appointments/${turno}/status`,
        headers,
        payload: { status: "attended" },
      });
    }
  });

  it("CMS-02: una misma venta genera comisión para quien atendió y para su derivador", async () => {
    const referido = await app.inject({
      method: "PUT",
      url: `/v1/staff/appointments/${turnoDerivado}/referral`,
      headers,
      payload: { referredById: DERIVADOR },
    });
    expect(referido.statusCode, JSON.stringify(referido.json())).toBe(200);

    const devengo = await app.inject({
      method: "POST",
      url: `/v1/staff/appointments/${turnoDerivado}/accrue`,
      headers,
    });
    expect(devengo.statusCode, JSON.stringify(devengo.json())).toBe(200);
    expect(devengo.json().amountMinor).toBe("15000");
    expect(devengo.json().referral.amountMinor).toBe("5000");

    const pendientesDerivador = await app.inject({
      method: "GET",
      url: `/v1/staff/professionals/${DERIVADOR}/commissions`,
      headers,
    });
    expect(pendientesDerivador.json().commissions).toEqual([
      expect.objectContaining({ concept: "referral", amountMinor: "5000" }),
    ]);
  });

  it("CMS-06: un profesional con categoría y tarifa vigente devenga su honorario", async () => {
    const categoria = await app.inject({
      method: "POST",
      url: `/v1/staff/professionals/${SENIOR}/category`,
      headers,
      payload: { category: "senior" },
    });
    expect(categoria.statusCode, JSON.stringify(categoria.json())).toBe(200);

    const tarifa = await app.inject({
      method: "POST",
      url: "/v1/staff/fee-rates",
      headers,
      payload: { category: "senior", valueMinor: 8000 },
    });
    expect(tarifa.statusCode, JSON.stringify(tarifa.json())).toBe(201);

    const devengo = await app.inject({
      method: "POST",
      url: `/v1/staff/appointments/${turnoSenior}/accrue`,
      headers,
    });
    expect(devengo.statusCode, JSON.stringify(devengo.json())).toBe(200);
    expect(devengo.json().fee.amountMinor).toBe("8000");

    const pendientesSenior = await app.inject({
      method: "GET",
      url: `/v1/staff/professionals/${SENIOR}/commissions`,
      headers,
    });
    expect(pendientesSenior.json().commissions).toEqual(
      expect.arrayContaining([expect.objectContaining({ concept: "fee", amountMinor: "8000" })]),
    );
  });

  it("CMS-04: una comisión devengada se revierte y deja de contar como pendiente", async () => {
    const pendientes = await app.inject({
      method: "GET",
      url: `/v1/staff/professionals/${DERIVADOR}/commissions`,
      headers,
    });
    const entryId = pendientes.json().commissions[0].id;

    const reversa = await app.inject({
      method: "POST",
      url: `/v1/staff/commissions/${entryId}/reverse`,
      headers,
      payload: { reason: "la venta se anuló" },
    });
    expect(reversa.statusCode, JSON.stringify(reversa.json())).toBe(200);
    expect(reversa.json().status).toBe("reversed");

    const otraVez = await app.inject({
      method: "POST",
      url: `/v1/staff/commissions/${entryId}/reverse`,
      headers,
      payload: { reason: "intento repetido" },
    });
    expect(otraVez.statusCode, JSON.stringify(otraVez.json())).toBe(409);

    const pendientesLuego = await app.inject({
      method: "GET",
      url: `/v1/staff/professionals/${DERIVADOR}/commissions`,
      headers,
    });
    expect(pendientesLuego.json().commissions).toEqual([]);
  });

  it("CMS-07: el reporte suma los devengados no revertidos de un período", async () => {
    const reporte = await app.inject({
      method: "GET",
      url: `/v1/staff/commissions/report?from=${fecha}&to=${fecha}&professionalId=${SENIOR}`,
      headers,
    });
    expect(reporte.statusCode, JSON.stringify(reporte.json())).toBe(200);
    const total = reporte
      .json()
      .rows.reduce(
        (suma: number, fila: { amountMinor: string }) => suma + Number(fila.amountMinor),
        0,
      );
    expect(String(total)).toBe(reporte.json().totalMinor);
    expect(reporte.json().rows.some((fila: { concept: string }) => fila.concept === "fee")).toBe(
      true,
    );
  });
});

describe("objetivos comerciales (RRH-06, HU-045)", () => {
  const VENDEDORA = "57aff000-8888-4888-8888-57aff00057af";
  const periodStart = fecha;
  const periodEnd = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  let targetId = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Vendedora') ON CONFLICT DO NOTHING`,
        [tenantId, VENDEDORA, BRANCH],
      );
    });
  });

  it("el objetivo se fija sin avance (el avance se calcula, no se carga)", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/staff/targets",
      headers,
      payload: { professionalId: VENDEDORA, periodStart, periodEnd, targetMinor: 100000 },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    targetId = response.json().id;

    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/targets?professionalId=${VENDEDORA}`,
      headers,
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().targets).toEqual([
      expect.objectContaining({ id: targetId, achieved_minor: "0", percentage: 0 }),
    ]);
  });

  it("una venta dentro del período se suma al avance", async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO staff.commission_entry
           (tenant_id, id, professional_id, appointment_id, base_minor, amount_minor, earned_on)
         VALUES ($1, gen_random_uuid(), $2, gen_random_uuid(), 40000, 12000, $3::date)`,
        [tenantId, VENDEDORA, periodStart],
      );
    });

    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/targets?professionalId=${VENDEDORA}`,
      headers,
    });
    expect(lista.json().targets[0].achieved_minor).toBe("40000");
    expect(lista.json().targets[0].percentage).toBe(40);
  });

  it("una comisión revertida no cuenta para el avance", async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO staff.commission_entry
           (tenant_id, id, professional_id, appointment_id, base_minor, amount_minor, earned_on, status)
         VALUES ($1, gen_random_uuid(), $2, gen_random_uuid(), 60000, 18000, $3::date, 'reversed')`,
        [tenantId, VENDEDORA, periodStart],
      );
    });

    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/targets?professionalId=${VENDEDORA}`,
      headers,
    });
    expect(lista.json().targets[0].achieved_minor).toBe("40000");
  });

  it("una venta fuera del período no cuenta para el avance", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const fueraDePeriodo = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO staff.commission_entry
           (tenant_id, id, professional_id, appointment_id, base_minor, amount_minor, earned_on)
         VALUES ($1, gen_random_uuid(), $2, gen_random_uuid(), 99999, 30000, $3::date)`,
        [tenantId, VENDEDORA, fueraDePeriodo],
      );
    });

    const lista = await app.inject({
      method: "GET",
      url: `/v1/staff/targets?professionalId=${VENDEDORA}`,
      headers,
    });
    expect(lista.json().targets[0].achieved_minor).toBe("40000");
  });

  it("sin el permiso de objetivos, no se puede fijar ni ver", async () => {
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
    const usuario = (await crearUsuarioSinPermisos(app, tenantId, admin)).headers;

    const fijar = await app.inject({
      method: "POST",
      url: "/v1/staff/targets",
      headers: usuario,
      payload: { professionalId: VENDEDORA, periodStart, periodEnd, targetMinor: 1000 },
    });
    expect(fijar.statusCode).toBe(403);

    const ver = await app.inject({
      method: "GET",
      url: `/v1/staff/targets?professionalId=${VENDEDORA}`,
      headers: usuario,
    });
    expect(ver.statusCode).toBe(403);
  });
});
