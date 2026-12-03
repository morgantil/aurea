/**
 * Pruebas de aceptación del copiloto: responde con datos, no inventa y no modifica nada.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `c0901700-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  // datos mínimos: dos pacientes y una venta
  for (const nombre of ["Copiloto Uno", "Copiloto Dos"]) {
    await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: nombre,
        document: `C${Date.now().toString().slice(-8)}${nombre.slice(-3)}`,
      },
    });
  }
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("copiloto", () => {
  it("responde la agenda del día con un dato real", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cómo está la agenda de hoy?" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().intent).toBe("agenda_hoy");
    expect(response.json().answer).toContain("turnos");
    expect(response.json().facts).toHaveProperty("turnos");
  });

  it("cuenta los pacientes inactivos", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuántos pacientes están inactivos hace meses?" },
    });
    expect(response.json().intent).toBe("pacientes_inactivos");
    expect(Number(response.json().facts.inactivos)).toBeGreaterThanOrEqual(2);
  });

  it("informa los ingresos del mes", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuánto facturamos este mes?" },
    });
    expect(response.json().intent).toBe("ingresos_periodo");
    expect(response.json().answer).toMatch(/factur/i);
  });

  it("cuando no entiende, lo dice y sugiere", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Qué opinás del color de la pared?" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().intent).toBeNull();
    expect(response.json().answer).toContain("No puedo responder");
    expect(response.json().suggestions.length).toBeGreaterThan(0);
  });

  it("se niega a modificar datos", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "borra la ficha del paciente" },
    });
    expect(response.statusCode).toBe(412);
    expect(response.json().detail).toContain("solo consulta");
  });

  it("guarda la conversación y su trazabilidad", async () => {
    const primera = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cómo está la agenda de hoy?" },
    });
    const conversationId = primera.json().conversationId;

    const segunda = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuánto facturamos este mes?", conversationId },
    });
    expect(segunda.json().conversationId).toBe(conversationId);

    const historial = await app.inject({
      method: "GET",
      url: `/v1/copilot/conversations/${conversationId}`,
      headers,
    });
    expect(historial.statusCode).toBe(200);
    expect(historial.json().messages.length).toBe(4);
  });

  it("rechaza preguntas demasiado cortas", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "hola" },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("copiloto: más intenciones (HU-050)", () => {
  const BRANCH = "c0901700-0000-4000-8000-00000000000a";
  const PROFESSIONAL = "c0901700-3333-4333-8333-c0901700c090";
  let patientId = "";
  let serviceId = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Copiloto') ON CONFLICT DO NOTHING`,
        [tenantId, PROFESSIONAL, BRANCH],
      ),
    );
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Copiloto Tres", document: `C${Date.now().toString().slice(-8)}` },
    });
    patientId = paciente.json().patientId;
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: "copiloto-test",
        name: "Tratamiento Copiloto",
        durationMinutes: 30,
        price: "500.00",
      },
    });
    serviceId = servicio.json().serviceId;
  });

  it("responde la agenda de mañana, no la de hoy", async () => {
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: new Date(Date.now() + 25 * 3_600_000).toISOString(),
        durationMinutes: 30,
      },
    });
    expect(turno.statusCode, JSON.stringify(turno.json())).toBe(201);

    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cómo está la agenda de mañana?" },
    });
    expect(response.json().intent).toBe("turnos_manana");
    expect(Number(response.json().facts.turnos)).toBeGreaterThanOrEqual(1);
  });

  it("cuenta las inasistencias del mes", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const turnoId = crypto.randomUUID();
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at, status)
         VALUES ($1,$2,$3,$4,$5,$6, date_trunc('month', now()) + interval '1 day',
                 date_trunc('month', now()) + interval '1 day 30 minutes', 'no_show')`,
        [tenantId, turnoId, BRANCH, patientId, serviceId, PROFESSIONAL],
      ),
    );

    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuántas inasistencias hubo este mes?" },
    });
    expect(response.json().intent).toBe("inasistencias_mes");
    expect(Number(response.json().facts.inasistencias)).toBeGreaterThanOrEqual(1);
  });

  it("cuenta los productos con stock bajo", async () => {
    const producto = await app.inject({
      method: "POST",
      url: "/v1/inventory/products",
      headers,
      payload: { code: "copiloto-insumo", name: "Insumo Copiloto", minStock: 10 },
    });
    expect(producto.statusCode, JSON.stringify(producto.json())).toBe(201);
    const productId = producto.json().productId;

    const ajuste = await app.inject({
      method: "POST",
      url: "/v1/inventory/adjust",
      headers,
      payload: { branchId: BRANCH, productId, counted: 2, reason: "stock inicial bajo" },
    });
    expect(ajuste.statusCode, JSON.stringify(ajuste.json())).toBe(200);

    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Qué productos tienen poco stock?" },
    });
    expect(response.json().intent).toBe("stock_bajo");
    expect(Number(response.json().facts.productos)).toBeGreaterThanOrEqual(1);
  });

  it("suma las comisiones pendientes de liquidar", async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        `INSERT INTO staff.commission_entry
           (tenant_id, id, professional_id, appointment_id, base_minor, amount_minor, earned_on)
         VALUES ($1, gen_random_uuid(), $2, gen_random_uuid(), 50000, 15000, current_date)`,
        [tenantId, PROFESSIONAL],
      ),
    );

    const response = await app.inject({
      method: "POST",
      url: "/v1/copilot/ask",
      headers,
      payload: { question: "¿Cuánto hay de comisiones pendientes de liquidar?" },
    });
    expect(response.json().intent).toBe("comisiones_pendientes");
    expect(Number(response.json().facts.entradas)).toBeGreaterThanOrEqual(1);
  });
});
