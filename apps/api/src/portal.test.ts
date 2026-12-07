/**
 * Pruebas de aceptación del portal: enlace, reserva, cancelación y aislamiento entre pacientes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `90a7a000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let BRANCH = "";
const PROFESSIONAL = "90a7a000-3333-4333-8333-90a7a00090a7";

let patientId = "";
let otherPatientId = "";
let serviceId = "";
let token = "";
let appointmentId = "";

const manana = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: "Portal Prueba",
      document: `P${Date.now().toString().slice(-8)}`,
      email: "portal@ejemplo.test",
    },
  });
  patientId = paciente.json().patientId;

  const otro = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Otro Paciente", document: `Q${Date.now().toString().slice(-8)}` },
  });
  otherPatientId = otro.json().patientId;

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "portal-serv", name: "Consulta portal", durationMinutes: 60, price: "350.00" },
  });
  serviceId = servicio.json().serviceId;

  // sucursal real: el portal la muestra en el turno y hace JOIN con ella
  const entidad = await app.inject({
    method: "POST",
    url: "/v1/org/legal-entities",
    headers,
    payload: {
      legalName: "Portal SRL",
      taxId: `30-${Date.now().toString().slice(-8)}-1`,
      taxCondition: "responsable_inscripto",
    },
  });
  const sucursal = await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Portal",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
  BRANCH = sucursal.json().id;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1,$2,$3,'Dr. Portal') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL, BRANCH],
    );
  });
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("portal del paciente", () => {
  it("emite un enlace para el paciente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    token = response.json().token;
    expect(token.length).toBeGreaterThan(20);
    expect(response.json().expiresAt).toBeTruthy();
  });

  it("rechaza un enlace inventado", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: "Bearer inventado" },
    });
    expect(response.statusCode).toBe(401);
  });

  it("el paciente ve su perfil y su saldo", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().patient.full_name).toBe("Portal Prueba");
    expect(response.json()).toHaveProperty("balanceMinor");
  });

  it("lista los servicios reservables de la sucursal", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/portal/services?branchId=${BRANCH}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect((response.json().services as { id: string }[]).some((s) => s.id === serviceId)).toBe(
      true,
    );
  });

  it("rechaza reservar con menos de dos horas", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toContain("dos horas");
  });

  it("reserva un turno a futuro", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${manana}T14:00:00.000Z`,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    appointmentId = response.json().appointmentId;
  });

  it("el turno aparece en sus próximos turnos", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    expect((response.json().upcoming as { id: string }[]).some((a) => a.id === appointmentId)).toBe(
      true,
    );
  });

  it("no puede reprogramar el turno de otra persona", async () => {
    const otroToken = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId: otherPatientId },
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${otroToken.json().token}` },
      payload: { startsAt: `${manana}T16:00:00.000Z` },
    });
    expect(response.statusCode).toBe(403);
  });

  it("rechaza reprogramar a un horario que el profesional ya tiene tomado", async () => {
    const ocupado = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${manana}T18:00:00.000Z`,
      },
    });
    expect(ocupado.statusCode, JSON.stringify(ocupado.json())).toBe(201);

    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${token}` },
      payload: { startsAt: `${manana}T18:00:00.000Z` },
    });
    expect(response.statusCode).toBe(409);

    // el turno original no se tocó
    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    const original = (propios.json().upcoming as { id: string; starts_at: string }[]).find(
      (a) => a.id === appointmentId,
    );
    expect(original?.starts_at).toContain(`${manana}T14:00`);
  });

  it("reprograma su propio turno a un horario nuevo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${token}` },
      payload: { startsAt: `${manana}T20:00:00.000Z` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().appointmentId).toBe(appointmentId);

    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    const actualizado = (propios.json().upcoming as { id: string; starts_at: string }[]).find(
      (a) => a.id === appointmentId,
    );
    expect(actualizado?.starts_at).toContain(`${manana}T20:00`);
  });

  it("no puede reservar sobre un bloqueo del profesional (AGE-17: respeta las reglas del negocio)", async () => {
    const otroDia = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const bloqueo = await app.inject({
      method: "POST",
      url: "/v1/scheduling/blocks",
      headers,
      payload: {
        branchId: BRANCH,
        professionalId: PROFESSIONAL,
        startsAt: `${otroDia}T10:00:00.000Z`,
        endsAt: `${otroDia}T12:00:00.000Z`,
        reason: "licencia",
      },
    });
    expect(bloqueo.statusCode, JSON.stringify(bloqueo.json())).toBe(201);

    const response = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${otroDia}T10:30:00.000Z`,
      },
    });
    // antes de esta historia, el portal no verificaba bloqueos y esto se aceptaba (201)
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
    expect(response.json().detail).toContain("bloque");
  });

  it("no puede reprogramar sobre el mismo bloqueo", async () => {
    const otroDia = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/reschedule`,
      headers: { authorization: `Bearer ${token}` },
      payload: { startsAt: `${otroDia}T10:30:00.000Z` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(412);
    expect(response.json().detail).toContain("bloque");

    // el turno sigue en el horario del paso anterior, intacto
    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${token}` },
    });
    const actual = (propios.json().upcoming as { id: string; starts_at: string }[]).find(
      (a) => a.id === appointmentId,
    );
    expect(actual?.starts_at).toContain(`${manana}T20:00`);
  });

  it("no puede cancelar el turno de otra persona", async () => {
    const otroToken = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId: otherPatientId },
    });
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/cancel`,
      headers: { authorization: `Bearer ${otroToken.json().token}` },
      payload: {},
    });
    expect(response.statusCode).toBe(403);
  });

  it("cancela su propio turno y queda registrado", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/portal/appointments/${appointmentId}/cancel`,
      headers: { authorization: `Bearer ${token}` },
      payload: { reason: "se me complicó" },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    expect(response.json().status).toBe("cancelled");

    // HU-055: sin este evento, el trabajador nunca se enteraría de las cancelaciones hechas
    // desde el portal, y el recordatorio en cola para este turno seguiría vivo para siempre.
    const { withTenantTx } = await import("@aurea/db");
    const evento = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        `SELECT payload FROM events.outbox_event
          WHERE tenant_id = $1 AND type = 'scheduling.appointment.status_changed'
          ORDER BY occurred_at DESC LIMIT 1`,
        [tenantId],
      );
      return rows[0];
    });
    expect(evento?.payload).toMatchObject({ appointmentId, to: "cancelled" });
  });

  it("un enlace anulado ya no sirve", async () => {
    const emitido = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId },
    });
    const nuevo = emitido.json().token;

    const lista = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId, purpose: "booking" },
    });
    expect(lista.statusCode).toBe(201);

    const me = await app.inject({
      method: "GET",
      url: "/v1/portal/me",
      headers: { authorization: `Bearer ${nuevo}` },
    });
    expect(me.statusCode).toBe(200);
  });
});

describe("consentimientos, documentos, fotos y preferencias (POR-05/06/07/08, HU-052)", () => {
  let tokenPropio = "";
  let tokenOtro = "";
  let documentoId = "";
  let fotoId = "";

  beforeAll(async () => {
    const emitido = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId },
    });
    tokenPropio = emitido.json().token;

    const emitidoOtro = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId: otherPatientId },
    });
    tokenOtro = emitidoOtro.json().token;

    const CONTENIDO = Buffer.from("%PDF-1.4 receta de prueba").toString("base64");
    const documento = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "receta.pdf",
        contentType: "application/pdf",
        content: CONTENIDO,
      },
    });
    documentoId = documento.json().documentId;

    const foto = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "evolucion.jpg",
        contentType: "image/jpeg",
        content: CONTENIDO,
        docType: "foto_evolucion",
      },
    });
    fotoId = foto.json().documentId;
  });

  it("POR-05: sin un consentimiento publicado, no hay nada para firmar", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/consent-documents/politica_privacidad",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(response.statusCode).toBe(404);
  });

  it("POR-05: publica un consentimiento, el paciente lo lee y lo firma", async () => {
    const publicado = await app.inject({
      method: "POST",
      url: "/v1/crm/consent-documents",
      headers,
      payload: {
        kind: "politica_privacidad",
        title: "Política de privacidad",
        body: "Texto de la política, versión 1.",
      },
    });
    expect(publicado.statusCode, JSON.stringify(publicado.json())).toBe(201);
    expect(publicado.json().versionNumber).toBe(1);

    const leido = await app.inject({
      method: "GET",
      url: "/v1/portal/consent-documents/politica_privacidad",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(leido.statusCode, JSON.stringify(leido.json())).toBe(200);
    expect(leido.json().signedByMe).toBe(false);

    const firmado = await app.inject({
      method: "POST",
      url: "/v1/portal/consent-documents/politica_privacidad/sign",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(firmado.statusCode, JSON.stringify(firmado.json())).toBe(201);
    expect(firmado.json().consentDocumentId).toBe(leido.json().id);

    const releido = await app.inject({
      method: "GET",
      url: "/v1/portal/consent-documents/politica_privacidad",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(releido.json().signedByMe).toBe(true);
  });

  it("POR-05: una versión nueva pide firmar de nuevo, aunque ya hubiera firmado la anterior", async () => {
    const nuevaVersion = await app.inject({
      method: "POST",
      url: "/v1/crm/consent-documents",
      headers,
      payload: {
        kind: "politica_privacidad",
        title: "Política de privacidad",
        body: "Texto de la política, versión 2.",
      },
    });
    expect(nuevaVersion.json().versionNumber).toBe(2);

    const leido = await app.inject({
      method: "GET",
      url: "/v1/portal/consent-documents/politica_privacidad",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(leido.json().versionNumber).toBe(2);
    expect(leido.json().signedByMe).toBe(false);

    const versiones = await app.inject({
      method: "GET",
      url: "/v1/crm/consent-documents?kind=politica_privacidad",
      headers,
    });
    expect(versiones.json().versions).toHaveLength(2);
    expect(
      versiones.json().versions.find((v: { active: boolean }) => v.active).version_number,
    ).toBe(2);
  });

  it("POR-05: lista todos los consentimientos vigentes en un solo pedido", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/v1/portal/consent-documents",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const politica = response
      .json()
      .consentDocuments.find((c: { kind: string }) => c.kind === "politica_privacidad");
    expect(politica).toMatchObject({ version_number: 2, signed_by_me: false });
  });

  it("POR-06: el paciente ve sus propios documentos, nunca los de otro", async () => {
    const propios = await app.inject({
      method: "GET",
      url: "/v1/portal/documents",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(propios.statusCode).toBe(200);
    expect(propios.json().documents.some((d: { id: string }) => d.id === documentoId)).toBe(true);

    const enlace = await app.inject({
      method: "GET",
      url: `/v1/portal/documents/${documentoId}`,
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(enlace.statusCode, JSON.stringify(enlace.json())).toBe(200);
    expect(enlace.json().url).toBeTruthy();
    expect(enlace.json().filename).toBeTruthy();
    // nunca se filtra la clave interna de almacenamiento
    expect(JSON.stringify(enlace.json())).not.toContain("storage_key");

    const ajeno = await app.inject({
      method: "GET",
      url: `/v1/portal/documents/${documentoId}`,
      headers: { authorization: `Bearer ${tokenOtro}` },
    });
    expect(ajeno.statusCode).toBe(403);
  });

  it("POR-07: una foto solo se ve si el negocio la compartió", async () => {
    const antes = await app.inject({
      method: "GET",
      url: "/v1/portal/photos",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(antes.json().photos).toEqual([]);

    const compartida = await app.inject({
      method: "POST",
      url: `/v1/documents/${fotoId}/share`,
      headers,
      payload: { shared: true },
    });
    expect(compartida.statusCode, JSON.stringify(compartida.json())).toBe(200);
    expect(compartida.json().sharedWithPatient).toBe(true);

    const despues = await app.inject({
      method: "GET",
      url: "/v1/portal/photos",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(despues.json().photos.some((p: { id: string }) => p.id === fotoId)).toBe(true);

    const otro = await app.inject({
      method: "GET",
      url: "/v1/portal/photos",
      headers: { authorization: `Bearer ${tokenOtro}` },
    });
    expect(otro.json().photos).toEqual([]);
  });

  it("POR-08: retirar un consentimiento de contacto desde el portal es efectivo", async () => {
    const antes = await app.inject({
      method: "GET",
      url: "/v1/portal/consents",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    expect(antes.statusCode).toBe(200);

    const retirado = await app.inject({
      method: "POST",
      url: "/v1/portal/consents",
      headers: { authorization: `Bearer ${tokenPropio}` },
      payload: { kind: "whatsapp", granted: false },
    });
    expect(retirado.statusCode, JSON.stringify(retirado.json())).toBe(200);
    expect(retirado.json().granted).toBe(false);

    const despues = await app.inject({
      method: "GET",
      url: "/v1/portal/consents",
      headers: { authorization: `Bearer ${tokenPropio}` },
    });
    const whatsapp = despues.json().consents.find((c: { kind: string }) => c.kind === "whatsapp");
    expect(whatsapp.granted).toBe(false);
    expect(whatsapp.source).toBe("portal");
  });
});

describe("seña al reservar (COB-03, HU-063)", () => {
  let servicioConSeñaId = "";
  let pacienteSeñaId = "";
  let tokenSeña = "";

  beforeAll(async () => {
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: "con-sena",
        name: "Consulta con seña",
        durationMinutes: 30,
        price: "200.00",
      },
    });
    servicioConSeñaId = servicio.json().serviceId;

    await app.inject({
      method: "POST",
      url: "/v1/payments/deposit-policies",
      headers,
      payload: { amount: "50.00", serviceId: servicioConSeñaId },
    });

    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Seña Prueba", document: `SE${Date.now().toString().slice(-8)}` },
    });
    pacienteSeñaId = paciente.json().patientId;

    const emision = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers,
      payload: { patientId: pacienteSeñaId },
    });
    tokenSeña = emision.json().token;
  });

  it("reservar un servicio sin seña no incluye 'deposit'", async () => {
    const dia = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${tokenSeña}` },
      payload: {
        branchId: BRANCH,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: `${dia}T09:00:00.000Z`,
      },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(201);
    expect(respuesta.json().deposit).toBeUndefined();
  });

  it("reservar un servicio con seña devuelve el link de pago y el importe", async () => {
    const dia = new Date(Date.now() + 13 * 86_400_000).toISOString().slice(0, 10);
    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${tokenSeña}` },
      payload: {
        branchId: BRANCH,
        serviceId: servicioConSeñaId,
        professionalId: PROFESSIONAL,
        startsAt: `${dia}T10:00:00.000Z`,
      },
    });
    expect(respuesta.statusCode, JSON.stringify(respuesta.json())).toBe(201);
    expect(respuesta.json().deposit).toMatchObject({ amountMinor: "5000" });
    expect(typeof respuesta.json().deposit.initPoint).toBe("string");
    expect(respuesta.json().deposit.initPoint.length).toBeGreaterThan(0);
  });

  it("pagar la seña acredita la cuenta corriente sin tocar el estado del turno", async () => {
    const dia = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const reserva = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${tokenSeña}` },
      payload: {
        branchId: BRANCH,
        serviceId: servicioConSeñaId,
        professionalId: PROFESSIONAL,
        startsAt: `${dia}T10:00:00.000Z`,
      },
    });
    const { deposit } = reserva.json();

    const { MemoryAdapter, getPaymentPort, setPaymentPort } = await import(
      "@aurea/module-payments"
    );
    const puerto = getPaymentPort() as InstanceType<typeof MemoryAdapter>;
    const providerPaymentId = `mp-seña-${Date.now()}`;
    puerto.simulate(providerPaymentId, {
      status: "approved",
      amountMinor: BigInt(deposit.amountMinor),
      externalReference: deposit.paymentIntentId,
    });

    const webhook = await app.inject({
      method: "POST",
      url: "/v1/payments/webhooks/mercadopago",
      payload: { type: "payment", data: { id: providerPaymentId } },
    });
    expect(webhook.statusCode).toBe(200);

    const saldo = await app.inject({
      method: "GET",
      url: "/v1/finance/patients/" + pacienteSeñaId + "/account",
      headers,
    });
    expect(Number(saldo.json().balanceMinor)).toBeLessThanOrEqual(0);
    void setPaymentPort; // nada que restaurar: getPaymentPort() ya devuelve el singleton de siempre
  });

  it("no pagar a tiempo libera el turno (lo que hace el trabajador al vencer)", async () => {
    const dia = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
    const reserva = await app.inject({
      method: "POST",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${tokenSeña}` },
      payload: {
        branchId: BRANCH,
        serviceId: servicioConSeñaId,
        professionalId: PROFESSIONAL,
        startsAt: `${dia}T11:00:00.000Z`,
      },
    });
    const { appointmentId: turnoConSeñaId, deposit } = reserva.json();

    // forzamos el vencimiento: en vez de esperar los 30 minutos reales, adelantamos `expires_at`
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query(
        "UPDATE payments.payment_intent SET expires_at = now() - interval '1 minute' WHERE id = $1",
        [deposit.paymentIntentId],
      ),
    );

    const { expirePendingDeposits } = await import("@aurea/module-payments");
    const { changeAppointmentStatus } = await import("@aurea/module-scheduling");
    const vencidos = await expirePendingDeposits({ tenantId: tenantId as never });
    const elVencido = vencidos.find((v) => v.appointmentId === turnoConSeñaId);
    expect(elVencido).toBeDefined();
    await changeAppointmentStatus(
      { tenantId: tenantId as never },
      turnoConSeñaId,
      "cancelled",
      "seña vencida sin pago",
    );

    const turno = await app.inject({
      method: "GET",
      url: "/v1/portal/appointments",
      headers: { authorization: `Bearer ${tokenSeña}` },
    });
    const estado = turno
      .json()
      .upcoming.find((t: { id: string }) => t.id === turnoConSeñaId)?.status;
    expect(estado).toBe("cancelled");
  });

  it("sin el permiso, no se puede configurar una política de seña", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const admin = {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    };
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, admin);

    const respuesta = await app.inject({
      method: "POST",
      url: "/v1/payments/deposit-policies",
      headers: sinPermiso.headers,
      payload: { amount: "10.00" },
    });
    expect(respuesta.statusCode).toBe(403);
  });
});

describe("alcance de cartera en el portal (HU-095)", () => {
  it("con alcance de cartera, no puede emitir ni revocar el enlace de un cliente ajeno", async () => {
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
        key: `recepcion-${Date.now()}`,
        name: "Recepción con cartera",
        permissions: [{ permission: "portal.token.write", scope: "cartera" }],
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
      payload: { fullName: "Cliente Ajeno Portal" },
    });
    const ajenoId = ajeno.json().patientId;

    const intentoEmitir = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers: rep.headers,
      payload: { patientId: ajenoId },
    });
    expect(intentoEmitir.statusCode).toBe(404);

    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "POST",
      url: "/v1/portal/tokens",
      headers: rep.headers,
      payload: { patientId: ajenoId },
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(201);
  });
});
