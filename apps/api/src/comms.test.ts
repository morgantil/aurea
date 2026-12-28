/**
 * Pruebas de aceptación de comunicación: supresión sin consentimiento, despacho y bitácora.
 */
import { createHmac } from "node:crypto";
import {
  cancelAppointmentReminders,
  MemoryAdapter,
  type MessagePort,
  setMessagePort,
} from "@aurea/module-comms";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `c0a55000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

let patientId = "";
let mensajeSuprimido = "";

// HU-056: deterministico sin importar si .env ya trae credenciales reales de Twilio puestas.
const TWILIO_AUTH_TOKEN_PRUEBA = "token-de-prueba-twilio";
const ORIGINAL_TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const ORIGINAL_API_PUBLIC_URL = process.env.API_PUBLIC_URL;
const WEBHOOK_URL = "http://api.localhost:4000/v1/comms/webhooks/twilio/status";
const INBOUND_WEBHOOK_URL = "http://api.localhost:4000/v1/comms/webhooks/twilio/inbound";

function firmarWebhookTwilio(params: Record<string, string>, url: string = WEBHOOK_URL): string {
  const base = Object.keys(params)
    .sort()
    .reduce((acumulado, clave) => `${acumulado}${clave}${params[clave]}`, url);
  return createHmac("sha1", TWILIO_AUTH_TOKEN_PRUEBA).update(base, "utf8").digest("base64");
}

beforeEach(() => {
  // determinístico sin importar si el entorno tiene credenciales de Twilio puestas (HU-054)
  setMessagePort(new MemoryAdapter());
});

beforeAll(async () => {
  process.env.TWILIO_AUTH_TOKEN = TWILIO_AUTH_TOKEN_PRUEBA;
  process.env.API_PUBLIC_URL = "http://api.localhost:4000";
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: "Comunicación Prueba",
      document: `M${Date.now().toString().slice(-8)}`,
      email: "comunicacion@ejemplo.test",
      phone: "1140009999",
    },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  process.env.TWILIO_AUTH_TOKEN = ORIGINAL_TWILIO_AUTH_TOKEN;
  process.env.API_PUBLIC_URL = ORIGINAL_API_PUBLIC_URL;
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("comunicación", () => {
  it("crea las plantillas de recordatorio y promoción", async () => {
    const recordatorio = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: "recordatorio-turno",
        channel: "email",
        kind: "transactional",
        subject: "Turno de {{nombre}}",
        body: "Hola {{nombre}}, te esperamos el {{fecha}} para {{tratamiento}}.",
      },
    });
    expect(recordatorio.statusCode, JSON.stringify(recordatorio.json())).toBe(201);

    const promo = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: "promo-invierno",
        channel: "email",
        kind: "marketing",
        subject: "Promo",
        body: "Hola {{nombre}}, 20% en tratamientos.",
      },
    });
    expect(promo.statusCode).toBe(201);
  });

  it("rechaza una plantilla con datos faltantes", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        vars: { nombre: "Ana" },
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toMatch(/faltan datos/);
  });

  it("el marketing sin consentimiento queda suprimido y con motivo", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId,
        channel: "email",
        templateCode: "promo-invierno",
        vars: { nombre: "Comunicación" },
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().status).toBe("suppressed");
    expect(response.json().reason).toMatch(/sin consentimiento/);
    mensajeSuprimido = response.json().messageId;
  });

  it("con consentimiento, el marketing se encola", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/consents`,
      headers,
      payload: { kind: "marketing", granted: true, source: "mostrador" },
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId,
        channel: "email",
        templateCode: "promo-invierno",
        vars: { nombre: "Comunicación" },
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().status).toBe("queued");
  });

  it("el recordatorio de turno se encola con los datos del turno", async () => {
    const manana = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const response = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        scheduledAt: manana,
        vars: { nombre: "Comunicación", fecha: "12/06 10:00", tratamiento: "Limpieza" },
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    expect(response.json().status).toBe("queued");
  });

  it("el despacho envía lo que está en cola y deja la bitácora", async () => {
    // un mensaje vencido y transaccional: el marketing puede estar postergado por horario de silencio
    const vencido = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        vars: { nombre: "Comunicación", fecha: "ayer", tratamiento: "Limpieza" },
      },
    });
    expect(vencido.statusCode, JSON.stringify(vencido.json())).toBe(201);

    const despacho = await app.inject({
      method: "POST",
      url: "/v1/comms/dispatch",
      headers,
      payload: { limit: 10 },
    });
    expect(despacho.statusCode, JSON.stringify(despacho.json())).toBe(200);
    expect(despacho.json().sent).toBeGreaterThan(0);

    const historial = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${patientId}/messages`,
      headers,
    });
    const estados = historial.json().messages.map((m: { status: string }) => m.status);
    expect(estados).toContain("sent");
    expect(estados).toContain("suppressed");

    const rastro = await app.inject({
      method: "GET",
      url: `/v1/comms/messages/${mensajeSuprimido}/trail`,
      headers,
    });
    expect(rastro.json().events[0].event).toBe("suppressed");
  });

  // HU-055: si el turno se cancela, su recordatorio en cola se cancela con él. Esta prueba
  // ejercita la función que usa el trabajador (no hay ruta HTTP: nadie más la llama).
  it("cancelar los recordatorios de un turno deja su mensaje en cola como 'cancelled'", async () => {
    const entidad = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers,
      payload: {
        legalName: "Recordatorios SRL",
        taxId: `30-${Date.now().toString().slice(-8)}-1`,
        taxCondition: "responsable_inscripto",
      },
    });
    const sucursal = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers,
      payload: {
        name: "Sede Recordatorios",
        legalEntityId: entidad.json().id,
        timeZone: "America/Argentina/Buenos_Aires",
      },
    });
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: "comms-serv", name: "Consulta comms", durationMinutes: 30, price: "100.00" },
    });

    const professionalId = crypto.randomUUID();
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1,$2,$3,'Dra. Recordatorios') ON CONFLICT DO NOTHING`,
        [tenantId, professionalId, sucursal.json().id],
      );
    });

    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: sucursal.json().id,
        patientId,
        serviceId: servicio.json().serviceId,
        professionalId,
        startsAt: `${new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)}T15:00:00.000Z`,
        durationMinutes: 30,
      },
    });
    const turnoAppointmentId = turno.json().appointmentId;

    await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: "recordatorio-cancelable",
        channel: "email",
        kind: "transactional",
        subject: "Turno",
        body: "Hola {{nombre}}, te esperamos el {{fecha}} para {{tratamiento}}.",
      },
    });

    const recordatorio = await app.inject({
      method: "POST",
      url: `/v1/comms/appointments/${turnoAppointmentId}/reminder`,
      headers,
      payload: { templateCode: "recordatorio-cancelable" },
    });
    expect(recordatorio.statusCode, JSON.stringify(recordatorio.json())).toBe(201);
    expect(recordatorio.json().status).toBe("queued");

    const resultado = await cancelAppointmentReminders(
      { tenantId: tenantId as never },
      turnoAppointmentId,
    );
    expect(resultado.cancelled).toBe(1);

    const historial = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${patientId}/messages`,
      headers,
    });
    const mensaje = historial
      .json()
      .messages.find(
        (m: { template_code: string }) => m.template_code === "recordatorio-cancelable",
      );
    expect(mensaje.status).toBe("cancelled");

    // ya cancelado: una segunda cancelación no encuentra nada más para tocar
    const segunda = await cancelAppointmentReminders(
      { tenantId: tenantId as never },
      turnoAppointmentId,
    );
    expect(segunda.cancelled).toBe(0);
  });

  // HU-056: el webhook de entrega de Twilio hace que un mensaje "sent" pueda llegar a
  // "delivered" o "bounced" (antes se quedaba en "sent" para siempre, por nuestro lado).
  it("el webhook de Twilio marca 'delivered' cuando el proveedor confirma la entrega", async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Entrega Confirmada",
        document: `E${Date.now().toString().slice(-8)}`,
        email: "entrega@ejemplo.test",
      },
    });
    const otroPatientId = paciente.json().patientId;

    await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId: otroPatientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        vars: { nombre: "Entrega", fecha: "ayer", tratamiento: "Limpieza" },
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/comms/dispatch",
      headers,
      payload: { limit: 10 },
    });

    const { withTenantTx } = await import("@aurea/db");
    const fila = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT id, provider_id, status FROM comms.message WHERE patient_id = $1",
        [otroPatientId],
      );
      return rows[0];
    });
    expect(fila.status).toBe("sent");

    const payload = { MessageSid: fila.provider_id as string, MessageStatus: "delivered" };
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/status",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": firmarWebhookTwilio(payload),
      },
      payload: new URLSearchParams(payload).toString(),
    });
    expect(respuesta.statusCode).toBe(204);

    const final = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT status FROM comms.message WHERE id = $1", [fila.id]);
      return rows[0];
    });
    expect(final.status).toBe("delivered");
  });

  it("un rebote duro marca 'bounced' y suprime la dirección para los próximos envíos", async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Rebote Duro",
        document: `R${Date.now().toString().slice(-8)}`,
        email: "rebote@ejemplo.test",
      },
    });
    const patientIdRebote = paciente.json().patientId;

    await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId: patientIdRebote,
        channel: "email",
        templateCode: "recordatorio-turno",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        vars: { nombre: "Rebote", fecha: "ayer", tratamiento: "Limpieza" },
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/comms/dispatch",
      headers,
      payload: { limit: 10 },
    });

    const { withTenantTx } = await import("@aurea/db");
    const fila = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT id, provider_id FROM comms.message WHERE patient_id = $1",
        [patientIdRebote],
      );
      return rows[0];
    });

    const payload = { MessageSid: fila.provider_id as string, MessageStatus: "undelivered" };
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/status",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": firmarWebhookTwilio(payload),
      },
      payload: new URLSearchParams(payload).toString(),
    });
    expect(respuesta.statusCode).toBe(204);

    const final = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const mensaje = await tx.query("SELECT status FROM comms.message WHERE id = $1", [fila.id]);
      const supresion = await tx.query(
        "SELECT reason FROM comms.suppression WHERE tenant_id = $1 AND channel = 'email' AND to_address = 'rebote@ejemplo.test'",
        [tenantId],
      );
      return { status: mensaje.rows[0].status, supresion: supresion.rows[0] };
    });
    expect(final.status).toBe("bounced");
    expect(final.supresion).toBeDefined();

    // un mensaje nuevo a esa misma dirección queda suprimido, no se vuelve a intentar
    const siguiente = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId: patientIdRebote,
        channel: "email",
        templateCode: "recordatorio-turno",
        vars: { nombre: "Rebote", fecha: "hoy", tratamiento: "Limpieza" },
      },
    });
    expect(siguiente.json().status).toBe("suppressed");
    expect(siguiente.json().reason).toContain("rebote duro");
  });

  it("un aviso de Twilio con firma inválida se rechaza sin tocar ningún mensaje", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/status",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": "firma-inventada",
      },
      payload: new URLSearchParams({
        MessageSid: "SMnoexiste",
        MessageStatus: "delivered",
      }).toString(),
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it("quien pidió no ser contactado queda suprimido aunque tenga consentimiento", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientId}/status`,
      headers,
      payload: { status: "do_not_contact", reason: "lo pidió por teléfono" },
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        vars: { nombre: "Comunicación", fecha: "12/06", tratamiento: "Limpieza" },
      },
    });
    expect(response.json().status).toBe("suppressed");
    expect(response.json().reason).toContain("no ser contactado");
  });

  // HU-054: el adaptador real (Twilio) puede rechazar un envío puntual — el despacho de los
  // demás mensajes de la cola no se tiene que ver afectado por eso.
  it("un envío que el proveedor rechaza no rompe el despacho de los demás mensajes", async () => {
    const otroPaciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Falla Proveedor",
        document: `F${Date.now().toString().slice(-8)}`,
        email: "falla@ejemplo.test",
      },
    });
    const otroPatientId = otroPaciente.json().patientId;

    // paciente propio para el mensaje que sí tiene que salir: `patientId` ya quedó
    // "do_not_contact" por una prueba anterior de este mismo archivo
    const pacienteOk = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Sin Problemas",
        document: `S${Date.now().toString().slice(-8)}`,
        email: "sinproblemas@ejemplo.test",
      },
    });
    const okPatientId = pacienteOk.json().patientId;

    class AdaptadorConUnRechazo implements MessagePort {
      async send(message: { to: string; body: string }) {
        if (message.to === "falla@ejemplo.test") {
          throw new Error('no existe un adaptador de Twilio para el canal "email"');
        }
        return { providerId: "proveedor-ok" };
      }
    }
    setMessagePort(new AdaptadorConUnRechazo());

    const vencidoFalla = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId: otroPatientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        vars: { nombre: "Falla", fecha: "ayer", tratamiento: "Limpieza" },
      },
    });
    expect(vencidoFalla.statusCode, JSON.stringify(vencidoFalla.json())).toBe(201);

    const vencidoOk = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: {
        patientId: okPatientId,
        channel: "email",
        templateCode: "recordatorio-turno",
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        vars: { nombre: "Sin Problemas", fecha: "ayer", tratamiento: "Limpieza" },
      },
    });
    expect(vencidoOk.statusCode, JSON.stringify(vencidoOk.json())).toBe(201);

    const despacho = await app.inject({
      method: "POST",
      url: "/v1/comms/dispatch",
      headers,
      payload: { limit: 10 },
    });
    expect(despacho.statusCode, JSON.stringify(despacho.json())).toBe(200);
    expect(despacho.json().sent).toBeGreaterThan(0);
    expect(despacho.json().failed).toBeGreaterThan(0);

    const historialFalla = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${otroPatientId}/messages`,
      headers,
    });
    const estadoFalla = historialFalla
      .json()
      .messages.find((m: { template_code: string }) => m.template_code === "recordatorio-turno");
    expect(estadoFalla.status).toBe("failed");
    expect(estadoFalla.last_error).toContain("no existe");
  });
});

describe("bandeja de conversaciones (COM-08, HU-061)", () => {
  // único por corrida: la base de prueba no se resetea entre corridas, y la resolución por
  // teléfono busca en todos los negocios — un número fijo chocaría con el de una corrida previa.
  const BANDEJA_PHONE = `114${Date.now().toString().slice(-7)}`;
  const BANDEJA_FROM = `whatsapp:+549${BANDEJA_PHONE}`;
  let bandejaPatientId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Bandeja Prueba",
        document: `B${Date.now().toString().slice(-8)}`,
        phone: BANDEJA_PHONE,
      },
    });
    bandejaPatientId = paciente.json().patientId;
  });

  it("un mensaje entrante de un paciente conocido queda en su hilo", async () => {
    const payload = {
      MessageSid: `SMentrante-${Date.now()}`,
      From: BANDEJA_FROM,
      To: "whatsapp:+14155238886",
      Body: "Hola, quería confirmar mi turno",
    };
    const webhook = await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/inbound",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": firmarWebhookTwilio(payload, INBOUND_WEBHOOK_URL),
      },
      payload: new URLSearchParams(payload).toString(),
    });
    expect(webhook.statusCode).toBe(204);

    const hilo = await app.inject({
      method: "GET",
      url: `/v1/comms/conversations/${bandejaPatientId}/whatsapp`,
      headers,
    });
    expect(hilo.statusCode, JSON.stringify(hilo.json())).toBe(200);
    const entrante = hilo
      .json()
      .thread.find((m: { body: string }) => m.body === "Hola, quería confirmar mi turno");
    expect(entrante).toMatchObject({ direction: "inbound", address: payload.From });
  });

  it("un número desconocido no genera ningún error", async () => {
    const payload = {
      MessageSid: `SMdesconocido-${Date.now()}`,
      From: "whatsapp:+549110000000",
      To: "whatsapp:+14155238886",
      Body: "¿Quién es?",
    };
    const webhook = await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/inbound",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": firmarWebhookTwilio(payload, INBOUND_WEBHOOK_URL),
      },
      payload: new URLSearchParams(payload).toString(),
    });
    expect(webhook.statusCode).toBe(204);
  });

  it("el mismo MessageSid repetido no duplica el mensaje en el hilo", async () => {
    const payload = {
      MessageSid: `SMrepetido-${Date.now()}`,
      From: BANDEJA_FROM,
      To: "whatsapp:+14155238886",
      Body: "¿Siguen abiertos?",
    };
    for (let i = 0; i < 2; i += 1) {
      const webhook = await app.inject({
        method: "POST",
        url: "/v1/comms/webhooks/twilio/inbound",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "x-twilio-signature": firmarWebhookTwilio(payload, INBOUND_WEBHOOK_URL),
        },
        payload: new URLSearchParams(payload).toString(),
      });
      expect(webhook.statusCode).toBe(204);
    }

    const hilo = await app.inject({
      method: "GET",
      url: `/v1/comms/conversations/${bandejaPatientId}/whatsapp`,
      headers,
    });
    const repetidos = hilo
      .json()
      .thread.filter((m: { body: string }) => m.body === "¿Siguen abiertos?");
    expect(repetidos).toHaveLength(1);
  });

  it("un aviso entrante con firma inválida se rechaza", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/inbound",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": "firma-inventada",
      },
      payload: new URLSearchParams({
        MessageSid: "SMx",
        From: BANDEJA_FROM,
        Body: "x",
      }).toString(),
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it("el hilo mezcla lo entrante y lo saliente en orden cronológico", async () => {
    const saliente = await app.inject({
      method: "POST",
      url: `/v1/comms/conversations/${bandejaPatientId}/whatsapp/reply`,
      headers,
      payload: { body: "Te esperamos el martes" },
    });
    expect(saliente.statusCode, JSON.stringify(saliente.json())).toBe(201);

    const payload = {
      MessageSid: `SMorden-${Date.now()}`,
      From: BANDEJA_FROM,
      Body: "Gracias, ahí voy",
    };
    await app.inject({
      method: "POST",
      url: "/v1/comms/webhooks/twilio/inbound",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature": firmarWebhookTwilio(payload, INBOUND_WEBHOOK_URL),
      },
      payload: new URLSearchParams(payload).toString(),
    });

    const hilo = await app.inject({
      method: "GET",
      url: `/v1/comms/conversations/${bandejaPatientId}/whatsapp`,
      headers,
    });
    const direcciones = hilo.json().thread.map((m: { direction: string }) => m.direction);
    expect(direcciones).toContain("outbound");
    expect(direcciones).toContain("inbound");
    expect(direcciones.indexOf("outbound")).toBeLessThan(direcciones.lastIndexOf("inbound"));
  });

  it("responder desde el hilo encola el mensaje sin plantilla", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/comms/conversations/${bandejaPatientId}/whatsapp/reply`,
      headers,
      payload: { body: "Sí, confirmado para el martes a las 10" },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(201);
    expect(respuesta.json().status).toBe("queued");
  });

  it("responder sin cuerpo se rechaza", async () => {
    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/comms/conversations/${bandejaPatientId}/whatsapp/reply`,
      headers,
      payload: {},
    });
    expect(respuesta.statusCode).toBe(400);
  });

  it("responder a quien pidió no ser contactado queda suprimido", async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Bandeja Sin Contacto",
        document: `N${Date.now().toString().slice(-8)}`,
        phone: "1140002222",
      },
    });
    const sinContactoId = paciente.json().patientId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${sinContactoId}/status`,
      headers,
      payload: { status: "do_not_contact", reason: "lo pidió por WhatsApp" },
    });

    const respuesta = await app.inject({
      method: "POST",
      url: `/v1/comms/conversations/${sinContactoId}/whatsapp/reply`,
      headers,
      payload: { body: "Te confirmamos el turno" },
    });
    expect(respuesta.json().status).toBe("suppressed");
  });
});

