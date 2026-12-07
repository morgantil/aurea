/**
 * Pruebas de aceptación de fichas clínicas: firma inmutable, enmienda versionada y acceso auditado.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `4ec0d500-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let userId: string;
let headers: Record<string, string>;
const BRANCH = "aaaaaaaa-0000-4000-8000-00000000000a";
const PROFESSIONAL = "4ec0d500-3333-4333-8333-4ec0d5004ec0";

let patientId = "";
let templateId = "";
let recordId = "";

beforeAll(async () => {
  await app.ready();
  const sesion = await crearSesionDePrueba(app, tenantId);
  userId = sesion.userId;
  headers = sesion.headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Ficha Prueba", document: `R${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("fichas", () => {
  it("crea una plantilla con campos obligatorios", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/records/templates",
      headers,
      payload: {
        code: "evolucion",
        name: "Evolución",
        fields: [
          { key: "motivo", label: "Motivo", type: "text", required: true },
          { key: "alergias", label: "Alergias", type: "text", required: true },
          { key: "notas", label: "Notas", type: "text", required: false },
        ],
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    templateId = response.json().templateId;
  });

  it("rechaza una ficha sin los campos obligatorios", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId,
        branchId: BRANCH,
        templateId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control" },
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toMatch(/obligatorios/);
  });

  it("crea la ficha completa", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId,
        branchId: BRANCH,
        templateId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control", alergias: "ninguna" },
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    recordId = response.json().recordId;
  });

  it("firma la ficha y la congela", async () => {
    const firma = await app.inject({
      method: "POST",
      url: `/v1/records/${recordId}/sign`,
      headers,
    });
    expect(firma.statusCode, JSON.stringify(firma.json())).toBe(200);

    const edicion = await app.inject({
      method: "PUT",
      url: `/v1/records/${recordId}`,
      headers,
      payload: { content: { motivo: "cambiado", alergias: "ninguna" } },
    });
    expect(edicion.statusCode).toBe(412);
  });

  it("la base también impide editar el contenido firmado", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const error = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      try {
        await tx.query(
          'UPDATE records.record SET content = \'{"motivo":"otro"}\'::jsonb WHERE id = $1',
          [recordId],
        );
        return null;
      } catch (caught) {
        return caught as Error;
      }
    });
    expect(error, "el disparador debe rechazar la edición").not.toBeNull();
  });

  it("enmienda con una versión nueva sin tocar la anterior", async () => {
    const enmienda = await app.inject({
      method: "POST",
      url: `/v1/records/${recordId}/amend`,
      headers,
      payload: {
        content: { motivo: "control", alergias: "penicilina" },
        reason: "la paciente informó una alergia nueva",
      },
    });
    expect(enmienda.statusCode, JSON.stringify(enmienda.json())).toBe(201);
    expect(enmienda.json().versionNumber).toBe(2);

    const historia = await app.inject({
      method: "GET",
      url: `/v1/records/${enmienda.json().recordId}/history`,
      headers,
    });
    expect(historia.json().versions.length).toBeGreaterThan(0);
  });

  it("abrir la ficha deja registro del acceso", async () => {
    const apertura = await app.inject({
      method: "GET",
      url: `/v1/records/${recordId}?sameBranch=true`,
      headers,
    });
    expect(apertura.statusCode, JSON.stringify(apertura.json())).toBe(200);
    expect(apertura.json().breakGlass).toBe(false);

    const rastro = await app.inject({
      method: "GET",
      url: `/v1/records/patients/${patientId}/access`,
      headers,
    });
    expect(rastro.json().accesses.length).toBeGreaterThan(0);
    expect(rastro.json().accesses[0]).toMatchObject({ user_id: userId, action: "view" });
  });

  it("sin turno ni sucursal, el acceso exige motivo y queda marcado", async () => {
    const sinMotivo = await app.inject({
      method: "GET",
      url: `/v1/records/${recordId}`,
      headers,
    });
    expect(sinMotivo.statusCode).toBe(403);

    const conMotivo = await app.inject({
      method: "GET",
      url: `/v1/records/${recordId}?reason=${encodeURIComponent("la paciente llegó a urgencias por una reacción")}`,
      headers,
    });
    expect(conMotivo.statusCode).toBe(200);
    expect(conMotivo.json().breakGlass).toBe(true);
  });
});

describe("alcance de cartera en fichas clínicas (HU-095)", () => {
  it("con alcance de cartera, no puede crear, firmar, enmendar ni leer la ficha de un cliente ajeno", async () => {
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
        key: `profesional-${Date.now()}`,
        name: "Profesional con cartera",
        permissions: [
          { permission: "records.record.write", scope: "cartera" },
          { permission: "records.record.sign", scope: "cartera" },
          { permission: "records.record.amend", scope: "cartera" },
          { permission: "records.record.read", scope: "cartera" },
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
      payload: { fullName: "Cliente Ajeno Fichas" },
    });
    const ajenoId = ajeno.json().patientId;

    const intentoCrear = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers: rep.headers,
      payload: {
        patientId: ajenoId,
        branchId: BRANCH,
        templateId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control", alergias: "ninguna" },
      },
    });
    expect(intentoCrear.statusCode).toBe(404);

    // una ficha de otro cliente, creada por el admin, tampoco se puede editar/firmar/leer
    const fichaAjena = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId: ajenoId,
        branchId: BRANCH,
        templateId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control", alergias: "ninguna" },
      },
    });
    const fichaAjenaId = fichaAjena.json().recordId;

    const intentoEditar = await app.inject({
      method: "PUT",
      url: `/v1/records/${fichaAjenaId}`,
      headers: rep.headers,
      payload: { content: { motivo: "control", alergias: "ninguna", notas: "cambio" } },
    });
    expect(intentoEditar.statusCode).toBe(404);

    const intentoLeer = await app.inject({
      method: "GET",
      url: `/v1/records/${fichaAjenaId}?sameBranch=true`,
      headers: rep.headers,
    });
    expect(intentoLeer.statusCode).toBe(404);

    const intentoFirmar = await app.inject({
      method: "POST",
      url: `/v1/records/${fichaAjenaId}/sign`,
      headers: rep.headers,
    });
    expect(intentoFirmar.statusCode).toBe(404);

    // asignado como propio, sí puede
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers: rep.headers,
      payload: {
        patientId: ajenoId,
        branchId: BRANCH,
        templateId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control", alergias: "ninguna" },
      },
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(201);
  });
});
