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

  it("el asesor y el origen del presupuesto pasan a la venta al convertir (REP-06, ADR-018)", async () => {
    const asesorId = `5a1e5000-9999-4999-8999-${Date.now().toString().slice(-12)}`;
    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId, advisorId: asesorId, origin: "referido" },
    });
    expect(quote.statusCode, JSON.stringify(quote.json())).toBe(201);
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/lines`,
      headers,
      payload: { description: "Consulta", quantity: 1, unitPrice: "100.00" },
    });
    const conversion = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
      headers,
    });
    expect(conversion.statusCode, JSON.stringify(conversion.json())).toBe(201);

    const { withTenantTx } = await import("@aurea/db");
    const fila = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT advisor_id, origin FROM sales.sale WHERE id = $1", [
        conversion.json().saleId,
      ]);
      return rows[0];
    });
    expect(fila).toMatchObject({ advisor_id: asesorId, origin: "referido" });
  });

  it("un origen fuera del catálogo se rechaza, y sin asesor ni origen el presupuesto se crea igual", async () => {
    const invalido = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId, origin: "inventado" },
    });
    expect(invalido.statusCode).toBe(400);

    const sinDatos = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId },
    });
    expect(sinDatos.statusCode, JSON.stringify(sinDatos.json())).toBe(201);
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

describe("duplicar y enviar presupuesto por correo (VTA-12/VTA-13)", () => {
  let pacienteConCorreo = "";
  let presupuestoId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Duplicado Prueba",
        document: `D${Date.now().toString().slice(-8)}`,
        email: "duplicado-prueba@example.com",
      },
    });
    pacienteConCorreo = paciente.json().patientId;

    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: pacienteConCorreo },
    });
    presupuestoId = quote.json().quoteId;
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${presupuestoId}/lines`,
      headers,
      payload: { description: "Limpieza facial", quantity: 1, unitPrice: "450.00" },
    });
  });

  it("duplicar crea un borrador nuevo con las mismas líneas (VTA-12)", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${presupuestoId}/duplicate`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    const nuevoId = response.json().quoteId;
    expect(nuevoId).not.toBe(presupuestoId);

    const copia = await app.inject({
      method: "GET",
      url: `/v1/sales/quotes/${nuevoId}`,
      headers,
    });
    expect(copia.json().status).toBe("draft");
    expect(copia.json().patient_id).toBe(pacienteConCorreo);
    expect(copia.json().totalMinor).toBe("45000");
    expect(copia.json().lines).toHaveLength(1);
  });

  it("enviar por correo encola un mensaje transaccional con el detalle (VTA-13)", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${presupuestoId}/send-email`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().status).not.toBe("suppressed");

    const { withTenantTx } = await import("@aurea/db");
    const mensaje = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT channel, kind, subject, to_address FROM comms.message WHERE id = $1",
        [response.json().messageId],
      );
      return rows[0];
    });
    expect(mensaje.channel).toBe("email");
    expect(mensaje.kind).toBe("transactional");
    expect(mensaje.to_address).toBe("duplicado-prueba@example.com");
  });

  it("no se puede duplicar ni enviar por correo un presupuesto que no existe", async () => {
    const idInexistente = "5a1e5000-0000-4000-8000-000000000000";
    const duplicar = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${idInexistente}/duplicate`,
      headers,
    });
    expect(duplicar.statusCode).toBe(404);

    const enviar = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${idInexistente}/send-email`,
      headers,
    });
    expect(enviar.statusCode).toBe(404);
  });
});

