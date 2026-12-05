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
