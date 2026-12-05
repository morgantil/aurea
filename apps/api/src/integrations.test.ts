/**
 * Pruebas de aceptación de integraciones: conexión, operaciones simuladas y webhooks.
 */
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `14719000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let BRANCH = "";

let patientId = "";
let saleId = "";
let appointmentId = "";
const PROFESSIONAL = "14719000-3333-4333-8333-147190001471";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  // sucursal real: el calendario y la agenda la necesitan para armar el evento
  const entidad = await app.inject({
    method: "POST",
    url: "/v1/org/legal-entities",
    headers,
    payload: {
      legalName: "Integraciones SRL",
      taxId: `30-${Date.now().toString().slice(-8)}-9`,
      taxCondition: "responsable_inscripto",
    },
  });
  const sucursal = await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Integraciones",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
  BRANCH = sucursal.json().id;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Integración Prueba", document: `T${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "integ-serv", name: "Tratamiento", durationMinutes: 60, price: "500.00" },
  });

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
    payload: { description: "Tratamiento", quantity: 1, unitPrice: "500.00" },
  });
  const conversion = await app.inject({
    method: "POST",
    url: `/v1/sales/quotes/${quote.json().quoteId}/convert`,
    headers,
  });
  saleId = conversion.json().saleId;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1,$2,$3,'Dr. Integración') ON CONFLICT DO NOTHING`,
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
      serviceId: servicio.json().serviceId,
      professionalId: PROFESSIONAL,
      startsAt: `${new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)}T17:00:00.000Z`,
      durationMinutes: 60,
    },
  });
  appointmentId = turno.json().appointmentId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("integraciones", () => {
  it("rechaza un proveedor desconocido", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/integrations",
      headers,
      payload: { provider: "inventado", config: {}, credentialsRef: "x" },
    });
    expect(response.statusCode).toBe(404);
  });

  it("rechaza guardar un secreto en la configuración", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/integrations",
      headers,
      payload: {
        provider: "stripe",
        config: { accountId: "acct_1", apiKey: "sk_live_abc" },
        credentialsRef: "vault://stripe",
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toContain("secretos");
  });

  it("conecta un calendario con su referencia de secreto", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/integrations",
      headers,
      payload: {
        provider: "google_calendar",
        config: { calendarId: "clinica@group.calendar.google.com" },
        credentialsRef: "vault://google-calendar",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);

    const lista = await app.inject({ method: "GET", url: "/v1/integrations", headers });
    expect(lista.json().connections.length).toBe(1);
    expect(lista.json().connections[0].status).toBe("connected");
  });

  it("publica un turno en el calendario y lo registra", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/integrations/calendar/appointments/${appointmentId}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().externalId).toContain("fake-cal");

    const historial = await app.inject({ method: "GET", url: "/v1/integrations/history", headers });
    const operaciones = (historial.json().entries as { operation: string }[]).map(
      (e) => e.operation,
    );
    expect(operaciones).toContain("appointment.upsert");
  });

  it("cobra una venta con el adaptador simulado", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/integrations/payments/sales/${saleId}/charge`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().status).toBe("approved");
    expect(response.json().providerId).toContain("fake-pay");
  });

  it("emite la factura fiscal con número y CAE", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/integrations/fiscal/sales/${saleId}/invoice`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().number).toBeTruthy();
    expect(response.json().cae).toContain("CAE-");
  });

  it("envía un mensaje por WhatsApp simulado", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/integrations/whatsapp/send",
      headers,
      payload: { to: "1140001001", template: "recordatorio", variables: { nombre: "Ana" } },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().providerId).toContain("fake-msg");
  });

  it("un webhook con firma inválida se rechaza", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/integrations/webhooks/mercadopago",
      headers: { ...headers, "x-signature": "firma-falsa" },
      payload: { eventId: "evt-1", payload: { status: "approved" } },
    });
    expect(response.statusCode).toBe(401);
  });

  it("un webhook bien firmado se procesa y es idempotente", async () => {
    const payload = { status: "approved", paymentId: "999" };
    const firma = createHmac("sha256", process.env.WEBHOOK_SECRET ?? "secreto-de-desarrollo")
      .update(JSON.stringify(payload))
      .digest("hex");

    for (let intento = 0; intento < 2; intento += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/integrations/webhooks/mercadopago",
        headers: { ...headers, "x-signature": firma },
        payload: { eventId: "evt-ok-1", payload },
      });
      expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
      expect(response.json().processed).toBe(true);
    }

    const { withTenantTx } = await import("@aurea/db");
    const cantidad = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT count(*)::int AS n FROM integration.webhook_event WHERE event_id = 'evt-ok-1'",
      );
      return rows[0].n as number;
    });
    expect(cantidad).toBe(1);
  });

  it("sin el permiso de lectura, no se puede ver las conexiones ni el historial", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lista = await app.inject({
      method: "GET",
      url: "/v1/integrations",
      headers: sinPermiso.headers,
    });
    expect(lista.statusCode).toBe(403);

    const historial = await app.inject({
      method: "GET",
      url: "/v1/integrations/history",
      headers: sinPermiso.headers,
    });
    expect(historial.statusCode).toBe(403);
  });

  it("desconectar no borra el registro", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: "/v1/integrations/google_calendar",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().status).toBe("disconnected");

    const lista = await app.inject({ method: "GET", url: "/v1/integrations", headers });
    expect(lista.json().connections[0].status).toBe("disconnected");
  });
});
