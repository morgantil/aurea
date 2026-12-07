/**
 * Pruebas de aceptación de segmentos (RET-01/RET-02, HU-069).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `3e946000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let BRANCH = "";
const PROFESSIONAL = "3e946000-3333-4333-8333-394600001471";

let patientVip = "";
let patientConSaldo = "";
let patientConTurnoFuturo = "";
let patientPrimeraConsulta = "";
let patientSinNada = "";

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;

  const entidad = await app.inject({
    method: "POST",
    url: "/v1/org/legal-entities",
    headers,
    payload: {
      legalName: "Engagement SRL",
      taxId: `30-${Date.now().toString().slice(-8)}-9`,
      taxCondition: "responsable_inscripto",
    },
  });
  const sucursal = await app.inject({
    method: "POST",
    url: "/v1/org/branches",
    headers,
    payload: {
      name: "Sede Engagement",
      legalEntityId: entidad.json().id,
      timeZone: "America/Argentina/Buenos_Aires",
    },
  });
  BRANCH = sucursal.json().id;

  const { withTenantTx } = await import("@aurea/db");
  await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
       VALUES ($1,$2,$3,'Dr. Engagement') ON CONFLICT DO NOTHING`,
      [tenantId, PROFESSIONAL, BRANCH],
    );
  });

  const servicio = await app.inject({
    method: "POST",
    url: "/v1/catalog/services",
    headers,
    payload: { code: "eng-serv", name: "Tratamiento", durationMinutes: 30, price: "100.00" },
  });
  const serviceId = servicio.json().serviceId;

  // paciente con etiqueta VIP y cumpleaños este mes (mismo mes/día de hoy, otro año)
  const hoy = new Date();
  const cumple = `1990-${String(hoy.getUTCMonth() + 1).padStart(2, "0")}-${String(hoy.getUTCDate()).padStart(2, "0")}`;
  const vip = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: "Paciente VIP",
      document: `V${Date.now().toString().slice(-8)}`,
      birthDate: cumple,
    },
  });
  patientVip = vip.json().patientId;
  const tag = await app.inject({
    method: "POST",
    url: "/v1/crm/tags",
    headers,
    payload: { name: "VIP", color: "#7c3aed" },
  });
  await app.inject({
    method: "POST",
    url: `/v1/crm/patients/${patientVip}/tags`,
    headers,
    payload: { tagId: tag.json().tagId },
  });

  // paciente con saldo deudor
  const conSaldo = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Paciente Con Saldo", document: `S${Date.now().toString().slice(-8)}` },
  });
  patientConSaldo = conSaldo.json().patientId;
  await app.inject({
    method: "POST",
    url: "/v1/finance/charges",
    headers,
    payload: {
      saleId: "3e946000-4444-4444-8444-000000000001",
      patientId: patientConSaldo,
      amount: "500.00",
    },
  });

  // paciente con turno agendado a futuro
  const conTurno = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Paciente Con Turno", document: `T${Date.now().toString().slice(-8)}` },
  });
  patientConTurnoFuturo = conTurno.json().patientId;
  await app.inject({
    method: "POST",
    url: "/v1/scheduling/appointments",
    headers,
    payload: {
      branchId: BRANCH,
      patientId: patientConTurnoFuturo,
      serviceId,
      professionalId: PROFESSIONAL,
      startsAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      durationMinutes: 30,
    },
  });

  // paciente con primera consulta ya atendida (el turno se agenda apenas en el futuro, lo mínimo
  // que acepta createAppointment, y se marca "attended" ahí mismo — lo que importa para
  // first_attended_days_ago es el status, no si el reloj ya pasó esa hora exacta)
  const primera = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: {
      fullName: "Paciente Primera Consulta",
      document: `P${Date.now().toString().slice(-8)}`,
    },
  });
  patientPrimeraConsulta = primera.json().patientId;
  const turnoAtendido = await app.inject({
    method: "POST",
    url: "/v1/scheduling/appointments",
    headers,
    payload: {
      branchId: BRANCH,
      patientId: patientPrimeraConsulta,
      serviceId,
      professionalId: PROFESSIONAL,
      startsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
      durationMinutes: 30,
    },
  });
  const turnoAtendidoId = turnoAtendido.json().appointmentId;
  await app.inject({
    method: "POST",
    url: `/v1/scheduling/appointments/${turnoAtendidoId}/status`,
    headers,
    payload: { status: "in_room" },
  });
  await app.inject({
    method: "POST",
    url: `/v1/scheduling/appointments/${turnoAtendidoId}/status`,
    headers,
    payload: { status: "attended" },
  });

  // paciente sin nada particular: control negativo de todos los segmentos
  const sinNada = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Paciente Sin Nada", document: `N${Date.now().toString().slice(-8)}` },
  });
  patientSinNada = sinNada.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("segmentos", () => {
  let segmentoPropioId = "";

  it("crea un segmento dinámico propio y lo lista con el conteo en vivo", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments",
      headers,
      payload: {
        name: "Con saldo mayor a 100",
        criteria: [{ field: "balance", op: ">", value: 10000 }],
      },
    });
    expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);
    segmentoPropioId = creado.json().segmentId;

    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    expect(lista.statusCode).toBe(200);
    const segmento = lista.json().segments.find((s: { id: string }) => s.id === segmentoPropioId);
    expect(segmento).toBeDefined();
    expect(segmento.count).toBe(1);
    expect(segmento.isPredefined).toBe(false);
  });

  it("el conteo refleja altas sin ningún paso manual", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/finance/charges",
      headers,
      payload: {
        saleId: "3e946000-4444-4444-8444-000000000002",
        patientId: patientVip,
        amount: "900.00",
      },
    });
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const segmento = lista.json().segments.find((s: { id: string }) => s.id === segmentoPropioId);
    expect(segmento.count).toBe(2);
  });

  it("rechaza criterios inválidos", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments",
      headers,
      payload: { name: "Malo", criteria: [{ field: "no_existe", op: "=", value: 1 }] },
    });
    expect(response.statusCode).toBe(400);
  });

  it("siembra los seis predefinidos, de forma idempotente", async () => {
    const primera = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments/seed-predefined",
      headers,
    });
    expect(primera.statusCode, JSON.stringify(primera.json())).toBe(200);
    const predefinidos1 = primera
      .json()
      .segments.filter((s: { isPredefined: boolean }) => s.isPredefined);
    expect(predefinidos1).toHaveLength(6);

    const segunda = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments/seed-predefined",
      headers,
    });
    const predefinidos2 = segunda
      .json()
      .segments.filter((s: { isPredefined: boolean }) => s.isPredefined);
    expect(predefinidos2).toHaveLength(6);
  });

  it("VIP cuenta exactamente al paciente etiquetado", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const vip = lista.json().segments.find((s: { code: string }) => s.code === "vip");
    expect(vip.count).toBe(1);

    const miembros = await app.inject({
      method: "GET",
      url: `/v1/engagement/segments/${vip.id}/members`,
      headers,
    });
    expect(miembros.json().members.map((m: { patientId: string }) => m.patientId)).toEqual([
      patientVip,
    ]);
  });

  it("con saldo cuenta a los dos pacientes con deuda", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const conSaldo = lista.json().segments.find((s: { code: string }) => s.code === "con-saldo");
    expect(conSaldo.count).toBe(2);
  });

  it("sin tratamiento en curso excluye al paciente con turno futuro", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const sinTratamiento = lista
      .json()
      .segments.find((s: { code: string }) => s.code === "sin-tratamiento-en-curso");
    const miembros = await app.inject({
      method: "GET",
      url: `/v1/engagement/segments/${sinTratamiento.id}/members`,
      headers,
    });
    const ids = miembros.json().members.map((m: { patientId: string }) => m.patientId);
    expect(ids).not.toContain(patientConTurnoFuturo);
    expect(ids).toContain(patientSinNada);
  });

  it("primeras consultas cuenta al paciente atendido hace poco", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const primeras = lista
      .json()
      .segments.find((s: { code: string }) => s.code === "primeras-consultas");
    const miembros = await app.inject({
      method: "GET",
      url: `/v1/engagement/segments/${primeras.id}/members`,
      headers,
    });
    expect(miembros.json().members.map((m: { patientId: string }) => m.patientId)).toContain(
      patientPrimeraConsulta,
    );
  });

  it("cumpleaños del período cuenta al paciente que cumple este mes", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const cumple = lista
      .json()
      .segments.find((s: { code: string }) => s.code === "cumpleanos-del-periodo");
    const miembros = await app.inject({
      method: "GET",
      url: `/v1/engagement/segments/${cumple.id}/members`,
      headers,
    });
    expect(miembros.json().members.map((m: { patientId: string }) => m.patientId)).toContain(
      patientVip,
    );
  });

  it("sin contacto efectivo cuenta a todos: nadie recibió un mensaje todavía", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const sinContacto = lista
      .json()
      .segments.find((s: { code: string }) => s.code === "sin-contacto-efectivo");
    expect(sinContacto.count).toBeGreaterThanOrEqual(5);
  });

  it("un segmento predefinido no se puede editar, solo copiar", async () => {
    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const vip = lista.json().segments.find((s: { code: string }) => s.code === "vip");

    const editar = await app.inject({
      method: "PATCH",
      url: `/v1/engagement/segments/${vip.id}`,
      headers,
      payload: { name: "VIP cambiado" },
    });
    expect(editar.statusCode).toBe(412);

    const copia = await app.inject({
      method: "POST",
      url: `/v1/engagement/segments/${vip.id}/copy`,
      headers,
      payload: { name: "VIP, mi copia" },
    });
    expect(copia.statusCode, JSON.stringify(copia.json())).toBe(201);
    const copiaId = copia.json().segmentId;

    const editarCopia = await app.inject({
      method: "PATCH",
      url: `/v1/engagement/segments/${copiaId}`,
      headers,
      payload: { name: "VIP, mi copia modificada" },
    });
    expect(editarCopia.statusCode).toBe(200);

    const listaFinal = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const vipOriginal = listaFinal.json().segments.find((s: { code: string }) => s.code === "vip");
    expect(vipOriginal.name).toBe("VIP");
  });

  it("desactivar un segmento no lo borra, solo lo marca inactivo", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/engagement/segments/${segmentoPropioId}/deactivate`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);

    const lista = await app.inject({ method: "GET", url: "/v1/engagement/segments", headers });
    const segmento = lista.json().segments.find((s: { id: string }) => s.id === segmentoPropioId);
    expect(segmento).toBeDefined();
    expect(segmento.active).toBe(false);
  });

  it("sin el permiso, lectura y escritura se rechazan con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/segments",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);

    const escritura = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments",
      headers: sinPermiso.headers,
      payload: { name: "x", criteria: [{ field: "balance", op: ">", value: 0 }] },
    });
    expect(escritura.statusCode).toBe(403);
  });
});

describe("seguimientos y alertas (RET-03/RET-04)", () => {
  const responsibleUserId = () => headers["x-user-id"];
  let followUpId = "";

  it("registra un seguimiento abierto y lo lista por paciente", async () => {
    const creado = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers,
      payload: {
        patientId: patientSinNada,
        type: "call",
        responsibleUserId: responsibleUserId(),
        nextStep: "llamar de nuevo la semana que viene",
      },
    });
    expect(creado.statusCode, JSON.stringify(creado.json())).toBe(201);
    followUpId = creado.json().followUpId;

    const lista = await app.inject({
      method: "GET",
      url: `/v1/engagement/follow-ups?patientId=${patientSinNada}`,
      headers,
    });
    expect(lista.statusCode).toBe(200);
    expect(lista.json().followUps.map((f: { id: string }) => f.id)).toContain(followUpId);
    expect(lista.json().followUps[0].status).toBe("open");
  });

  it("no se puede cerrar sin resultado, ni cerrar dos veces", async () => {
    const sinResultado = await app.inject({
      method: "POST",
      url: `/v1/engagement/follow-ups/${followUpId}/close`,
      headers,
      payload: {},
    });
    expect(sinResultado.statusCode).toBe(400);

    const cerrado = await app.inject({
      method: "POST",
      url: `/v1/engagement/follow-ups/${followUpId}/close`,
      headers,
      payload: { result: "contactado, pide que lo llamen en enero" },
    });
    expect(cerrado.statusCode, JSON.stringify(cerrado.json())).toBe(200);

    const otraVez = await app.inject({
      method: "POST",
      url: `/v1/engagement/follow-ups/${followUpId}/close`,
      headers,
      payload: { result: "de nuevo" },
    });
    expect(otraVez.statusCode).toBe(409);
  });

  it("se puede consultar el historial por responsable", async () => {
    const lista = await app.inject({
      method: "GET",
      url: `/v1/engagement/follow-ups?responsibleUserId=${responsibleUserId()}`,
      headers,
    });
    expect(lista.json().followUps.map((f: { id: string }) => f.id)).toContain(followUpId);
  });

  it("alerta de inactividad: aparece sin ningún contacto reciente, y desaparece al registrar uno", async () => {
    const sub = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Paciente Inactivo", document: `I${Date.now().toString().slice(-8)}` },
    });
    const patientInactivo = sub.json().patientId;

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query("UPDATE crm.patient SET created_at = now() - interval '90 days' WHERE id = $1", [
        patientInactivo,
      ]),
    );

    const antes = await app.inject({ method: "GET", url: "/v1/engagement/alerts", headers });
    expect(
      antes
        .json()
        .alerts.some(
          (a: { kind: string; patientId: string }) =>
            a.kind === "inactividad" && a.patientId === patientInactivo,
        ),
    ).toBe(true);

    await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers,
      payload: { patientId: patientInactivo, type: "call", responsibleUserId: responsibleUserId() },
    });

    const despues = await app.inject({ method: "GET", url: "/v1/engagement/alerts", headers });
    expect(
      despues
        .json()
        .alerts.some(
          (a: { kind: string; patientId: string }) =>
            a.kind === "inactividad" && a.patientId === patientInactivo,
        ),
    ).toBe(false);
  });

  it("alerta de presupuesto sin seguimiento: aparece y desaparece igual", async () => {
    const quote = await app.inject({
      method: "POST",
      url: "/v1/sales/quotes",
      headers,
      payload: { branchId: BRANCH, patientId: patientConSaldo },
    });
    const quoteId = quote.json().quoteId;

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, (tx) =>
      tx.query("UPDATE sales.quote SET created_at = now() - interval '10 days' WHERE id = $1", [
        quoteId,
      ]),
    );

    const antes = await app.inject({ method: "GET", url: "/v1/engagement/alerts", headers });
    expect(
      antes
        .json()
        .alerts.some(
          (a: { kind: string; patientId: string }) =>
            a.kind === "presupuesto_sin_seguimiento" && a.patientId === patientConSaldo,
        ),
    ).toBe(true);

    await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers,
      payload: {
        patientId: patientConSaldo,
        type: "whatsapp",
        responsibleUserId: responsibleUserId(),
      },
    });

    const despues = await app.inject({ method: "GET", url: "/v1/engagement/alerts", headers });
    expect(
      despues
        .json()
        .alerts.some(
          (a: { kind: string; patientId: string }) =>
            a.kind === "presupuesto_sin_seguimiento" && a.patientId === patientConSaldo,
        ),
    ).toBe(false);
  });

  it("alerta de reclamo abierto: aparece hasta que se cierra", async () => {
    const reclamo = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers,
      payload: {
        patientId: patientVip,
        type: "complaint",
        responsibleUserId: responsibleUserId(),
      },
    });
    const reclamoId = reclamo.json().followUpId;

    const antes = await app.inject({ method: "GET", url: "/v1/engagement/alerts", headers });
    expect(
      antes
        .json()
        .alerts.some(
          (a: { kind: string; patientId: string }) =>
            a.kind === "reclamo_abierto" && a.patientId === patientVip,
        ),
    ).toBe(true);

    await app.inject({
      method: "POST",
      url: `/v1/engagement/follow-ups/${reclamoId}/close`,
      headers,
      payload: { result: "se resolvió, se le devolvió el dinero" },
    });

    const despues = await app.inject({ method: "GET", url: "/v1/engagement/alerts", headers });
    expect(
      despues
        .json()
        .alerts.some(
          (a: { kind: string; patientId: string }) =>
            a.kind === "reclamo_abierto" && a.patientId === patientVip,
        ),
    ).toBe(false);
  });

  it("sin el permiso, seguimientos y alertas se rechazan con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/alerts",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);

    const escritura = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: sinPermiso.headers,
      payload: { patientId: patientVip, type: "call", responsibleUserId: responsibleUserId() },
    });
    expect(escritura.statusCode).toBe(403);
  });
});

describe("campañas (RET-05)", () => {
  let segmentoCampanaId = "";
  let templateCode = "";
  let patientConConsentimiento = "";
  let patientSinConsentimiento = "";
  let campaignId = "";

  beforeAll(async () => {
    templateCode = `campania-prueba-${Date.now()}`;
    await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: templateCode,
        channel: "whatsapp",
        kind: "marketing",
        body: "Hola {{nombre}}, esto es una campaña de prueba.",
      },
    });

    const tag = await app.inject({
      method: "POST",
      url: "/v1/crm/tags",
      headers,
      payload: { name: "CampanaTest", color: "#111111" },
    });
    const tagId = tag.json().tagId;

    const ok = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Paciente Con Consentimiento",
        document: `CC${Date.now().toString().slice(-7)}`,
        phone: "+5491100000001",
      },
    });
    patientConConsentimiento = ok.json().patientId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientConConsentimiento}/tags`,
      headers,
      payload: { tagId },
    });
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientConConsentimiento}/consents`,
      headers,
      payload: { kind: "marketing", granted: true, source: "test" },
    });

    const sin = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Paciente Sin Consentimiento",
        document: `CS${Date.now().toString().slice(-7)}`,
        phone: "+5491100000002",
      },
    });
    patientSinConsentimiento = sin.json().patientId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientSinConsentimiento}/tags`,
      headers,
      payload: { tagId },
    });

    const segmento = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments",
      headers,
      payload: {
        name: "Campaña de prueba",
        criteria: [{ field: "tag", op: "=", value: "CampanaTest" }],
      },
    });
    segmentoCampanaId = segmento.json().segmentId;
  });

  it("crea la campaña en borrador, validando segmento y plantilla", async () => {
    const sinSegmento = await app.inject({
      method: "POST",
      url: "/v1/engagement/campaigns",
      headers,
      payload: {
        name: "x",
        segmentId: "00000000-0000-0000-0000-000000000000",
        channel: "whatsapp",
        templateCode,
      },
    });
    expect(sinSegmento.statusCode).toBe(404);

    const sinPlantilla = await app.inject({
      method: "POST",
      url: "/v1/engagement/campaigns",
      headers,
      payload: {
        name: "x",
        segmentId: segmentoCampanaId,
        channel: "whatsapp",
        templateCode: "no-existe-esta-plantilla",
      },
    });
    expect(sinPlantilla.statusCode).toBe(404);

    const creada = await app.inject({
      method: "POST",
      url: "/v1/engagement/campaigns",
      headers,
      payload: {
        name: "Campaña de prueba",
        segmentId: segmentoCampanaId,
        channel: "whatsapp",
        templateCode,
      },
    });
    expect(creada.statusCode, JSON.stringify(creada.json())).toBe(201);
    campaignId = creada.json().campaignId;

    const lista = await app.inject({ method: "GET", url: "/v1/engagement/campaigns", headers });
    expect(lista.json().campaigns.map((c: { id: string }) => c.id)).toContain(campaignId);
  });

  it("al enviarla, respeta consentimientos: uno se encola, el otro queda suprimido", async () => {
    const enviada = await app.inject({
      method: "POST",
      url: `/v1/engagement/campaigns/${campaignId}/send`,
      headers,
    });
    expect(enviada.statusCode, JSON.stringify(enviada.json())).toBe(200);
    expect(enviada.json()).toEqual({ campaignId, recipients: 2, failed: 0 });

    const metricas = await app.inject({
      method: "GET",
      url: `/v1/engagement/campaigns/${campaignId}/metrics`,
      headers,
    });
    expect(metricas.statusCode, JSON.stringify(metricas.json())).toBe(200);
    const cuerpo = metricas.json();
    expect(cuerpo.recipients).toBe(2);
    expect(cuerpo.byStatus.suppressed).toBe(1);
    expect((cuerpo.byStatus.queued ?? 0) + (cuerpo.byStatus.sent ?? 0)).toBe(1);
  });

  it("no se puede enviar dos veces", async () => {
    const otraVez = await app.inject({
      method: "POST",
      url: `/v1/engagement/campaigns/${campaignId}/send`,
      headers,
    });
    expect(otraVez.statusCode).toBe(409);
  });

  it("sin el permiso, campañas se rechazan con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/campaigns",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);

    const escritura = await app.inject({
      method: "POST",
      url: "/v1/engagement/campaigns",
      headers: sinPermiso.headers,
      payload: {
        name: "x",
        segmentId: segmentoCampanaId,
        channel: "whatsapp",
        templateCode,
      },
    });
    expect(escritura.statusCode).toBe(403);
  });
});

describe("puntos de fidelización (RET-06)", () => {
  let earnRuleId = "";
  let redeemRuleId = "";
  let patientFiel = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Paciente Fiel", document: `F${Date.now().toString().slice(-8)}` },
    });
    patientFiel = paciente.json().patientId;

    const earn = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/rules",
      headers,
      payload: { concept: "compra-mostrador", kind: "earn", points: 10 },
    });
    earnRuleId = earn.json().ruleId;

    const redeem = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/rules",
      headers,
      payload: { concept: "canje-descuento", kind: "redeem", points: 25 },
    });
    redeemRuleId = redeem.json().ruleId;
  });

  it("acumula puntos y el saldo es la suma de los movimientos", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientFiel, ruleId: earnRuleId },
    });
    const segunda = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientFiel, ruleId: earnRuleId },
    });
    expect(segunda.statusCode, JSON.stringify(segunda.json())).toBe(200);
    expect(segunda.json()).toEqual({
      movementId: segunda.json().movementId,
      points: 10,
      balance: 20,
    });

    const saldo = await app.inject({
      method: "GET",
      url: `/v1/engagement/loyalty/patients/${patientFiel}/balance`,
      headers,
    });
    expect(saldo.json()).toEqual({ patientId: patientFiel, balance: 20 });

    const movimientos = await app.inject({
      method: "GET",
      url: `/v1/engagement/loyalty/patients/${patientFiel}/movements`,
      headers,
    });
    expect(movimientos.json().movements).toHaveLength(2);
  });

  it("no se puede canjear más de lo que hay", async () => {
    const insuficiente = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientFiel, ruleId: redeemRuleId },
    });
    expect(insuficiente.statusCode, JSON.stringify(insuficiente.json())).toBe(412);
  });

  it("al acumular lo suficiente, el canje descuenta exactamente los puntos de la regla", async () => {
    for (let i = 0; i < 3; i += 1) {
      await app.inject({
        method: "POST",
        url: "/v1/engagement/loyalty/apply",
        headers,
        payload: { patientId: patientFiel, ruleId: earnRuleId },
      });
    }
    // saldo ahora: 20 + 30 = 50
    const canje = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientFiel, ruleId: redeemRuleId },
    });
    expect(canje.statusCode, JSON.stringify(canje.json())).toBe(200);
    expect(canje.json()).toEqual({ movementId: canje.json().movementId, points: -25, balance: 25 });
  });

  it("una regla fuera de su vigencia no se puede aplicar", async () => {
    const vencida = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/rules",
      headers,
      payload: {
        concept: "promo-vencida",
        kind: "earn",
        points: 5,
        validUntil: new Date(Date.now() - 86_400_000).toISOString(),
      },
    });
    const vencidaId = vencida.json().ruleId;

    const aplicar = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientFiel, ruleId: vencidaId },
    });
    expect(aplicar.statusCode).toBe(412);
  });

  it("sin el permiso, reglas y aplicación se rechazan con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/loyalty/rules",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);

    const escritura = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers: sinPermiso.headers,
      payload: { patientId: patientFiel, ruleId: earnRuleId },
    });
    expect(escritura.statusCode).toBe(403);
  });
});

describe("membresías (RET-07)", () => {
  let bronceId = "";
  let plataId = "";
  let oroId = "";
  let earnGrande = "";
  let redeemGrande = "";
  let patientMiembro = "";

  beforeAll(async () => {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: { fullName: "Paciente Miembro", document: `M${Date.now().toString().slice(-8)}` },
    });
    patientMiembro = paciente.json().patientId;

    const bronce = await app.inject({
      method: "POST",
      url: "/v1/engagement/membership/tiers",
      headers,
      payload: { name: "Bronce", minPoints: 0, benefits: "nada especial" },
    });
    bronceId = bronce.json().tierId;

    const plata = await app.inject({
      method: "POST",
      url: "/v1/engagement/membership/tiers",
      headers,
      payload: { name: "Plata", minPoints: 200, benefits: "10% de descuento" },
    });
    plataId = plata.json().tierId;

    const oro = await app.inject({
      method: "POST",
      url: "/v1/engagement/membership/tiers",
      headers,
      payload: { name: "Oro", minPoints: 500, benefits: "20% de descuento y turno prioritario" },
    });
    oroId = oro.json().tierId;

    const earn = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/rules",
      headers,
      payload: { concept: "compra-grande", kind: "earn", points: 250 },
    });
    earnGrande = earn.json().ruleId;

    const redeem = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/rules",
      headers,
      payload: { concept: "canje-grande", kind: "redeem", points: 450 },
    });
    redeemGrande = redeem.json().ruleId;
  });

  it("sin puntos, al recalcular queda en el nivel de entrada", async () => {
    const recalculo = await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientMiembro}/recalculate`,
      headers,
    });
    expect(recalculo.statusCode, JSON.stringify(recalculo.json())).toBe(200);
    expect(recalculo.json()).toEqual({
      changed: true,
      tierId: bronceId,
      tierName: "Bronce",
      balance: 0,
    });

    const estado = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientMiembro}`,
      headers,
    });
    expect(estado.json()).toEqual({
      patientId: patientMiembro,
      balance: 0,
      tierId: bronceId,
      tierName: "Bronce",
    });
  });

  it("al cruzar un umbral, sube de nivel y queda en el historial", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientMiembro, ruleId: earnGrande },
    }); // saldo: 250

    const recalculo = await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientMiembro}/recalculate`,
      headers,
    });
    expect(recalculo.json()).toEqual({
      changed: true,
      tierId: plataId,
      tierName: "Plata",
      balance: 250,
    });

    const historial = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientMiembro}/history`,
      headers,
    });
    expect(historial.json().history).toHaveLength(2);
    expect(historial.json().history[1]).toMatchObject({
      previousTierId: bronceId,
      newTierId: plataId,
      balanceAtChange: 250,
    });
  });

  it("recalcular sin cruzar ningún umbral no agrega nada al historial", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientMiembro}/recalculate`,
      headers,
    });
    const historial = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientMiembro}/history`,
      headers,
    });
    expect(historial.json().history).toHaveLength(2);
  });

  it("al bajar de nivel, queda una segunda fila de historial, en orden", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientMiembro, ruleId: earnGrande },
    }); // saldo: 250 + 250 = 500

    await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers,
      payload: { patientId: patientMiembro, ruleId: redeemGrande },
    }); // saldo: 500 - 450 = 50

    const recalculo = await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientMiembro}/recalculate`,
      headers,
    });
    expect(recalculo.json()).toEqual({
      changed: true,
      tierId: bronceId,
      tierName: "Bronce",
      balance: 50,
    });

    const historial = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientMiembro}/history`,
      headers,
    });
    expect(historial.json().history).toHaveLength(3);
    expect(historial.json().history[2]).toMatchObject({
      previousTierId: plataId,
      newTierId: bronceId,
    });
  });

  it("lista los niveles activos ordenados por puntos mínimos", async () => {
    const lista = await app.inject({
      method: "GET",
      url: "/v1/engagement/membership/tiers",
      headers,
    });
    const nombres = lista.json().tiers.map((t: { name: string }) => t.name);
    expect(nombres.indexOf("Bronce")).toBeLessThan(nombres.indexOf("Plata"));
    expect(nombres.indexOf("Plata")).toBeLessThan(nombres.indexOf("Oro"));
  });

  it("sin el permiso, niveles y recálculo se rechazan con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/membership/tiers",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);

    const escritura = await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientMiembro}/recalculate`,
      headers: sinPermiso.headers,
    });
    expect(escritura.statusCode).toBe(403);
  });
});

describe("encuestas de satisfacción (RET-08)", () => {
  let serviceId = "";
  let horasDeOffset = 4;

  beforeAll(async () => {
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: {
        code: "eng-survey-serv",
        name: "Tratamiento Encuesta",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    serviceId = servicio.json().serviceId;
  });

  async function crearTurnoAtendido(): Promise<{ appointmentId: string; patientId: string }> {
    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers,
      payload: {
        fullName: "Paciente Encuestado",
        document: `E${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 100)}`,
        phone: "+5491100000099",
      },
    });
    const patientId = paciente.json().patientId;

    // cada turno en su propia hora, lejos de los demás de este describe y del de "primera
    // consulta" del beforeAll general (también a +3h) para no pisarse unos a otros (AGE-03).
    horasDeOffset += 1;
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers,
      payload: {
        branchId: BRANCH,
        patientId,
        serviceId,
        professionalId: PROFESSIONAL,
        startsAt: new Date(Date.now() + horasDeOffset * 3_600_000).toISOString(),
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
    return { appointmentId, patientId };
  }

  it("al atender, genera la encuesta sin mandar mensaje si no existe la plantilla", async () => {
    const { sendSatisfactionSurvey } = await import("@aurea/module-engagement");
    const { appointmentId } = await crearTurnoAtendido();

    const resultado = await sendSatisfactionSurvey({ tenantId: tenantId as never }, appointmentId);
    expect(resultado.surveyId).not.toBeNull();
    expect(resultado.messageSent).toBe(false);

    const encuesta = await app.inject({
      method: "GET",
      url: `/v1/engagement/surveys/appointment/${appointmentId}`,
      headers,
    });
    expect(encuesta.statusCode, JSON.stringify(encuesta.json())).toBe(200);
    expect(encuesta.json()).toMatchObject({ score: null, respondedAt: null });
  });

  it("es idempotente: un segundo intento sobre el mismo turno no duplica nada", async () => {
    const { sendSatisfactionSurvey } = await import("@aurea/module-engagement");
    const { appointmentId } = await crearTurnoAtendido();

    const primera = await sendSatisfactionSurvey({ tenantId: tenantId as never }, appointmentId);
    expect(primera.surveyId).not.toBeNull();

    const segunda = await sendSatisfactionSurvey({ tenantId: tenantId as never }, appointmentId);
    expect(segunda.surveyId).toBeNull();
  });

  it("con la plantilla creada, además encola el mensaje", async () => {
    await app.inject({
      method: "POST",
      url: "/v1/comms/templates",
      headers,
      payload: {
        code: "encuesta-satisfaccion",
        channel: "whatsapp",
        kind: "transactional",
        body: "¿Cómo te fue?",
      },
    });

    const { sendSatisfactionSurvey } = await import("@aurea/module-engagement");
    const { appointmentId } = await crearTurnoAtendido();

    const resultado = await sendSatisfactionSurvey({ tenantId: tenantId as never }, appointmentId);
    expect(resultado.messageSent).toBe(true);
  });

  it("registra la respuesta; responder dos veces da 409; un puntaje inválido da 400", async () => {
    const { sendSatisfactionSurvey } = await import("@aurea/module-engagement");
    const { appointmentId } = await crearTurnoAtendido();
    const { surveyId } = await sendSatisfactionSurvey(
      { tenantId: tenantId as never },
      appointmentId,
    );

    const invalido = await app.inject({
      method: "POST",
      url: `/v1/engagement/surveys/${surveyId}/respond`,
      headers,
      payload: { score: 7 },
    });
    expect(invalido.statusCode).toBe(400);

    const ok = await app.inject({
      method: "POST",
      url: `/v1/engagement/surveys/${surveyId}/respond`,
      headers,
      payload: { score: 5, comment: "Excelente atención" },
    });
    expect(ok.statusCode, JSON.stringify(ok.json())).toBe(200);

    const otraVez = await app.inject({
      method: "POST",
      url: `/v1/engagement/surveys/${surveyId}/respond`,
      headers,
      payload: { score: 4 },
    });
    expect(otraVez.statusCode).toBe(409);
  });

  it("los resultados agregados reflejan las respuestas reales", async () => {
    const resultados = await app.inject({
      method: "GET",
      url: "/v1/engagement/surveys/results",
      headers,
    });
    expect(resultados.statusCode, JSON.stringify(resultados.json())).toBe(200);
    const cuerpo = resultados.json();
    expect(cuerpo.sent).toBeGreaterThanOrEqual(4);
    expect(cuerpo.responded).toBeGreaterThanOrEqual(1);
    expect(cuerpo.averageScore).not.toBeNull();
  });

  it("sin el permiso, se rechaza con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: headers as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/surveys/results",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);
  });
});

describe("tablero de retención (RET-09)", () => {
  // tenant propio: aísla los conteos de este tablero del ruido de las demás describe de este
  // archivo (turnos "atendidos" creados en todo el resto de la suite, en el mismo día).
  const tenantIdTablero = `3e946000-7777-4777-8777-${Date.now().toString().slice(-12)}`;
  let headersTablero: Record<string, string>;
  let branchTablero = "";
  const professionalTablero = "3e946000-8888-4888-8888-394600001472";
  let serviceIdTablero = "";
  const mesActual = new Date().toISOString().slice(0, 7);
  let patientA = "";
  let patientB = "";
  let patientEnRiesgo = "";

  beforeAll(async () => {
    headersTablero = (await crearSesionDePrueba(app, tenantIdTablero)).headers;

    const entidad = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers: headersTablero,
      payload: {
        legalName: "Tablero SRL",
        taxId: `30-${Date.now().toString().slice(-8)}-9`,
        taxCondition: "responsable_inscripto",
      },
    });
    const sucursal = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: headersTablero,
      payload: {
        name: "Sede Tablero",
        legalEntityId: entidad.json().id,
        timeZone: "America/Argentina/Buenos_Aires",
      },
    });
    branchTablero = sucursal.json().id;

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantIdTablero as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1,$2,$3,'Dr. Tablero') ON CONFLICT DO NOTHING`,
        [tenantIdTablero, professionalTablero, branchTablero],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers: headersTablero,
      payload: {
        code: "tab-serv",
        name: "Tratamiento Tablero",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    serviceIdTablero = servicio.json().serviceId;

    async function turnoAtendido(patientId: string, horasDeOffset: number): Promise<void> {
      const turno = await app.inject({
        method: "POST",
        url: "/v1/scheduling/appointments",
        headers: headersTablero,
        payload: {
          branchId: branchTablero,
          patientId,
          serviceId: serviceIdTablero,
          professionalId: professionalTablero,
          startsAt: new Date(Date.now() + horasDeOffset * 3_600_000).toISOString(),
          durationMinutes: 30,
        },
      });
      const appointmentId = turno.json().appointmentId;
      await app.inject({
        method: "POST",
        url: `/v1/scheduling/appointments/${appointmentId}/status`,
        headers: headersTablero,
        payload: { status: "in_room" },
      });
      await app.inject({
        method: "POST",
        url: `/v1/scheduling/appointments/${appointmentId}/status`,
        headers: headersTablero,
        payload: { status: "attended" },
      });
    }

    // paciente A: dos atenciones (su cohorte "vuelve")
    const a = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersTablero,
      payload: { fullName: "Paciente A", document: `TA${Date.now().toString().slice(-6)}` },
    });
    patientA = a.json().patientId;
    await turnoAtendido(patientA, 2);
    await turnoAtendido(patientA, 4);

    // paciente B: una sola atención (su cohorte no vuelve)
    const b = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersTablero,
      payload: { fullName: "Paciente B", document: `TB${Date.now().toString().slice(-6)}` },
    });
    patientB = b.json().patientId;
    await turnoAtendido(patientB, 6);

    // paciente en riesgo: sin contacto ni atención hace 90 días (misma técnica que la alerta de
    // inactividad de RET-04)
    const riesgo = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersTablero,
      payload: { fullName: "Paciente En Riesgo", document: `TR${Date.now().toString().slice(-6)}` },
    });
    patientEnRiesgo = riesgo.json().patientId;
    await withTenantTx({ tenantId: tenantIdTablero as never }, (tx) =>
      tx.query("UPDATE crm.patient SET created_at = now() - interval '90 days' WHERE id = $1", [
        patientEnRiesgo,
      ]),
    );
  });

  it("la recurrencia es exactamente la de reports.retention para el mismo período", async () => {
    const tablero = await app.inject({
      method: "GET",
      url: `/v1/engagement/retention-dashboard?month=${mesActual}`,
      headers: headersTablero,
    });
    expect(tablero.statusCode, JSON.stringify(tablero.json())).toBe(200);

    const reporte = await app.inject({
      method: "GET",
      url: `/v1/reports/retention?month=${mesActual}`,
      headers: headersTablero,
    });
    expect(reporte.statusCode, JSON.stringify(reporte.json())).toBe(200);

    expect(tablero.json().recurrence).toEqual(reporte.json());
  });

  it("la frecuencia de visita cuenta solo turnos atendidos", async () => {
    const tablero = await app.inject({
      method: "GET",
      url: `/v1/engagement/retention-dashboard?month=${mesActual}`,
      headers: headersTablero,
    });
    expect(tablero.json().visitFrequency).toEqual({
      patientsWithVisits: 2,
      totalVisits: 3,
      averageVisitsPerPatient: 1.5,
    });
  });

  it("las cohortes agrupan por el mes de la primera atención real", async () => {
    const tablero = await app.inject({
      method: "GET",
      url: `/v1/engagement/retention-dashboard?month=${mesActual}`,
      headers: headersTablero,
    });
    expect(tablero.json().cohorts).toEqual([
      { cohortMonth: mesActual, cohortSize: 2, returned: 1 },
    ]);
  });

  it("los clientes en riesgo son los de la alerta de inactividad de RET-04", async () => {
    const tablero = await app.inject({
      method: "GET",
      url: `/v1/engagement/retention-dashboard?month=${mesActual}`,
      headers: headersTablero,
    });
    const ids = tablero.json().atRisk.patients.map((p: { patientId: string }) => p.patientId);
    expect(ids).toContain(patientEnRiesgo);
    expect(ids).not.toContain(patientA);
    expect(ids).not.toContain(patientB);
  });

  it("sin el permiso, se rechaza con 403", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantIdTablero, {
      tenantId: tenantIdTablero,
      userId: "",
      token: "",
      headers: headersTablero as {
        "x-tenant-id": string;
        "x-user-id": string;
        authorization: string;
      },
    });

    const lectura = await app.inject({
      method: "GET",
      url: "/v1/engagement/retention-dashboard",
      headers: sinPermiso.headers,
    });
    expect(lectura.statusCode).toBe(403);
  });
});

describe("alcance de cartera en retención y fidelización (HU-097)", () => {
  // tenant propio: aísla el conteo de segmentos, alertas y el tablero de todo el resto de este
  // archivo.
  const tenantIdCartera = `3e946000-9999-4999-8999-${Date.now().toString().slice(-12)}`;
  let headersAdmin: Record<string, string>;
  let headersCartera: Record<string, string>;
  let userIdCartera = "";
  let branchCartera = "";
  const professionalCartera = "3e946000-aaaa-4aaa-8aaa-394600001473";
  let serviceIdCartera = "";
  let patientPropio = "";
  let patientAjeno = "";
  let patientRiesgoPropio = "";
  let patientRiesgoAjeno = "";
  let followUpAjenoId = "";
  let followUpPropioId = "";
  let loyaltyRuleId = "";
  let surveyAjenoId = "";
  let surveyPropioId = "";
  let turnoAjenoId = "";
  let turnoPropioId = "";
  let segmentoId = "";

  beforeAll(async () => {
    headersAdmin = (await crearSesionDePrueba(app, tenantIdCartera)).headers;

    const entidad = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers: headersAdmin,
      payload: {
        legalName: "Cartera Engagement SRL",
        taxId: `30-${Date.now().toString().slice(-8)}-9`,
        taxCondition: "responsable_inscripto",
      },
    });
    const sucursal = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: headersAdmin,
      payload: {
        name: "Sede Cartera Engagement",
        legalEntityId: entidad.json().id,
        timeZone: "America/Argentina/Buenos_Aires",
      },
    });
    branchCartera = sucursal.json().id;

    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantIdCartera as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1,$2,$3,'Dr. Cartera Engagement') ON CONFLICT DO NOTHING`,
        [tenantIdCartera, professionalCartera, branchCartera],
      );
    });

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers: headersAdmin,
      payload: {
        code: "cartera-eng-serv",
        name: "Tratamiento Cartera",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    serviceIdCartera = servicio.json().serviceId;

    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const rep = await crearUsuarioSinPermisos(app, tenantIdCartera, {
      tenantId: tenantIdCartera,
      userId: "",
      token: "",
      headers: headersAdmin as {
        "x-tenant-id": string;
        "x-user-id": string;
        authorization: string;
      },
    });
    headersCartera = rep.headers;
    userIdCartera = rep.userId;

    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers: headersAdmin,
      payload: {
        key: `retencion-cartera-${Date.now()}`,
        name: "Retención con cartera",
        permissions: [
          { permission: "engagement.follow_up.read", scope: "cartera" },
          { permission: "engagement.follow_up.write", scope: "cartera" },
          { permission: "engagement.loyalty.read", scope: "cartera" },
          { permission: "engagement.loyalty.write", scope: "cartera" },
          { permission: "engagement.membership.read", scope: "cartera" },
          { permission: "engagement.membership.write", scope: "cartera" },
          { permission: "engagement.survey.read", scope: "cartera" },
          { permission: "engagement.survey.write", scope: "cartera" },
          { permission: "engagement.segment.read", scope: "cartera" },
          { permission: "engagement.dashboard.read", scope: "cartera" },
        ],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/iam/assignments",
      headers: headersAdmin,
      payload: { userId: userIdCartera, roleId: rol.json().roleId },
    });

    const propio = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersAdmin,
      payload: {
        fullName: "Cliente Propio Cartera",
        document: `CP${Date.now().toString().slice(-6)}`,
      },
    });
    patientPropio = propio.json().patientId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientPropio}/owner`,
      headers: headersAdmin,
      payload: { ownerUserId: userIdCartera },
    });

    const ajeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersAdmin,
      payload: {
        fullName: "Cliente Ajeno Cartera",
        document: `CA${Date.now().toString().slice(-6)}`,
      },
    });
    patientAjeno = ajeno.json().patientId;

    // un seguimiento (tipo "reclamo abierto": también dispara una alerta, RET-04) por cliente
    const seguimientoAjeno = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: headersAdmin,
      payload: {
        patientId: patientAjeno,
        type: "complaint",
        responsibleUserId: headersAdmin["x-user-id"],
      },
    });
    followUpAjenoId = seguimientoAjeno.json().followUpId;
    const seguimientoPropio = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: headersAdmin,
      payload: {
        patientId: patientPropio,
        type: "complaint",
        responsibleUserId: headersAdmin["x-user-id"],
      },
    });
    followUpPropioId = seguimientoPropio.json().followUpId;

    // un segundo reclamo por cliente, dedicado a la prueba de alertas: el de arriba se cierra en
    // la prueba de seguimientos y dejaría de generar alerta.
    await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: headersAdmin,
      payload: {
        patientId: patientAjeno,
        type: "complaint",
        responsibleUserId: headersAdmin["x-user-id"],
      },
    });
    await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: headersAdmin,
      payload: {
        patientId: patientPropio,
        type: "complaint",
        responsibleUserId: headersAdmin["x-user-id"],
      },
    });

    // una regla de puntos (definición, no cambia con el alcance)
    const regla = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/rules",
      headers: headersAdmin,
      payload: { concept: "promo-cartera-097", kind: "earn", points: 50 },
    });
    loyaltyRuleId = regla.json().ruleId;

    // un nivel de membresía alcanzable con los puntos de arriba
    await app.inject({
      method: "POST",
      url: "/v1/engagement/membership/tiers",
      headers: headersAdmin,
      payload: { name: "Bronce Cartera", minPoints: 10 },
    });

    // una etiqueta y un segmento dinámico que atrapa a los dos clientes
    const nombreTag = `cartera-097-${Date.now()}`;
    const tag = await app.inject({
      method: "POST",
      url: "/v1/crm/tags",
      headers: headersAdmin,
      payload: { name: nombreTag, color: "#111111" },
    });
    for (const id of [patientPropio, patientAjeno]) {
      await app.inject({
        method: "POST",
        url: `/v1/crm/patients/${id}/tags`,
        headers: headersAdmin,
        payload: { tagId: tag.json().tagId },
      });
    }
    const segmento = await app.inject({
      method: "POST",
      url: "/v1/engagement/segments",
      headers: headersAdmin,
      payload: {
        name: "Segmento cartera 097",
        criteria: [{ field: "tag", op: "=", value: nombreTag }],
      },
    });
    segmentoId = segmento.json().segmentId;

    // un turno atendido por cliente, para poder generar una encuesta de satisfacción
    async function turnoAtendido(patientId: string): Promise<string> {
      const turno = await app.inject({
        method: "POST",
        url: "/v1/scheduling/appointments",
        headers: headersAdmin,
        payload: {
          branchId: branchCartera,
          patientId,
          serviceId: serviceIdCartera,
          professionalId: professionalCartera,
          startsAt: new Date(
            Date.now() + (patientId === patientAjeno ? 2 : 4) * 3_600_000,
          ).toISOString(),
          durationMinutes: 30,
        },
      });
      const appointmentId = turno.json().appointmentId;
      await app.inject({
        method: "POST",
        url: `/v1/scheduling/appointments/${appointmentId}/status`,
        headers: headersAdmin,
        payload: { status: "in_room" },
      });
      await app.inject({
        method: "POST",
        url: `/v1/scheduling/appointments/${appointmentId}/status`,
        headers: headersAdmin,
        payload: { status: "attended" },
      });
      return appointmentId;
    }
    const { sendSatisfactionSurvey } = await import("@aurea/module-engagement");
    turnoAjenoId = await turnoAtendido(patientAjeno);
    turnoPropioId = await turnoAtendido(patientPropio);
    surveyAjenoId = (
      await sendSatisfactionSurvey({ tenantId: tenantIdCartera as never }, turnoAjenoId)
    ).surveyId as string;
    surveyPropioId = (
      await sendSatisfactionSurvey({ tenantId: tenantIdCartera as never }, turnoPropioId)
    ).surveyId as string;

    // dos clientes "en riesgo" hace rato (sin turno ni seguimiento, a diferencia de los de
    // arriba, que sí tuvieron contacto hoy) — mismo truco que RET-04/RET-09, uno propio y uno
    // ajeno, para probar que el filtro de verdad distingue y no solo da todo vacío.
    const riesgoPropio = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersAdmin,
      payload: {
        fullName: "Riesgo Propio Cartera",
        document: `RP${Date.now().toString().slice(-6)}`,
      },
    });
    patientRiesgoPropio = riesgoPropio.json().patientId;
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${patientRiesgoPropio}/owner`,
      headers: headersAdmin,
      payload: { ownerUserId: userIdCartera },
    });

    const riesgoAjeno = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: headersAdmin,
      payload: {
        fullName: "Riesgo Ajeno Cartera",
        document: `RA${Date.now().toString().slice(-6)}`,
      },
    });
    patientRiesgoAjeno = riesgoAjeno.json().patientId;

    await withTenantTx({ tenantId: tenantIdCartera as never }, (tx) =>
      tx.query(
        "UPDATE crm.patient SET created_at = now() - interval '90 days' WHERE id = ANY($1)",
        [[patientRiesgoPropio, patientRiesgoAjeno]],
      ),
    );
  });

  it("seguimientos: crear, cerrar y listar el de un cliente ajeno se rechaza o lo excluye", async () => {
    const crearAjeno = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: headersCartera,
      payload: {
        patientId: patientAjeno,
        type: "call",
        responsibleUserId: headersAdmin["x-user-id"],
      },
    });
    expect(crearAjeno.statusCode).toBe(404);

    const cerrarAjeno = await app.inject({
      method: "POST",
      url: `/v1/engagement/follow-ups/${followUpAjenoId}/close`,
      headers: headersCartera,
      payload: { result: "no corresponde" },
    });
    expect(cerrarAjeno.statusCode).toBe(404);

    const lista = await app.inject({
      method: "GET",
      url: "/v1/engagement/follow-ups",
      headers: headersCartera,
    });
    const idsListados = (lista.json().followUps as { id: string }[]).map((f) => f.id);
    expect(idsListados).toContain(followUpPropioId);
    expect(idsListados).not.toContain(followUpAjenoId);

    const crearPropio = await app.inject({
      method: "POST",
      url: "/v1/engagement/follow-ups",
      headers: headersCartera,
      payload: {
        patientId: patientPropio,
        type: "call",
        responsibleUserId: headersAdmin["x-user-id"],
      },
    });
    expect(crearPropio.statusCode, JSON.stringify(crearPropio.json())).toBe(201);

    const cerrarPropio = await app.inject({
      method: "POST",
      url: `/v1/engagement/follow-ups/${followUpPropioId}/close`,
      headers: headersCartera,
      payload: { result: "resuelto" },
    });
    expect(cerrarPropio.statusCode, JSON.stringify(cerrarPropio.json())).toBe(200);
  });

  it("alertas: solo aparece el reclamo abierto del cliente propio", async () => {
    const alertas = await app.inject({
      method: "GET",
      url: "/v1/engagement/alerts",
      headers: headersCartera,
    });
    const idsPropios = (alertas.json().alerts as { patientId: string }[]).map((a) => a.patientId);
    expect(idsPropios).toContain(patientPropio);
    expect(idsPropios).not.toContain(patientAjeno);
  });

  it("puntos de fidelización: aplicar, ver saldo y movimientos de un cliente ajeno se rechaza", async () => {
    const aplicarAjeno = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers: headersCartera,
      payload: { patientId: patientAjeno, ruleId: loyaltyRuleId },
    });
    expect(aplicarAjeno.statusCode).toBe(404);

    const saldoAjeno = await app.inject({
      method: "GET",
      url: `/v1/engagement/loyalty/patients/${patientAjeno}/balance`,
      headers: headersCartera,
    });
    expect(saldoAjeno.statusCode).toBe(404);

    const movimientosAjeno = await app.inject({
      method: "GET",
      url: `/v1/engagement/loyalty/patients/${patientAjeno}/movements`,
      headers: headersCartera,
    });
    expect(movimientosAjeno.statusCode).toBe(404);

    const aplicarPropio = await app.inject({
      method: "POST",
      url: "/v1/engagement/loyalty/apply",
      headers: headersCartera,
      payload: { patientId: patientPropio, ruleId: loyaltyRuleId },
    });
    expect(aplicarPropio.statusCode, JSON.stringify(aplicarPropio.json())).toBe(200);

    const saldoPropio = await app.inject({
      method: "GET",
      url: `/v1/engagement/loyalty/patients/${patientPropio}/balance`,
      headers: headersCartera,
    });
    expect(saldoPropio.statusCode).toBe(200);
    expect(saldoPropio.json().balance).toBe(50);

    const movimientosPropio = await app.inject({
      method: "GET",
      url: `/v1/engagement/loyalty/patients/${patientPropio}/movements`,
      headers: headersCartera,
    });
    expect(movimientosPropio.statusCode).toBe(200);
    expect(movimientosPropio.json().movements.length).toBeGreaterThan(0);
  });

  it("membresía: ver y recalcular la de un cliente ajeno se rechaza", async () => {
    const estadoAjeno = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientAjeno}`,
      headers: headersCartera,
    });
    expect(estadoAjeno.statusCode).toBe(404);

    const recalcularAjeno = await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientAjeno}/recalculate`,
      headers: headersCartera,
    });
    expect(recalcularAjeno.statusCode).toBe(404);

    const historialAjeno = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientAjeno}/history`,
      headers: headersCartera,
    });
    expect(historialAjeno.statusCode).toBe(404);

    const estadoPropio = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientPropio}`,
      headers: headersCartera,
    });
    expect(estadoPropio.statusCode, JSON.stringify(estadoPropio.json())).toBe(200);

    const recalcularPropio = await app.inject({
      method: "POST",
      url: `/v1/engagement/membership/patients/${patientPropio}/recalculate`,
      headers: headersCartera,
    });
    expect(recalcularPropio.statusCode, JSON.stringify(recalcularPropio.json())).toBe(200);

    const historialPropio = await app.inject({
      method: "GET",
      url: `/v1/engagement/membership/patients/${patientPropio}/history`,
      headers: headersCartera,
    });
    expect(historialPropio.statusCode).toBe(200);
    expect(historialPropio.json().history.length).toBeGreaterThan(0);
  });

  it("encuestas: ver o responder la de un cliente ajeno se rechaza", async () => {
    const verAjena = await app.inject({
      method: "GET",
      url: `/v1/engagement/surveys/appointment/${turnoAjenoId}`,
      headers: headersCartera,
    });
    expect(verAjena.statusCode).toBe(404);

    const responderAjena = await app.inject({
      method: "POST",
      url: `/v1/engagement/surveys/${surveyAjenoId}/respond`,
      headers: headersCartera,
      payload: { score: 5 },
    });
    expect(responderAjena.statusCode).toBe(404);

    const responderPropia = await app.inject({
      method: "POST",
      url: `/v1/engagement/surveys/${surveyPropioId}/respond`,
      headers: headersCartera,
      payload: { score: 5 },
    });
    expect(responderPropia.statusCode, JSON.stringify(responderPropia.json())).toBe(200);
  });

  it("segmento: los miembros se filtran a los clientes propios, el total también", async () => {
    const miembros = await app.inject({
      method: "GET",
      url: `/v1/engagement/segments/${segmentoId}/members`,
      headers: headersCartera,
    });
    expect(miembros.statusCode, JSON.stringify(miembros.json())).toBe(200);
    const ids = (miembros.json().members as { patientId: string }[]).map((m) => m.patientId);
    expect(ids).toContain(patientPropio);
    expect(ids).not.toContain(patientAjeno);
    expect(miembros.json().total).toBe(1);
  });

  it("tablero de retención: solo la lista de en riesgo se filtra, el resto no cambia", async () => {
    const comoAdmin = await app.inject({
      method: "GET",
      url: "/v1/engagement/retention-dashboard",
      headers: headersAdmin,
    });
    const comoCartera = await app.inject({
      method: "GET",
      url: "/v1/engagement/retention-dashboard",
      headers: headersCartera,
    });
    expect(comoCartera.statusCode, JSON.stringify(comoCartera.json())).toBe(200);
    expect(comoCartera.json().recurrence).toEqual(comoAdmin.json().recurrence);
    expect(comoCartera.json().visitFrequency).toEqual(comoAdmin.json().visitFrequency);
    expect(comoCartera.json().cohorts).toEqual(comoAdmin.json().cohorts);

    const idsEnRiesgoCartera = (comoCartera.json().atRisk.patients as { patientId: string }[]).map(
      (p) => p.patientId,
    );
    expect(idsEnRiesgoCartera).toContain(patientRiesgoPropio);
    expect(idsEnRiesgoCartera).not.toContain(patientRiesgoAjeno);

    const idsEnRiesgoAdmin = (comoAdmin.json().atRisk.patients as { patientId: string }[]).map(
      (p) => p.patientId,
    );
    expect(idsEnRiesgoAdmin).toContain(patientRiesgoPropio);
    expect(idsEnRiesgoAdmin).toContain(patientRiesgoAjeno);
  });

  it("definiciones y agregados no cambian con el alcance de cartera", async () => {
    const reglas = await app.inject({
      method: "GET",
      url: "/v1/engagement/loyalty/rules",
      headers: headersCartera,
    });
    expect(reglas.statusCode).toBe(200);

    const niveles = await app.inject({
      method: "GET",
      url: "/v1/engagement/membership/tiers",
      headers: headersCartera,
    });
    expect(niveles.statusCode).toBe(200);

    const resultados = await app.inject({
      method: "GET",
      url: "/v1/engagement/surveys/results",
      headers: headersCartera,
    });
    expect(resultados.statusCode).toBe(200);
  });
});