describe("automatizaciones por evento (COM-03, HU-092)", () => {
  const TIPO_EVENTO = "test.automation.event";
  let pacienteAutoId = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Paciente Automatización", email: "auto@demo.test" },
    });
    pacienteAutoId = paciente.json().patientId;

    await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: "auto-evento-prueba",
        channel: "email",
        kind: "transactional",
        subject: "Aviso automático",
        body: "Esto es automático.",
      },
    });
  });

  it("sin condición que coincida, no encola nada; cumpliendo la condición, sí", async () => {
    const regla = await app.inject({
      method: "POST",
      url: "/v1/comms/automation-rules",
      headers,
      payload: {
        name: "Prueba con condición",
        eventType: TIPO_EVENTO,
        conditionField: "to",
        conditionEquals: "attended",
        channel: "email",
        templateCode: "auto-evento-prueba",
      },
    });
    expect(regla.statusCode, JSON.stringify(regla.json())).toBe(201);

    const { runAutomations } = await import("@aurea/module-comms");
    const ctx = { tenantId: tenantId as never };

    await runAutomations(ctx, TIPO_EVENTO, { patientId: pacienteAutoId, to: "cancelled" });
    const sinCoincidir = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${pacienteAutoId}/messages`,
      headers,
    });
    expect(
      sinCoincidir
        .json()
        .messages.some((m: { template_code: string }) => m.template_code === "auto-evento-prueba"),
    ).toBe(false);

    await runAutomations(ctx, TIPO_EVENTO, { patientId: pacienteAutoId, to: "attended" });
    const coincidiendo = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${pacienteAutoId}/messages`,
      headers,
    });
    expect(
      coincidiendo
        .json()
        .messages.some((m: { template_code: string }) => m.template_code === "auto-evento-prueba"),
    ).toBe(true);
  });

  it("una automatización desactivada no encola nada", async () => {
    const regla = await app.inject({
      method: "POST",
      url: "/v1/comms/automation-rules",
      headers,
      payload: {
        name: "Prueba desactivable",
        eventType: `${TIPO_EVENTO}.otro`,
        channel: "email",
        templateCode: "auto-evento-prueba",
      },
    });
    const id = regla.json().id;

    const desactivada = await app.inject({
      method: "POST",
      url: `/v1/comms/automation-rules/${id}/active`,
      headers,
      payload: { active: false },
    });
    expect(desactivada.statusCode, JSON.stringify(desactivada.json())).toBe(200);

    const { runAutomations } = await import("@aurea/module-comms");
    const ctx = { tenantId: tenantId as never };

    const antesDeActivar = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${pacienteAutoId}/messages`,
      headers,
    });
    const cantidadAntes = antesDeActivar.json().messages.length;

    await runAutomations(ctx, `${TIPO_EVENTO}.otro`, { patientId: pacienteAutoId });

    const despues = await app.inject({
      method: "GET",
      url: `/v1/comms/patients/${pacienteAutoId}/messages`,
      headers,
    });
    expect(despues.json().messages.length).toBe(cantidadAntes);
  });
});

describe("alcance de cartera en mensajería (HU-095)", () => {
  it("con alcance de cartera, no puede mandar un mensaje a un cliente ajeno", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const rep = await crearUsuarioSinPermisos(app, tenantId, {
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
        key: `mensajero-${Date.now()}`,
        name: "Mensajero con cartera",
        permissions: [{ permission: "comms.message.send", scope: "cartera" }],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers,
      payload: { userId: rep.userId, roleId: rol.json().roleId },
    });

    const templateCode = `cartera-${Date.now()}`;
    await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: templateCode,
        channel: "email",
        body: "Hola, este es un mensaje de prueba.",
      },
    });

    const ajeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Cliente Ajeno Mensajería", email: "ajeno-comms@ejemplo.test" },
    });
    const ajenoId = ajeno.json().patientId;

    const intento = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers: rep.headers,
      payload: { patientId: ajenoId, channel: "email", templateCode },
    });
    expect(intento.statusCode).toBe(404);

    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers: rep.headers,
      payload: { patientId: ajenoId, channel: "email", templateCode },
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(201);
  });
});

describe("edición y baja de plantilla (HU-151)", () => {
  it("edita subject, kind y body de una plantilla existente y lo audita", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: `edit-general-${Date.now()}`,
        channel: "email",
        kind: "transactional",
        subject: "Original",
        body: "Cuerpo original.",
      },
    });
    const id = creada.json().templateId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers,
      payload: { kind: "marketing", subject: "Renombrado", body: "Cuerpo nuevo." },
    });
    expect(edicion.statusCode, edicion.body).toBe(200);
    expect(edicion.json()).toEqual({ templateId: id });

    const listado = await app.inject({ method: "GET", url: "/v1/comms/templates", headers });
    const plantilla = listado.json().templates.find((t: { id: string }) => t.id === id);
    expect(plantilla.kind).toBe("marketing");
    expect(plantilla.subject).toBe("Renombrado");
    expect(plantilla.body).toBe("Cuerpo nuevo.");

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/comms.template/${id}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "comms.template.updated");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();
  });

  it("edita un solo campo sin tocar el resto", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: `edit-parcial-${Date.now()}`,
        channel: "email",
        subject: "Parcial",
        body: "Cuerpo parcial.",
      },
    });
    const id = creada.json().templateId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers,
      payload: { body: "Cuerpo actualizado." },
    });
    expect(edicion.statusCode, edicion.body).toBe(200);

    const listado = await app.inject({ method: "GET", url: "/v1/comms/templates", headers });
    const plantilla = listado.json().templates.find((t: { id: string }) => t.id === id);
    expect(plantilla.subject).toBe("Parcial");
    expect(plantilla.body).toBe("Cuerpo actualizado.");
  });

  it("rechaza un cuerpo vacío sin modificar la plantilla", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: `edit-invalido-${Date.now()}`,
        channel: "email",
        body: "Cuerpo válido.",
      },
    });
    const id = creada.json().templateId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers,
      payload: { body: "   " },
    });
    expect(edicion.statusCode).toBe(400);

    const listado = await app.inject({ method: "GET", url: "/v1/comms/templates", headers });
    const plantilla = listado.json().templates.find((t: { id: string }) => t.id === id);
    expect(plantilla.body).toBe("Cuerpo válido.");
  });

  it("rechaza nada para cambiar y un body vacío", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: `edit-vacio-${Date.now()}`,
        channel: "email",
        body: "Cuerpo.",
      },
    });
    const id = creada.json().templateId;

    const edicion = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers,
      payload: {},
    });
    expect(edicion.statusCode).toBe(400);
  });

  it("responde 404 al editar o dar de baja una plantilla inexistente", async () => {
    const edicion = await app.inject({
      method: "PATCH",
      url: "/v1/comms/templates/00000000-0000-4000-8000-000000000000",
      headers,
      payload: { body: "No existe" },
    });
    expect(edicion.statusCode).toBe(404);

    const baja = await app.inject({
      method: "PATCH",
      url: "/v1/comms/templates/00000000-0000-4000-8000-000000000000",
      headers,
      payload: { active: false },
    });
    expect(baja.statusCode).toBe(404);
  });

  it("da de baja una plantilla y deja de listarse ni de poder usarse, salvo con includeInactive", async () => {
    const templateCode = `baja-${Date.now()}`;
    const creada = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: { code: templateCode, channel: "email", body: "Para dar de baja." },
    });
    const id = creada.json().templateId;

    const baja = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers,
      payload: { active: false },
    });
    expect(baja.statusCode, baja.body).toBe(200);
    expect(baja.json()).toEqual({ templateId: id, active: false });

    const listado = await app.inject({ method: "GET", url: "/v1/comms/templates", headers });
    expect(listado.json().templates.find((t: { id: string }) => t.id === id)).toBeUndefined();

    const listadoCompleto = await app.inject({
      method: "GET",
      url: "/v1/comms/templates?includeInactive=true",
      headers,
    });
    const plantilla = listadoCompleto.json().templates.find((t: { id: string }) => t.id === id);
    expect(plantilla.active).toBe(false);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/audit/entity/comms.template/${id}`,
      headers,
    });
    const entrada = historia
      .json()
      .history.find((fila: { action: string }) => fila.action === "comms.template.status.changed");
    expect(entrada, JSON.stringify(historia.json())).toBeTruthy();

    const intentoDeUso = await app.inject({
      method: "POST",
      url: "/v1/comms/messages",
      headers,
      payload: { patientId, channel: "email", templateCode },
    });
    expect(intentoDeUso.statusCode).toBe(404);

    const reactivacion = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers,
      payload: { active: true },
    });
    expect(reactivacion.statusCode, reactivacion.body).toBe(200);

    const listadoFinal = await app.inject({ method: "GET", url: "/v1/comms/templates", headers });
    expect(listadoFinal.json().templates.find((t: { id: string }) => t.id === id)).toBeTruthy();
  });

  it("rechaza sin permiso editar o dar de baja una plantilla", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: { code: `sin-permiso-${Date.now()}`, channel: "email", body: "Sin permiso." },
    });
    const id = creada.json().templateId;

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const rechazado = await app.inject({
      method: "PATCH",
      url: `/v1/comms/templates/${id}`,
      headers: sinPermiso.headers,
      payload: { active: false },
    });
    expect(rechazado.statusCode).toBe(403);
  });
});
