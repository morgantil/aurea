/**
 * Pruebas de aceptación de reportes: los números tienen que cerrar con los datos cargados.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `4e900000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";

let patientId = "";
const hoy = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Reporte Prueba", document: `P${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;

  // dos ventas concretas
  for (const monto of ["300.00", "200.00"]) {
    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/lines`,
      headers,
      payload: { description: "Limpieza facial", quantity: 1, unitPrice: monto },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
      headers,
    });
  }

  // un cobro en efectivo y otro con tarjeta
  for (const [metodo, monto] of [
    ["cash", "100.00"],
    ["card", "150.00"],
  ] as const) {
    await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers,
      payload: { branchId: BRANCH, opening: "0.00" },
    });
    await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: metodo, amount: monto },
    });
  }
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("reportes", () => {
  it("los ingresos del día suman las ventas creadas", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/revenue?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().totalMinor).toBe("50000");
    expect(response.json().salesCount).toBe(2);
    expect(response.json().averageTicketMinor).toBe("25000");
  });

  it("la serie diaria tiene un punto por día del período", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/revenue?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.json().series).toHaveLength(1);
  });

  it("los cobros se separan por medio de pago con su participación", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/payments?from=${hoy}&to=${hoy}`,
      headers,
    });
    const metodos = response.json().methods as {
      method: string;
      amountMinor: string;
      share: number;
    }[];
    const efectivo = metodos.find((m) => m.method === "cash");
    const tarjeta = metodos.find((m) => m.method === "card");
    expect(efectivo?.amountMinor).toBe("10000");
    expect(tarjeta?.amountMinor).toBe("15000");
    expect(efectivo?.share).toBe(40);
    expect(tarjeta?.share).toBe(60);
  });

  it("el tablero compara contra el período anterior", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/dashboard?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const cuerpo = response.json();
    expect(cuerpo.revenue.totalMinor).toBe("50000");
    // sin ventas el día anterior, la variación es 100 %
    expect(cuerpo.revenue.variation.percent).toBe(100);
    expect(cuerpo.revenue.variation.direction).toBe("up");
    expect(cuerpo.appointments.noShowRate).toBe(0);
    expect(cuerpo.topServices[0]).toMatchObject({
      description: "Limpieza facial",
      amountMinor: "50000",
    });
  });

  it("rechaza un período inválido", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/revenue?from=${hoy}&to=2020-01-01`,
      headers,
    });
    expect(response.statusCode).toBe(400);
  });

  it("sin datos, los reportes devuelven cero y no fallan", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/reports/revenue?from=2020-01-01&to=2020-01-31",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().totalMinor).toBe("0");
    expect(response.json().averageTicketMinor).toBe("0");
  });

  it("la retención informa el período anterior comparado", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/retention?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveProperty("previousPeriod");
    expect(response.json().retentionRate).toBe(0);
  });

  it("el control de caja del período suma los cierres y marca las diferencias", async () => {
    const branchPropia = `11111111-2222-4111-8111-${Date.now().toString().slice(-12)}`;
    const abierta = await app.inject({
      method: "POST",
      url: "/v1/finance/cash/open",
      headers,
      payload: { branchId: branchPropia, opening: "0.00" },
    });
    const cashSessionId = abierta.json().cashSessionId;

    await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: branchPropia, method: "cash", amount: "50.00" },
    });

    await app.inject({
      method: "POST",
      url: `/v1/finance/cash/${cashSessionId}/close`,
      headers,
      payload: { counted: "40.00", reason: "faltante de prueba" },
    });

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/cash-control?from=${hoy}&to=${hoy}&branchId=${branchPropia}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    expect(cuerpo.sessionsCount).toBe(1);
    expect(cuerpo.withDifferenceCount).toBe(1);
    expect(cuerpo.sessions[0]).toMatchObject({
      cashSessionId,
      expectedMinor: "5000",
      countedMinor: "4000",
      differenceMinor: "-1000",
      differenceReason: "faltante de prueba",
    });
    expect(cuerpo.totals).toEqual({
      expectedMinor: "5000",
      countedMinor: "4000",
      differenceMinor: "-1000",
    });
  });

  it("un período sin cierres de caja lo dice con cero explícito, no con un error", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/reports/cash-control?from=2020-01-01&to=2020-01-31",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().sessionsCount).toBe(0);
    expect(response.json().sessions).toEqual([]);
  });

  it("las primeras consultas cuentan solo la primera atención real de cada paciente", async () => {
    // el profesional se inserta directo: crearlo por la API exige una sucursal real en app.branch,
    // y esta suite (como el resto) usa un BRANCH de convención que no está sembrado ahí.
    const professionalId = `4e900000-5555-4555-8555-${Date.now().toString().slice(-12)}`;
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dr. Primeras Consultas') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `primera-consulta-${Date.now()}`,
        name: "Consulta",
        durationMinutes: 30,
        price: "50.00",
      },
    });
    const serviceId = servicio.json().serviceId;

    const nuevoPaciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Paciente Nuevo", document: `N${Date.now().toString().slice(-8)}` },
    });
    const pacienteNuevoId = nuevoPaciente.json().patientId;

    // turno de hoy, atendido: cuenta como primera consulta
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId: pacienteNuevoId,
        serviceId,
        professionalId,
        startsAt: `${hoy}T15:00:00.000Z`,
        durationMinutes: 30,
      },
    });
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

    // el paciente de las otras pruebas ya tiene ventas pero ninguna atención: no debería aparecer
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/first-visits?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    expect(cuerpo.count).toBe(1);
    expect(cuerpo.patients).toHaveLength(1);
    expect(cuerpo.patients[0]).toMatchObject({
      patientId: pacienteNuevoId,
      patientName: "Paciente Nuevo",
    });
    expect(cuerpo.patients.some((p: { patientId: string }) => p.patientId === patientId)).toBe(
      false,
    );
  });

  it("un período sin primeras consultas lo dice con cero explícito", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/reports/first-visits?from=2020-01-01&to=2020-01-31",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().count).toBe(0);
    expect(response.json().patients).toEqual([]);
  });
});
