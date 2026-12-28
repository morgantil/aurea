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

describe("webhooks salientes (INT-02, HU-077)", () => {
  let servidorSubscriptor: import("node:http").Server;
  let puertoSubscriptor = 0;
  let recibidos: { body: string; firma: string }[] = [];

  beforeAll(async () => {
    const { createServer } = await import("node:http");
    await new Promise<void>((resolve) => {
      servidorSubscriptor = createServer((request, response) => {
        const partes: Buffer[] = [];
        request.on("data", (parte) => partes.push(parte));
        request.on("end", () => {
          recibidos.push({
            body: Buffer.concat(partes).toString("utf8"),
            firma: String(request.headers["x-aurea-signature"] ?? ""),
          });
          response.writeHead(200).end();
        });
      }).listen(0, "127.0.0.1", () => {
        puertoSubscriptor = (servidorSubscriptor.address() as import("node:net").AddressInfo).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => servidorSubscriptor.close(() => resolve()));
  });

  it("crea una suscripción y aparece en el listado, con su secreto", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/integrations/webhooks/subscriptions",
      headers,
      payload: {
        url: `http://127.0.0.1:${puertoSubscriptor}/hook`,
        eventTypes: ["prueba.evento_entregado"],
      },
    });
    expect(creada.statusCode, JSON.stringify(creada.json())).toBe(201);
    expect(creada.json().secret).toBeTruthy();

    const lista = await app.inject({
      method: "GET",
      url: "/v1/integrations/webhooks/subscriptions",
      headers,
    });
    const fila = lista
      .json()
      .subscriptions.find((s: { id: string }) => s.id === creada.json().subscriptionId);
    expect(fila).toBeDefined();
    expect(fila.eventTypes).toEqual(["prueba.evento_entregado"]);
  });

  it("reparte un evento a la suscripción que lo pidió, firmado, y queda entregado", async () => {
    const { enqueueWebhookDeliveries, dispatchDueWebhooks } = await import(
      "@aurea/module-integrations"
    );
    recibidos = [];

    const resultadoReparto = await enqueueWebhookDeliveries(
      { tenantId: tenantId as never },
      { type: "prueba.evento_entregado", id: `evt-${Date.now()}`, payload: { hola: "mundo" } },
    );
    expect(resultadoReparto.enqueued).toBeGreaterThanOrEqual(1);

    const despacho = await dispatchDueWebhooks({ tenantId: tenantId as never });
    expect(despacho.delivered).toBeGreaterThanOrEqual(1);

    expect(recibidos).toHaveLength(1);
    const recibido = recibidos.at(0);
    if (!recibido) throw new Error("no llegó ninguna entrega al subscriptor");
    const esperado = createHmac(
      "sha256",
      (
        await app.inject({
          method: "GET",
          url: "/v1/integrations/webhooks/subscriptions",
          headers,
        })
      ).json().subscriptions[0].secret,
    )
      .update(recibido.body)
      .digest("hex");
    expect(recibido.firma).toBe(esperado);
    expect(JSON.parse(recibido.body).hola).toBe("mundo");
  });

  it("no reparte a una suscripción inactiva, ni a un tipo de evento que no pidió", async () => {
    const { enqueueWebhookDeliveries } = await import("@aurea/module-integrations");
    recibidos = [];

    const sinNadie = await enqueueWebhookDeliveries(
      { tenantId: tenantId as never },
      { type: "prueba.tipo_no_suscripto", id: `evt-${Date.now()}`, payload: {} },
    );
    expect(sinNadie.enqueued).toBe(0);
  });

  it("un webhook que falla se reintenta y, agotados los intentos, queda failed", async () => {
    const { createWebhookSubscription, enqueueWebhookDeliveries, dispatchDueWebhooks } =
      await import("@aurea/module-integrations");

    const sub = await createWebhookSubscription(
      { tenantId: tenantId as never },
      { url: "http://127.0.0.1:1/no-hay-nadie-escuchando", eventTypes: ["prueba.falla_siempre"] },
    );

    await enqueueWebhookDeliveries(
      { tenantId: tenantId as never },
      { type: "prueba.falla_siempre", id: `evt-${Date.now()}`, payload: {} },
    );

    const { withTenantTx } = await import("@aurea/db");
    let ultimoDespacho: { taken: number; delivered: number; failed: number } | undefined;
    for (let intento = 0; intento < 5; intento += 1) {
      ultimoDespacho = await dispatchDueWebhooks({ tenantId: tenantId as never });
      // en vez de esperar el retroceso real, se adelanta el reloj del próximo intento
      await withTenantTx({ tenantId: tenantId as never }, (tx) =>
        tx.query(
          "UPDATE integration.webhook_delivery SET next_attempt_at = now() WHERE subscription_id = $1 AND status = 'pending'",
          [sub.subscriptionId],
        ),
      );
    }
    expect(ultimoDespacho?.failed).toBe(1);

    const entregas = await app.inject({
      method: "GET",
      url: `/v1/integrations/webhooks/subscriptions/${sub.subscriptionId}/deliveries`,
      headers,
    });
    const entrega = entregas.json().deliveries[0];
    expect(entrega.status).toBe("failed");
    expect(entrega.attempts).toBe(5);
    expect(entrega.lastError).toBeTruthy();
  });

  it("desactivar una suscripción la deja fuera de futuros repartos", async () => {
    const { createWebhookSubscription, deactivateWebhookSubscription, enqueueWebhookDeliveries } =
      await import("@aurea/module-integrations");

    const sub = await createWebhookSubscription(
      { tenantId: tenantId as never },
      { url: `http://127.0.0.1:${puertoSubscriptor}/hook`, eventTypes: ["prueba.se_desactiva"] },
    );
    await deactivateWebhookSubscription({ tenantId: tenantId as never }, sub.subscriptionId);

    const resultado = await enqueueWebhookDeliveries(
      { tenantId: tenantId as never },
      { type: "prueba.se_desactiva", id: `evt-${Date.now()}`, payload: {} },
    );
    expect(resultado.enqueued).toBe(0);
  });

  it("pagina las entregas por cursor, sin repetir ni saltar (RT-10, HU-148)", async () => {
    const { createWebhookSubscription } = await import("@aurea/module-integrations");
    const sub = await createWebhookSubscription(
      { tenantId: tenantId as never },
      { url: "https://ejemplo.com/hook-cursor", eventTypes: ["prueba.cursor"] },
    );

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      for (let i = 0; i < 3; i++) {
        await tx.query(
          `INSERT INTO integration.webhook_delivery
             (tenant_id, subscription_id, event_type, event_id, payload, status)
           VALUES ($1, $2, 'prueba.cursor', $3, '{}'::jsonb, 'delivered')`,
          [tenantId, sub.subscriptionId, `evt-cursor-${i}-${Date.now()}`],
        );
      }
    });

    const primera = await app.inject({
      method: "GET",
      url: `/v1/integrations/webhooks/subscriptions/${sub.subscriptionId}/deliveries?limit=2`,
      headers,
    });
    const primeraBody = primera.json();
    expect(primeraBody.deliveries).toHaveLength(2);
    expect(typeof primeraBody.nextCursor).toBe("string");

    const segunda = await app.inject({
      method: "GET",
      url: `/v1/integrations/webhooks/subscriptions/${sub.subscriptionId}/deliveries?limit=2&cursor=${primeraBody.nextCursor}`,
      headers,
    });
    const segundaBody = segunda.json();
    expect(segundaBody.deliveries).toHaveLength(1);
    expect(segundaBody.nextCursor).toBeNull();
    const idsPrimera = primeraBody.deliveries.map((d: { id: string }) => d.id);
    const idsSegunda = segundaBody.deliveries.map((d: { id: string }) => d.id);
    expect(idsPrimera.some((id: string) => idsSegunda.includes(id))).toBe(false);
  });

  it("sin el permiso, no se puede crear ni ver suscripciones", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/integrations/webhooks/subscriptions",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);

    const escritura = await app.inject({
      method: "POST",
      url: "/v1/integrations/webhooks/subscriptions",
      headers: sinPermiso.headers,
      payload: { url: "https://ejemplo.com/hook", eventTypes: ["prueba.algo"] },
    });
    expect(escritura.statusCode).toBe(403);
  });
});

