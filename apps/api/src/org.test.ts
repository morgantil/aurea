/**
 * Pruebas de aceptación del paso 0.6, contra la base local.
 *
 * Verifican la jerarquía negocio → entidad legal → sucursal y la resolución de configuración
 * en los tres niveles, mostrando el origen del valor.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

process.env.PLATFORM_DEV_TOKEN = "token-de-prueba-1234";

const app = buildServer();
// antes era un UUID fijo; con el guardián de sesión el primer usuario del tenant se crea sin
// sesión (bootstrap), y un tenant fijo reutilizado entre corridas ya no sería "el primero".
const tenantId = `33333333-3333-4333-8333-${Date.now().toString().slice(-12)}`;
let auth: Record<string, string>;

let branchId = "";
const settingKey = `agenda.slot_minutes.${Date.now()}`;
let legalEntityId = "";

beforeAll(async () => {
  await app.ready();
  auth = (await crearSesionDePrueba(app, tenantId)).headers;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("organización", () => {
  it("exige contexto de desarrollo", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/org/branches" });
    expect(response.statusCode).toBe(401);
  });

  it("crea una entidad legal", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers: auth,
      payload: {
        legalName: "Estética Demo SRL",
        taxId: "30-71234567-8",
        taxCondition: "responsable_inscripto",
      },
    });
    expect(response.statusCode).toBe(201);
    legalEntityId = response.json().id;
    expect(legalEntityId).toBeTruthy();
  });

  it("rechaza una entidad legal incompleta", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/org/legal-entities",
      headers: auth,
      payload: { legalName: "Solo nombre" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("crea una sucursal asociada", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: auth,
      payload: {
        name: "Sede Centro",
        legalEntityId,
        timeZone: "America/Argentina/Buenos_Aires",
        fiscalPoint: "0001",
      },
    });
    expect(response.statusCode).toBe(201);
    branchId = response.json().id;
  });

  it("rechaza una sucursal sin entidad legal vigente", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: auth,
      payload: {
        name: "Sede Fantasma",
        legalEntityId: "99999999-9999-4999-8999-999999999999",
        timeZone: "America/Argentina/Buenos_Aires",
      },
    });
    expect(response.statusCode).toBe(404);
  });

  it("rechaza una zona horaria inválida", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: auth,
      payload: { name: "Sede", legalEntityId, timeZone: "UTC-3" },
    });
    expect(response.statusCode).toBe(400);
  });

  it("lista sucursales con su entidad legal", async () => {
    const response = await app.inject({ method: "GET", url: "/v1/org/branches", headers: auth });
    expect(response.statusCode).toBe(200);
    const branches = response.json().branches;
    expect(
      branches.some((b: { id: string; legal_name: string }) => b.id === branchId && b.legal_name),
    ).toBe(true);
  });

  it("resuelve la configuración en los tres niveles e informa el origen", async () => {
    // plataforma
    await app.inject({
      method: "PUT",
      url: "/v1/org/settings",
      headers: auth,
      payload: { key: settingKey, value: 30, scopeType: "platform" },
    });
    let response = await app.inject({
      method: "GET",
      url: `/v1/org/settings?keys=${settingKey}&branchId=${branchId}`,
      headers: auth,
    });
    expect(response.json().settings[0]).toMatchObject({ value: 30, source: "platform" });

    // negocio gana sobre plataforma
    await app.inject({
      method: "PUT",
      url: "/v1/org/settings",
      headers: auth,
      payload: { key: settingKey, value: 15, scopeType: "tenant" },
    });
    response = await app.inject({
      method: "GET",
      url: `/v1/org/settings?keys=${settingKey}&branchId=${branchId}`,
      headers: auth,
    });
    expect(response.json().settings[0]).toMatchObject({ value: 15, source: "tenant" });

    // sucursal gana sobre todo
    await app.inject({
      method: "PUT",
      url: "/v1/org/settings",
      headers: auth,
      payload: { key: settingKey, value: 10, scopeType: "branch", scopeId: branchId },
    });
    response = await app.inject({
      method: "GET",
      url: `/v1/org/settings?keys=${settingKey}&branchId=${branchId}`,
      headers: auth,
    });
    expect(response.json().settings[0]).toMatchObject({ value: 10, source: "branch" });
  });

  describe("país y moneda del negocio (HU-127)", () => {
    it("rechaza un valor no soportado para org.country o finance.currency", async () => {
      const pais = await app.inject({
        method: "PUT",
        url: "/v1/org/settings",
        headers: auth,
        payload: { key: "org.country", value: "MX", scopeType: "tenant" },
      });
      expect(pais.statusCode).toBe(400);

      const moneda = await app.inject({
        method: "PUT",
        url: "/v1/org/settings",
        headers: auth,
        payload: { key: "finance.currency", value: "USD", scopeType: "tenant" },
      });
      expect(moneda.statusCode).toBe(400);
    });

    it("acepta el único valor soportado hoy y lo deja con origen 'tenant'", async () => {
      await app.inject({
        method: "PUT",
        url: "/v1/org/settings",
        headers: auth,
        payload: { key: "finance.currency", value: "ARS", scopeType: "tenant" },
      });
      const response = await app.inject({
        method: "GET",
        url: "/v1/org/settings?keys=finance.currency",
        headers: auth,
      });
      expect(response.json().settings[0]).toMatchObject({ value: "ARS", source: "tenant" });
    });

    it("sin moneda configurada, un servicio del catálogo igual se crea en ARS", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/catalog/services",
        headers: auth,
        payload: {
          code: "sin-moneda-config",
          name: "Sin moneda config",
          durationMinutes: 30,
          price: "100.00",
        },
      });
      expect(response.statusCode).toBe(201);
    });
  });

  it("devuelve terminología del negocio y del núcleo", async () => {
    await app.inject({
      method: "PUT",
      url: "/v1/org/terminology",
      headers: auth,
      payload: { values: { "party.singular": "Paciente" } },
    });
    const response = await app.inject({
      method: "GET",
      url: "/v1/org/terminology?keys=party.singular,appointment.singular",
      headers: auth,
    });
    expect(response.json().terminology).toEqual({
      "party.singular": "Paciente",
      "appointment.singular": "Turno",
    });
  });

  it("desactiva una sucursal sin borrarla", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/v1/org/branches/${branchId}`,
      headers: auth,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ active: false, deleted: false });
  });
});

describe("no se desactiva una sucursal con turnos futuros (ORG-02, HU-124)", () => {
  let sedeConTurno = "";
  let appointmentId = "";

  beforeAll(async () => {
    const sede = await app.inject({
      method: "POST",
      url: "/v1/org/branches",
      headers: auth,
      payload: {
        name: "Sede con turno",
        legalEntityId,
        timeZone: "America/Argentina/Buenos_Aires",
      },
    });
    sedeConTurno = sede.json().id;

    const paciente = await app.inject({
      method: "POST",
      url: "/v1/crm/patients",
      headers: auth,
      payload: { fullName: "Paciente HU-124", document: `H${Date.now().toString().slice(-8)}` },
    });
    const patientId = paciente.json().patientId;

    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers: auth,
      payload: {
        code: `hu124-${Date.now()}`,
        name: "Consulta HU-124",
        durationMinutes: 30,
        price: "100.00",
      },
    });
    const serviceId = servicio.json().serviceId;

    const { withTenantTx } = await import("@aurea/db");
    const professionalId = "a9e9da00-7777-4777-8777-a9e9da00a9e9";
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Profesional HU-124')`,
        [tenantId, professionalId, sedeConTurno],
      );
    });

    const manana = new Date(Date.now() + 86_400_000).toISOString();
    const turno = await app.inject({
      method: "POST",
      url: "/v1/scheduling/appointments",
      headers: auth,
      payload: {
        branchId: sedeConTurno,
        patientId,
        serviceId,
        professionalId,
        startsAt: manana,
        durationMinutes: 30,
      },
    });
    appointmentId = turno.json().appointmentId;
  });

  it("rechaza desactivar con un turno futuro agendado", async () => {
    const response = await app.inject({
      method: "DELETE",
      url: `/v1/org/branches/${sedeConTurno}`,
      headers: auth,
    });
    expect(response.statusCode).toBe(412);
  });

  it("al cancelar el turno, la sucursal se puede desactivar", async () => {
    await app.inject({
      method: "POST",
      url: `/v1/scheduling/appointments/${appointmentId}/status`,
      headers: auth,
      payload: { status: "cancelled" },
    });
    const response = await app.inject({
      method: "DELETE",
      url: `/v1/org/branches/${sedeConTurno}`,
      headers: auth,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ active: false, deleted: false });
  });
});

describe("numeraciones (ORG-09, HU-086)", () => {
  // Sin ruta HTTP propia todavía: `nextSequenceValue` es de uso interno entre módulos (el primer
  // consumidor real es `finance`, ver `collections.test.ts`), así que se prueba importándolo
  // directo, mismo patrón que ya usa `collections.test.ts` para abrir una transacción sin pasar
  // por una ruta.
  const SEQ_BRANCH = "0197a000-3333-4333-8333-000000000003";

  it("entrega valores consecutivos sin huecos para la misma clave", async () => {
    const { nextSequenceValue } = await import("@aurea/module-org");
    const context = { tenantId: tenantId as never };

    const primero = await nextSequenceValue(context, {
      branchId: SEQ_BRANCH,
      key: "test.secuencia",
    });
    const segundo = await nextSequenceValue(context, {
      branchId: SEQ_BRANCH,
      key: "test.secuencia",
    });
    const tercero = await nextSequenceValue(context, {
      branchId: SEQ_BRANCH,
      key: "test.secuencia",
    });

    expect(segundo).toBe(primero + 1n);
    expect(tercero).toBe(segundo + 1n);
  });

  it("dos pedidos simultáneos para la misma clave no repiten número", async () => {
    const { nextSequenceValue } = await import("@aurea/module-org");
    const context = { tenantId: tenantId as never };

    const [a, b, c, d] = await Promise.all([
      nextSequenceValue(context, { branchId: SEQ_BRANCH, key: "test.concurrencia" }),
      nextSequenceValue(context, { branchId: SEQ_BRANCH, key: "test.concurrencia" }),
      nextSequenceValue(context, { branchId: SEQ_BRANCH, key: "test.concurrencia" }),
      nextSequenceValue(context, { branchId: SEQ_BRANCH, key: "test.concurrencia" }),
    ]);

    const valores = [a, b, c, d];
    expect(new Set(valores.map(String)).size).toBe(4);
  });

  it("una clave distinta o una sucursal distinta no comparte contador", async () => {
    const { nextSequenceValue } = await import("@aurea/module-org");
    const context = { tenantId: tenantId as never };

    const otraClave = await nextSequenceValue(context, {
      branchId: SEQ_BRANCH,
      key: "test.secuencia.otra",
    });
    expect(otraClave).toBe(1n);

    const otraSucursal = await nextSequenceValue(context, {
      branchId: "0197a000-4444-4444-8444-000000000004",
      key: "test.secuencia",
    });
    expect(otraSucursal).toBe(1n);
  });
});

describe("feriados del negocio (ORG-03)", () => {
  it("crea un feriado y aparece en el listado del año", async () => {
    const dia = "2027-05-01";
    const alta = await app.inject({
      method: "POST",
      url: "/v1/org/holidays",
      headers: auth,
      payload: { day: dia, name: "Día del Trabajador" },
    });
    expect(alta.statusCode, JSON.stringify(alta.json())).toBe(201);
    const holidayId = alta.json().id;

    const listado = await app.inject({
      method: "GET",
      url: "/v1/org/holidays?year=2027",
      headers: auth,
    });
    expect(listado.statusCode).toBe(200);
    const fila = (
      listado.json().holidays as { id: string; day: string; name: string; country: string }[]
    ).find((h) => h.id === holidayId);
    expect(fila).toMatchObject({ day: dia, name: "Día del Trabajador", country: "AR" });
  });

  it("rechaza sin permiso y sin fecha o nombre válidos", async () => {
    const { crearUsuarioSinPermisos } = await import("./test-helpers.ts");
    const sinPermiso = await crearUsuarioSinPermisos(app, tenantId, {
      tenantId,
      userId: "",
      token: "",
      headers: auth as { "x-tenant-id": string; "x-user-id": string; authorization: string },
    });
    const sinRol = await app.inject({
      method: "POST",
      url: "/v1/org/holidays",
      headers: sinPermiso.headers,
      payload: { day: "2027-01-01", name: "Año Nuevo" },
    });
    expect(sinRol.statusCode).toBe(403);

    const sinNombre = await app.inject({
      method: "POST",
      url: "/v1/org/holidays",
      headers: auth,
      payload: { day: "2027-01-01" },
    });
    expect(sinNombre.statusCode).toBe(400);
  });

  it("se puede borrar", async () => {
    const alta = await app.inject({
      method: "POST",
      url: "/v1/org/holidays",
      headers: auth,
      payload: { day: "2027-06-20", name: "Feriado a borrar" },
    });
    const holidayId = alta.json().id;

    const borrado = await app.inject({
      method: "DELETE",
      url: `/v1/org/holidays/${holidayId}`,
      headers: auth,
    });
    expect(borrado.statusCode).toBe(204);

    const listado = await app.inject({
      method: "GET",
      url: "/v1/org/holidays?year=2027",
      headers: auth,
    });
    const fila = (listado.json().holidays as { id: string }[]).find((h) => h.id === holidayId);
    expect(fila).toBeUndefined();
  });
});