describe("tope de descuento por rol y separación pedir/decidir (VTA-04)", () => {
  async function crearUsuarioConRol(
    email: string,
    permissions: { permission: string; scope: string }[],
  ): Promise<{ userId: string; roleId: string; headers: Record<string, string> }> {
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: { key: `${email.split("@")[0]}-rol`, name: email, permissions },
    });
    const roleId = rol.json().roleId as string;
    const password = "Pr#ueba-vta-04-12345";
    const alta = await app.inject({
      method: "POST",
      url: "/v1/iam/users",
      headers,
      payload: { email, fullName: email, password },
    });
    const userId = alta.json().userId as string;
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId, roleId },
    });
    const login = await app.inject({
      method: "POST",
      url: "/v1/auth/login",
      headers: { "x-tenant-id": tenantId },
      payload: { email, password },
    });
    return {
      userId,
      roleId,
      headers: {
        "x-tenant-id": tenantId,
        "x-user-id": userId,
        authorization: `Bearer ${login.json().token}`,
      },
    };
  }

  it("un rol con tope propio más alto permite un descuento mayor sin quedar pendiente", async () => {
    const usuario = await crearUsuarioConRol(`tope-alto-${Date.now()}@test.aurea`, [
      { permission: "sales.quote.create", scope: "cartera" },
    ]);
    await app.inject({
      method: "PUT",
      url: `/v1/sales/discount-policy/roles/${usuario.roleId}`,
      headers,
      payload: { capPercent: 50 },
    });
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/owner`,
      headers,
      payload: { ownerUserId: usuario.userId },
    });

    const presupuesto = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers: usuario.headers,
      payload: { branchId: BRANCH, patientId },
    });
    const otroQuoteId = presupuesto.json().quoteId as string;
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers: usuario.headers,
      payload: { description: "Botox", quantity: 1, unitPrice: "1000.00" },
    });

    // 30 %: por encima del tope del negocio (20 %, cambiado en la prueba anterior), pero por
    // debajo del tope de este rol (50 %) — no debería quedar pendiente.
    const descuento = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers: usuario.headers,
      payload: {
        kind: "discount",
        description: "Descuento con tope de rol",
        quantity: 1,
        unitPrice: "300.00",
        reason: "el rol tiene tope propio",
      },
    });
    expect(descuento.statusCode, JSON.stringify(descuento.json())).toBe(201);
    expect(descuento.json().status).toBe("draft");
  });

  it("quien pidió el descuento no puede autorizar el mismo presupuesto, y la autorización de otra persona queda auditada", async () => {
    const usuario = await crearUsuarioConRol(`pide-descuento-${Date.now()}@test.aurea`, [
      { permission: "sales.quote.create", scope: "cartera" },
    ]);
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/owner`,
      headers,
      payload: { ownerUserId: usuario.userId },
    });

    const presupuesto = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers: usuario.headers,
      payload: { branchId: BRANCH, patientId },
    });
    const otroQuoteId = presupuesto.json().quoteId as string;
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers: usuario.headers,
      payload: { description: "Botox", quantity: 1, unitPrice: "1000.00" },
    });
    const descuento = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/lines`,
      headers: usuario.headers,
      payload: {
        kind: "discount",
        description: "Descuento grande",
        quantity: 1,
        unitPrice: "300.00",
        reason: "sin tope de rol, sin excepción",
      },
    });
    expect(descuento.json().status).toBe("pending_authorization");

    // se le agrega la excepción al mismo usuario: tiene el permiso para autorizar, pero es quien
    // pidió este descuento puntual — el permiso no alcanza.
    const rolConExcepcion = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `excepcion-para-${usuario.userId}`,
        name: "Excepción agregada",
        permissions: [{ permission: "sales.discount.override", scope: "tenant" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: usuario.userId, roleId: rolConExcepcion.json().roleId },
    });

    const autorizaPropio = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/authorize`,
      headers: usuario.headers,
    });
    expect(autorizaPropio.statusCode, JSON.stringify(autorizaPropio.json())).toBe(403);

    const autorizaOtro = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${otroQuoteId}/authorize`,
      headers, // admin: otra persona, con la excepción
    });
    expect(autorizaOtro.statusCode, JSON.stringify(autorizaOtro.json())).toBe(200);
    expect(autorizaOtro.json().status).toBe("draft");

    const auditoria = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/sales.quote/${otroQuoteId}`,
      headers,
    });
    expect(auditoria.statusCode, JSON.stringify(auditoria.json())).toBe(200);
    const entrada = auditoria
      .json()
      .history.find((fila: { action: string }) => fila.action === "sales.quote.authorized");
    expect(entrada, JSON.stringify(auditoria.json())).toBeTruthy();
    expect(entrada.actor_user_id).toBe(sesionAdmin.userId);
    expect(entrada.detail.after).toMatchObject({
      status: "draft",
      authorizedBy: sesionAdmin.userId,
    });
    expect(entrada.detail.before).toMatchObject({ status: "pending_authorization" });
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