describe("importación de clientes (INT-04, HU-078)", () => {
  async function contarClientes(): Promise<number> {
    const { withTenantTx } = await import("@aurea/db");
    return withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT count(*)::int AS n FROM crm.patient");
      return rows[0].n as number;
    });
  }

  it("previsualiza sin escribir nada, marcando con su error la fila inválida", async () => {
    const antes = await contarClientes();
    const csv = [
      "fullName,document,email",
      "Importada Uno,imp-1,importada1@ejemplo.com",
      "SoloUnNombre,imp-2,",
      "Importada Tres,imp-3,",
    ].join("\n");

    const preview = await app.inject({
      method: "POST",
      url: "/v1/integrations/imports/patients/preview",
      headers,
      payload: { csv },
    });
    expect(preview.statusCode, JSON.stringify(preview.json())).toBe(200);
    expect(preview.json()).toMatchObject({ totalRows: 3, validRows: 2, invalidRows: 1 });
    expect(await contarClientes()).toBe(antes);
  });

  it("una fila inválida rechaza la importación entera: cero clientes creados", async () => {
    const antes = await contarClientes();
    const csv = ["fullName,document", "Importada Cuatro,imp-4", "SoloUnNombre,imp-5"].join("\n");

    const aplicar = await app.inject({
      method: "POST",
      url: "/v1/integrations/imports/patients/apply",
      headers,
      payload: { csv },
    });
    expect(aplicar.statusCode).toBe(400);
    expect(await contarClientes()).toBe(antes);
  });

  it("con todas las filas válidas, crea todos los clientes en una sola llamada", async () => {
    const antes = await contarClientes();
    const csv = [
      "fullName,document,birthDate",
      "Importada Seis,imp-6,1990-01-01",
      "Importada Siete,imp-7,",
    ].join("\n");

    const aplicar = await app.inject({
      method: "POST",
      url: "/v1/integrations/imports/patients/apply",
      headers,
      payload: { csv },
    });
    expect(aplicar.statusCode, JSON.stringify(aplicar.json())).toBe(200);
    expect(aplicar.json().imported).toBe(2);
    expect(aplicar.json().patientIds).toHaveLength(2);
    expect(await contarClientes()).toBe(antes + 2);
  });

  it("rechaza un archivo vacío", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/integrations/imports/patients/preview",
      headers,
      payload: { csv: "" },
    });
    expect(respuesta.statusCode).toBe(400);
  });

  it("sin el permiso, no se puede previsualizar ni aplicar", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const preview = await app.inject({
      method: "POST",
      url: "/v1/integrations/imports/patients/preview",
      headers: sinPermiso.headers,
      payload: { csv: "fullName\nAna García" },
    });
    expect(preview.statusCode).toBe(403);

    const aplicar = await app.inject({
      method: "POST",
      url: "/v1/integrations/imports/patients/apply",
      headers: sinPermiso.headers,
      payload: { csv: "fullName\nAna García" },
    });
    expect(aplicar.statusCode).toBe(403);
  });
});
