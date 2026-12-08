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

/**
 * Una hora fija de "hoy" ya pasada rechaza el turno ("no se puede agendar en el pasado"): la
 * corrida de la suite no es instantánea y, de tarde, el reloj real puede superarla. Se usa la
 * hora fija si todavía no pasó, o un rato después de ahora si ya pasó — sigue siendo "hoy" para
 * que los reportes de este mismo día lo sigan contando.
 */
function horaFutura(horaFija: string): string {
  const candidata = new Date(`${hoy}T${horaFija}:00.000Z`);
  const minima = new Date(Date.now() + 5 * 60_000);
  return (candidata > minima ? candidata : minima).toISOString();
}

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

    // turno de hoy, atendido: cuenta como primera consulta. La hora es "ahora", no un horario fijo
    // (15:00 UTC): un horario fijo queda en el pasado para la regla de "no agendar en el pasado"
    // apenas la corrida pasa de esa hora, y la prueba se vuelve flaky según cuándo se la corra.
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId: pacienteNuevoId,
        serviceId,
        professionalId,
        startsAt: new Date().toISOString(),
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

  it("la rentabilidad de la sesión descuenta el costo de los insumos consumidos", async () => {
    const professionalId = `4e900000-6666-4666-8666-${Date.now().toString().slice(-12)}`;
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dr. Rentabilidad') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `rentabilidad-${Date.now()}`,
        name: "Peeling",
        durationMinutes: 45,
        price: "500.00",
      },
    });
    const serviceId = servicio.json().serviceId;

    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: `insumo-${Date.now()}`, name: "Ácido", unit: "unit", cost: "10.00" },
    });
    const productId = producto.json().productId;

    await app.inject({
      method: "POST",
      url: "/v1/inventory/movements",
      headers,
      payload: { branchId: BRANCH, productId, kind: "in", quantity: 10, reason: "compra" },
    });

    await app.inject({
      method: "POST",
      url: `/v1/inventory/services/${serviceId}/consumption`,
      headers,
      payload: { productId, quantity: 2 },
    });

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId,
        startsAt: horaFutura("16:00"),
        durationMinutes: 45,
      },
    });
    const appointmentId = turno.json().appointmentId;

    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query("UPDATE scheduling.appointment SET price_minor = 50000 WHERE id = $1", [
        appointmentId,
      ]);
    });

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

    await app.inject({
      method: "POST",
      url: `/v1/inventory/appointments/${appointmentId}/consume`,
      headers,
    });

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/profitability?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    const sesion = cuerpo.sessions.find(
      (s: { appointmentId: string }) => s.appointmentId === appointmentId,
    );
    expect(sesion).toMatchObject({
      revenueMinor: "50000",
      costMinor: "2000",
      profitMinor: "48000",
      marginPercent: 96,
    });
  });

  it("una sesión atendida sin insumos consumidos tiene costo cero, no un error", async () => {
    const professionalId = `4e900000-7777-4777-8777-${Date.now().toString().slice(-12)}`;
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Sin Insumos') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `sin-insumos-${Date.now()}`,
        name: "Consulta sin insumos",
        durationMinutes: 20,
        price: "100.00",
      },
    });
    const serviceId = servicio.json().serviceId;

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId,
        startsAt: horaFutura("17:00"),
        durationMinutes: 20,
      },
    });
    const appointmentId = turno.json().appointmentId;

    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query("UPDATE scheduling.appointment SET price_minor = 10000 WHERE id = $1", [
        appointmentId,
      ]);
    });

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

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/profitability?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    const sesion = response
      .json()
      .sessions.find((s: { appointmentId: string }) => s.appointmentId === appointmentId);
    expect(sesion).toMatchObject({ revenueMinor: "10000", costMinor: "0", profitMinor: "10000" });
  });

  it("la agenda detallada lista cada turno del período, de cualquier estado", async () => {
    const professionalId = `4e900000-8888-4888-8888-${Date.now().toString().slice(-12)}`;
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dr. Agenda') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `agenda-detalle-${Date.now()}`,
        name: "Control",
        durationMinutes: 15,
        price: "80.00",
      },
    });
    const serviceId = servicio.json().serviceId;

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId,
        startsAt: horaFutura("19:00"),
        durationMinutes: 15,
      },
    });
    const appointmentId = turno.json().appointmentId;

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/agenda-detail?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    expect(cuerpo.count).toBe(cuerpo.appointments.length);
    const fila = cuerpo.appointments.find(
      (a: { appointmentId: string }) => a.appointmentId === appointmentId,
    );
    expect(fila).toMatchObject({
      status: "scheduled",
      serviceName: "Control",
      professionalName: "Dr. Agenda",
    });

    const otraSucursal = `4e900000-9999-4999-9999-${Date.now().toString().slice(-12)}`;
    const filtrado = await app.inject({
      method: "GET",
      url: `/v1/reports/agenda-detail?from=${hoy}&to=${hoy}&branchId=${otraSucursal}`,
      headers,
    });
    expect(filtrado.json().count).toBe(0);
  });

  it("exporta un reporte tabular a CSV y deja el registro de acceso (REP-03)", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/payments?from=${hoy}&to=${hoy}&format=csv`,
      headers,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.body).toContain("method");
    expect(response.body.split("\n").length).toBeGreaterThan(1);

    const { withTenantTx } = await import("@aurea/db");
    const registro = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        `SELECT action FROM audit.log
          WHERE action = 'reports.export' ORDER BY created_at DESC LIMIT 1`,
      );
      return rows[0];
    });
    expect(registro).toMatchObject({ action: "reports.export" });
  });

  it("exportar un período sin datos da un archivo vacío, no un error", async () => {
    const sinDatos = `2020-01-01`;
    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/top-services?from=${sinDatos}&to=${sinDatos}&format=csv`,
      headers,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.body).toBe("");
  });

  it("las inasistencias se filtran por cliente, profesional y sucursal (AGE-16)", async () => {
    const professionalId = `4e900000-7777-4777-7777-${Date.now().toString().slice(-12)}`;
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Inasistencia') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `no-show-${Date.now()}`,
        name: "Control de inasistencia",
        durationMinutes: 15,
        price: "50.00",
      },
    });
    const serviceId = servicio.json().serviceId;

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId,
        startsAt: horaFutura("21:00"),
        durationMinutes: 15,
      },
    });
    const appointmentId = turno.json().appointmentId;

    await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${appointmentId}/status`,
      headers,
      payload: { status: "no_show" },
    });

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/no-shows?from=${hoy}&to=${hoy}&professionalId=${professionalId}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    expect(cuerpo.count).toBe(1);
    expect(cuerpo.noShows[0]).toMatchObject({
      appointmentId,
      professionalName: "Dra. Inasistencia",
    });

    const otroPaciente = `4e900000-6666-4666-6666-${Date.now().toString().slice(-12)}`;
    const filtrado = await app.inject({
      method: "GET",
      url: `/v1/reports/no-shows?from=${hoy}&to=${hoy}&patientId=${otroPaciente}`,
      headers,
    });
    expect(filtrado.json().count).toBe(0);
  });

  it("la producción por profesional suma sesiones atendidas e ignora las anuladas (REP-07)", async () => {
    const professionalId = `4e900000-5050-4505-8505-${Date.now().toString().slice(-12)}`;
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Producción') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, BRANCH],
      );
    });

    const limpieza = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `produccion-limpieza-${Date.now()}`,
        name: "Limpieza",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    const limpiezaId = limpieza.json().serviceId;

    const peeling = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: `produccion-peeling-${Date.now()}`,
        name: "Peeling",
        durationMinutes: 30,
        price: "150.00",
      },
    });
    const peelingId = peeling.json().serviceId;

    // horas distintas y suficientemente separadas: el profesional no puede tener dos turnos vivos
    // que se solapen (restricción `appointment_professional_no_overlap`), y `horaFutura` recorta
    // cualquier hora fija ya pasada al mismo "ahora + 5 minutos" — con horas fijas cercanas entre
    // sí (08:00, 08:45) eso las colapsaba al mismo instante. Se arma cada hora a partir de la
    // anterior, nunca de un string fijo, para que siempre queden en el futuro y separadas.
    let proximoInicio = new Date(Date.now() + 10 * 60_000);
    function siguienteHora(): string {
      const inicio = proximoInicio;
      proximoInicio = new Date(proximoInicio.getTime() + 45 * 60_000);
      return inicio.toISOString();
    }

    // el alta de un turno no copia el precio del servicio (igual que en la prueba de
    // `profitability`, más arriba): se fija a mano para que el ingreso del reporte sea previsible.
    async function turnoAtendido(serviceId: string, priceMinor: number) {
      const turno = await app.inject({
        method: "POST",
        url: "/v1/scheduling/appointments",
        headers,
        payload: {
          branchId: BRANCH,
          patientId,
          serviceId,
          professionalId,
          startsAt: siguienteHora(),
          durationMinutes: 30,
        },
      });
      const appointmentId = turno.json().appointmentId;
      await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
        await tx.query("UPDATE scheduling.appointment SET price_minor = $1 WHERE id = $2", [
          priceMinor,
          appointmentId,
        ]);
      });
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
      return appointmentId as string;
    }

    await turnoAtendido(limpiezaId, 10000);
    await turnoAtendido(peelingId, 15000);

    const anulado = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId: limpiezaId,
        professionalId,
        startsAt: siguienteHora(),
        durationMinutes: 30,
      },
    });
    await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${anulado.json().appointmentId}/status`,
      headers,
      payload: { status: "cancelled", reason: "prueba REP-07" },
    });

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/professional-production?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const cuerpo = response.json();
    const profesional = cuerpo.professionals.find(
      (p: { professionalId: string }) => p.professionalId === professionalId,
    );
    expect(profesional).toMatchObject({
      professionalName: "Dra. Producción",
      sessions: 2,
      revenueMinor: "25000",
    });
    expect(
      profesional.services.sort((a: { serviceName: string }, b: { serviceName: string }) =>
        a.serviceName.localeCompare(b.serviceName),
      ),
    ).toMatchObject([
      { serviceName: "Limpieza", sessions: 1, revenueMinor: "10000" },
      { serviceName: "Peeling", sessions: 1, revenueMinor: "15000" },
    ]);

    const otraSucursal = `4e900000-6060-4606-8606-${Date.now().toString().slice(-12)}`;
    const filtrado = await app.inject({
      method: "GET",
      url: `/v1/reports/professional-production?from=${hoy}&to=${hoy}&branchId=${otraSucursal}`,
      headers,
    });
    expect(filtrado.json().professionals).toHaveLength(0);

    const csv = await app.inject({
      method: "GET",
      url: `/v1/reports/professional-production?from=${hoy}&to=${hoy}&format=csv`,
      headers,
    });
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain("professionalName");
  });

  it("la rentabilidad por medio de pago suma ingreso y costo financiero del período (REP-09)", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/finance/payment-methods/card/cost",
      headers,
      payload: { costBps: 1000 }, // 10%, números redondos para la prueba
    });

    // la tarjeta de `beforeAll` (150.00) ya se cobró antes de configurar el costo: queda sin
    // costo financiero, como corresponde — el costo no es retroactivo.
    const nuevoCobro = await app.inject({
      method: "POST",
      url: "/v1/finance/payments",
      headers,
      payload: { patientId, branchId: BRANCH, method: "card", amount: "200.00" },
    });
    expect(nuevoCobro.statusCode, JSON.stringify(nuevoCobro.json())).toBe(201);
    expect(nuevoCobro.json().costMinor).toBe("2000"); // 10% de $200,00

    const response = await app.inject({
      method: "GET",
      url: `/v1/reports/payment-method-profitability?from=${hoy}&to=${hoy}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const metodos = response.json().methods as {
      method: string;
      revenueMinor: string;
      costMinor: string;
      marginMinor: string;
    }[];

    const tarjeta = metodos.find((m) => m.method === "card");
    expect(tarjeta).toMatchObject({
      revenueMinor: "35000",
      costMinor: "2000",
      marginMinor: "33000",
    });

    // la tarjeta queda aislada (ningún otro caso de esta suite cobra con "card"), así que se
    // verifica con números exactos; el efectivo lo usa también "el control de caja del período"
    // más arriba, así que acá solo se confirma que, sin costo configurado, no suma ninguno —
    // sin fijar un monto exacto que otra prueba podría mover.
    const efectivo = metodos.find((m) => m.method === "cash");
    expect(efectivo).toMatchObject({ costMinor: "0", marginMinor: efectivo?.revenueMinor });

    const csv = await app.inject({
      method: "GET",
      url: `/v1/reports/payment-method-profitability?from=${hoy}&to=${hoy}&format=csv`,
      headers,
    });
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.body).toContain("method");
  });
});
