/**
 * Pruebas de aceptación de ventas: descuento con motivo y conversión con prorrateo exacto.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `5a1e5000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";

let patientId = "";
let quoteId = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Venta Prueba", document: `V${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("ventas", () => {
  it("crea un presupuesto", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    quoteId = response.json().quoteId;
  });

  it("agrega líneas y calcula el total", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteId}/lines`,
      headers,
      payload: { description: "Limpieza facial", quantity: 1, unitPrice: "450.00" },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteId}/lines`,
      headers,
      payload: { description: "Peeling", quantity: 1, unitPrice: "300.00" },
    });
    const response = await app.inject({
      method: "GET",
      url: `/v1/sales/quotes/${quoteId}`,
      headers,
    });
    expect(response.json().totalMinor).toBe("75000");
  });

  it("rechaza un descuento sin motivo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteId}/lines`,
      headers,
      payload: { kind: "discount", description: "Descuento", quantity: 1, unitPrice: "75.00" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("aplica un descuento con motivo y baja el total", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteId}/lines`,
      headers,
      payload: {
        kind: "discount",
        description: "Promoción de invierno",
        quantity: 1,
        unitPrice: "75.00",
        reason: "Campaña vigente",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);

    const quote = await app.inject({ method: "GET", url: `/v1/sales/quotes/${quoteId}`, headers });
    expect(quote.json().totalMinor).toBe("67500");
  });

  it("convierte en venta y las líneas suman exactamente el total", async () => {
    const conversion = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteId}/convert`,
      headers,
    });
    expect(conversion.statusCode, JSON.stringify(conversion.json())).toBe(201);
    expect(conversion.json().totalMinor).toBe("67500");
    expect(conversion.json().lines).toBe(2);

    const { withTenantTx } = await import("@aurea/db");
    const suma = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT COALESCE(sum(total_minor), 0) AS total FROM sales.sale_line WHERE sale_id = $1",
        [conversion.json().saleId],
      );
      return rows[0].total;
    });
    expect(String(suma)).toBe("67500");
  });

  it("no se puede convertir dos veces", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteId}/convert`,
      headers,
    });
    expect(response.statusCode).toBe(409);
  });

  it("anular una venta exige motivo", async () => {
    const venta = await app.inject({
      method: "GET",
      url: `/v1/sales/patients/${patientId}/sales`,
      headers,
    });
    const saleId = venta.json().sales[0].id;

    const sinMotivo = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/cancel`,
      headers,
      payload: {},
    });
    expect(sinMotivo.statusCode).toBe(400);

    const conMotivo = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/cancel`,
      headers,
      payload: { reason: "la paciente canceló" },
    });
    expect(conMotivo.statusCode).toBe(200);
    expect(conMotivo.json().status).toBe("cancelled");
  });
});