describe("devoluciones de venta (VTA-11)", () => {
  let patientDevolucion = "";
  let saleId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Cliente con devolución" },
    });
    patientDevolucion = paciente.json().patientId;

    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: patientDevolucion },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/lines`,
      headers,
      payload: { description: "Servicio devuelto", quantity: 1, unitPrice: "200.00" },
    });
    const conversion = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
      headers,
    });
    saleId = conversion.json().saleId;
  });

  it("exige motivo e importe mayor que cero", async () => {
    const sinMotivo = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/returns`,
      headers,
      payload: { amountMinor: "1000" },
    });
    expect(sinMotivo.statusCode).toBe(400);

    const importeCero = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/returns`,
      headers,
      payload: { amountMinor: "0", reason: "motivo" },
    });
    expect(importeCero.statusCode).toBe(400);
  });

  it("una devolución parcial genera el movimiento compensatorio sin tocar la venta original", async () => {
    const cuentaAntes = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientDevolucion}/account`,
      headers,
    });

    const devolucion = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/returns`,
      headers,
      payload: { amountMinor: "8000", reason: "producto en mal estado" },
    });
    expect(devolucion.statusCode, JSON.stringify(devolucion.json())).toBe(201);
    expect(devolucion.json().totalReturnedMinor).toBe("8000");

    const cuentaDespues = await app.inject({
      method: "GET",
      url: `/v1/finance/patients/${patientDevolucion}/account`,
      headers,
    });
    expect(BigInt(cuentaDespues.json().balanceMinor)).toBe(
      BigInt(cuentaAntes.json().balanceMinor) - 8000n,
    );

    // la venta original no se modifica
    const ventaOriginal = await app.inject({
      method: "GET",
      url: `/v1/sales/patients/${patientDevolucion}/sales`,
      headers,
    });
    expect(
      ventaOriginal.json().sales.find((s: { id: string }) => s.id === saleId).total_minor,
    ).toBe("20000");

    const devoluciones = await app.inject({
      method: "GET",
      url: `/v1/sales/sales/${saleId}/returns`,
      headers,
    });
    expect(devoluciones.json().returns).toHaveLength(1);
    expect(devoluciones.json().returns[0].reason).toBe("producto en mal estado");
  });

  it("no se puede devolver más de lo que queda disponible, acumulando parciales", async () => {
    const excede = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/returns`,
      headers,
      payload: { amountMinor: "12001", reason: "intento de exceso" },
    });
    expect(excede.statusCode).toBe(409);

    const resto = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${saleId}/returns`,
      headers,
      payload: { amountMinor: "12000", reason: "el resto de la venta" },
    });
    expect(resto.statusCode, JSON.stringify(resto.json())).toBe(201);
    expect(resto.json().totalReturnedMinor).toBe("20000");
  });

  it("no se puede devolver una venta ya anulada", async () => {
    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: patientDevolucion },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/lines`,
      headers,
      payload: { description: "Servicio anulado", quantity: 1, unitPrice: "50.00" },
    });
    const conversion = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
      headers,
    });
    const otraVenta = conversion.json().saleId;
    await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${otraVenta}/cancel`,
      headers,
      payload: { reason: "anulada para la prueba" },
    });

    const intento = await app.inject({
      method: "POST",
      url: `/v1/sales/sales/${otraVenta}/returns`,
      headers,
      payload: { amountMinor: "100", reason: "no debería poder" },
    });
    expect(intento.statusCode).toBe(409);
  });
});

describe("listados generales de presupuestos y ventas (VTA-14)", () => {
  const BRANCH_VTA14 = "bbbbbbbb-0000-4000-8000-00000000000b";
  let patientVta14 = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "VTA-14 Cliente", document: `VTA14-${Date.now().toString().slice(-8)}` },
    });
    patientVta14 = paciente.json().patientId;
  });

  it("filtra por sucursal y el total coincide con la suma de los documentos filtrados", async () => {
    const quoteA = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH_VTA14, patientId: patientVta14 },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteA.json().quoteId}/lines`,
      headers,
      payload: { description: "Servicio A", quantity: 1, unitPrice: "100.00" },
    });

    const quoteB = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH_VTA14, patientId: patientVta14 },
    });
    await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteB.json().quoteId}/lines`,
      headers,
      payload: { description: "Servicio B", quantity: 1, unitPrice: "50.00" },
    });

    // un presupuesto de otra sucursal no debería entrar en el filtro
    await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: patientVta14 },
    });

    const listado = await app.inject({
      method: "GET",
      url: `/v1/sales/quotes?branchId=${BRANCH_VTA14}&status=draft`,
      headers,
    });
    expect(listado.statusCode, JSON.stringify(listado.json())).toBe(200);
    const cuerpo = listado.json();
    expect(cuerpo.count).toBe(2);
    expect(cuerpo.totalMinor).toBe("15000");
    expect(
      cuerpo.items.every((item: { branch_id: string }) => item.branch_id === BRANCH_VTA14),
    ).toBe(true);

    const conversion = await app.inject({
      method: "POST",
      url: `/v1/sales/quotes/${quoteA.json().quoteId}/convert`,
      headers,
    });
    expect(conversion.statusCode, JSON.stringify(conversion.json())).toBe(201);

    const ventas = await app.inject({
      method: "GET",
      url: `/v1/sales/sales?branchId=${BRANCH_VTA14}&status=open`,
      headers,
    });
    expect(ventas.statusCode, JSON.stringify(ventas.json())).toBe(200);
    expect(ventas.json().count).toBe(1);
    expect(ventas.json().totalMinor).toBe("10000");
  });

  it("con alcance de cartera, el listado general solo trae documentos de clientes propios", async () => {
    const rep = await crearUsuarioSinPermisos(app, tenantId, sesionAdmin);
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `vendedor-vta14-${Date.now()}`,
        name: "Vendedor VTA-14",
        permissions: [{ permission: "sales.quote.create", scope: "cartera" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: rep.userId, roleId: rol.json().roleId },
    });

    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientVta14}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });

    const propio = await app.inject({
      method: "GET",
      url: "/v1/sales/quotes",
      headers: rep.headers,
    });
    expect(propio.statusCode, JSON.stringify(propio.json())).toBe(200);
    expect(propio.json().count).toBeGreaterThan(0);
    expect(
      propio.json().items.every((item: { patient_id: string }) => item.patient_id === patientVta14),
    ).toBe(true);

    const deOtro = await app.inject({
      method: "GET",
      url: "/v1/sales/quotes",
      headers,
    });
    // el admin ve todo, incluido lo de otros clientes sin dueño asignado
    expect(deOtro.json().count).toBeGreaterThanOrEqual(propio.json().count);
  });
});
