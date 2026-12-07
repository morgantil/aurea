/**
 * Pruebas de aceptación de ventas: descuento con motivo y conversión con prorrateo exacto.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import {
  crearSesionDePrueba,
  crearUsuarioSinPermisos,
  type SesionDePrueba,
} from "./test-helpers.ts";

const app = buildServer();
const tenantId = `5a1e5000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let sesionAdmin: SesionDePrueba;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";

let patientId = "";
let quoteId = "";

beforeAll(async () => {
  await app.ready();
  sesionAdmin = await crearSesionDePrueba(app, tenantId);
  headers = sesionAdmin.headers;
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

  it("un descuento sobre el tope deja el presupuesto pendiente de autorización (CA-03)", async () => {
    // rol propio con permiso de crear presupuesto pero SIN la excepción al tope: admin ya tiene
    // todo el catálogo, igual que en scheduling.test.ts para sobrecupo.
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: "sin_override",
        name: "Sin excepción de descuento",
        permissions: [{ permission: "sales.quote.create", scope: "cartera" }],
      },
    });
    const roleId = rol.json().roleId as string;
    const email = `sin-override-${Date.now()}@test.aurea`;
    const password = "Pr#ueba-sin-override-12345";
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers,
      payload: { email, fullName: "Sin Override", password },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: alta.json().userId, roleId },
    });
    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantId },
      payload: { email, password },
    });
    const headersSinOverride = {
      "x-tenant-id": tenantId,
      "x-user-id": alta.json().userId,
      authorization: `Bearer ${login.json().token}`,
    };

    // su rol tiene alcance "cartera" (HU-093): sin esto, crear el presupuesto daría 404.
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/owner`,
      headers,
      payload: { ownerUserId: alta.json().userId },
    });

    const presupuesto = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers: headersSinOverride,
      payload: { branchId: BRANCH, patientId },
    });
    const otroQuoteId = presupuesto.json().quoteId as string;

    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers: headersSinOverride,
      payload: { description: "Botox", quantity: 1, unitPrice: "1000.00" },
    });

    // 20 % > el tope del 10 % por defecto
    const descuento = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers: headersSinOverride,
      payload: {
        kind: "discount",
        description: "Descuento grande",
        quantity: 1,
        unitPrice: "200.00",
        reason: "pide mucho descuento",
      },
    });
    expect(descuento.statusCode, JSON.stringify(descuento.json())).toBe(201);
    expect(descuento.json().status).toBe("pending_authorization");

    const quote = await app.inject({
      method: "GET",
      url: `/v1/sales/quotes/${otroQuoteId}`,
      headers,
    });
    expect(quote.json().status).toBe("pending_authorization");

    const conversionBloqueada = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/convert`,
      headers,
    });
    expect(conversionBloqueada.statusCode).toBe(412);

    const autorizarSinPermiso = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/authorize`,
      headers: headersSinOverride,
    });
    expect(autorizarSinPermiso.statusCode).toBe(403);

    const autorizar = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/authorize`,
      headers,
    });
    expect(autorizar.statusCode, JSON.stringify(autorizar.json())).toBe(200);
    expect(autorizar.json().status).toBe("draft");

    const conversionOk = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/convert`,
      headers,
    });
    expect(conversionOk.statusCode, JSON.stringify(conversionOk.json())).toBe(201);
  });

  it("con el permiso de excepción, el descuento sobre el tope se aplica directo", async () => {
    const presupuesto = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId },
    });
    const otroQuoteId = presupuesto.json().quoteId as string;
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers,
      payload: { description: "Botox", quantity: 1, unitPrice: "1000.00" },
    });
    const descuento = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers, // admin: tiene sales.discount.override
      payload: {
        kind: "discount",
        description: "Descuento grande",
        quantity: 1,
        unitPrice: "200.00",
        reason: "lo autoriza quien lo aplica",
      },
    });
    expect(descuento.json().status).toBe("draft");
  });

  it("configura el tope del negocio; sin el permiso se rechaza", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermisoSesion = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const sinPermiso = await app.inject({
      method: "PUT",
      url: "/v1/sales/discount-policy",
      headers: sinPermisoSesion.headers,
      payload: { capPercent: 20 },
    });
    expect(sinPermiso.statusCode).toBe(403);

    const ok = await app.inject({
      method: "PUT",
      url: "/v1/sales/discount-policy",
      headers,
      payload: { capPercent: 20 },
    });
    expect(ok.statusCode, JSON.stringify(ok.json())).toBe(200);
    expect(ok.json().capPercent).toBe(20);

    const leido = await app.inject({
      method: "GET",
      url: "/v1/sales/discount-policy",
      headers,
    });
    expect(leido.json().capPercent).toBe(20);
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

describe("alcance de cartera en ventas (HU-093)", () => {
  it("con alcance de cartera, no puede crear ni convertir presupuestos de un cliente ajeno", async () => {
    const rep = await crearUsuarioSinPermisos(app, tenantId, sesionAdmin);
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `vendedor-${Date.now()}`,
        name: "Vendedor con cartera",
        permissions: [
          { permission: "sales.quote.create", scope: "cartera" },
          { permission: "sales.quote.convert", scope: "cartera" },
          { permission: "sales.sale.cancel", scope: "cartera" },
        ],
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
      payload: { fullName: "Cliente Ajeno Ventas" },
    });
    const ajenoId = ajeno.json().patientId;

    const intentoCrear = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers: rep.headers,
      payload: { branchId: BRANCH, patientId: ajenoId },
    });
    expect(intentoCrear.statusCode).toBe(404);

    // asignado como propio, sí puede
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers: rep.headers,
      payload: { branchId: BRANCH, patientId: ajenoId },
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(201);
  });
});
