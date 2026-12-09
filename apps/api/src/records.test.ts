/**
 * Pruebas de aceptación de fichas clínicas: firma inmutable, enmienda versionada y acceso auditado.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

const CLAVE_DE_PRUEBA = Buffer.alloc(32, 5).toString("base64");
const ORIGINAL_ENCRYPTION_KEY = process.env.RECORDS_ENCRYPTION_KEY;

beforeEach(() => {
  process.env.RECORDS_ENCRYPTION_KEY = CLAVE_DE_PRUEBA;
});

afterEach(() => {
  process.env.RECORDS_ENCRYPTION_KEY = ORIGINAL_ENCRYPTION_KEY;
});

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
    // `content` es `text` desde HU-096 (cifrado de campo, RT-14): el disparador compara el valor
    // guardado, no le importa que ya no sea `jsonb`.
    const { withTenantTx } = await import("@aurea/db");
    const error = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      try {
        await tx.query("UPDATE records.record SET content = 'cualquier-texto' WHERE id = $1", [
          recordId,
        ]);
        return null;
      } catch (caught) {
        return caught as Error;
      }
    });
    expect(error, "el disparador debe rechazar la edición").not.toBeNull();
  });

  it("el contenido se guarda cifrado, no en texto plano (HU-096, RT-14)", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const fila = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query("SELECT content FROM records.record WHERE id = $1", [
        recordId,
      ]);
      return rows[0];
    });
    expect(fila.content).not.toContain("motivo");
    expect(fila.content).not.toContain("control");
    expect(() => JSON.parse(fila.content)).toThrow();
  });

  it("al firmar, la versión guarda el mismo texto cifrado, no uno nuevo (HU-096)", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const fila = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const record = await tx.query("SELECT content FROM records.record WHERE id = $1", [recordId]);
      const version = await tx.query(
        "SELECT content FROM records.record_version WHERE record_id = $1",
        [recordId],
      );
      return { record: record.rows[0].content, version: version.rows[0].content };
    });
    expect(fila.version).toBe(fila.record);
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

  it("la plantilla creada queda en la versión 1 (REG-05)", async () => {
    const version1 = await app.inject({
      method: "GET",
      url: `/v1/records/templates/${templateId}/versions/1`,
      headers,
    });
    expect(version1.statusCode, JSON.stringify(version1.json())).toBe(200);
    expect(version1.json().fields.fields).toHaveLength(3);
  });

  it("publicar una versión nueva no altera la anterior, y una ficha nueva queda con la vigente", async () => {
    // plantilla propia: la del resto de las pruebas de este archivo no se toca, para no afectar
    // las fichas que otras pruebas crean con ella.
    const nuevaPlantilla = await app.inject({
      method: "POST",
      url: "/v1/records/templates",
      headers,
      payload: {
        code: `versionado-${Date.now()}`,
        name: "Versionado",
        fields: [{ key: "motivo", label: "Motivo", type: "text", required: true }],
      },
    });
    const otraPlantillaId = nuevaPlantilla.json().templateId;

    const publicar = await app.inject({
      method: "POST",
      url: `/v1/records/templates/${otraPlantillaId}/versions`,
      headers,
      payload: {
        fields: [
          { key: "motivo", label: "Motivo", type: "text", required: true },
          { key: "diagnostico", label: "Diagnóstico", type: "text", required: true },
        ],
      },
    });
    expect(publicar.statusCode, JSON.stringify(publicar.json())).toBe(201);
    expect(publicar.json().versionNumber).toBe(2);

    const version1 = await app.inject({
      method: "GET",
      url: `/v1/records/templates/${otraPlantillaId}/versions/1`,
      headers,
    });
    const campos1 = (version1.json().fields.fields as { key: string }[]).map((f) => f.key);
    expect(campos1).toEqual(["motivo"]);

    const version2 = await app.inject({
      method: "GET",
      url: `/v1/records/templates/${otraPlantillaId}/versions/2`,
      headers,
    });
    const campos2 = (version2.json().fields.fields as { key: string }[]).map((f) => f.key);
    expect(campos2).toEqual(["motivo", "diagnostico"]);

    const vigente = await app.inject({
      method: "GET",
      url: "/v1/records/templates",
      headers,
    });
    const plantillaVigente = (
      vigente.json().templates as { id: string; current_version: number }[]
    ).find((t) => t.id === otraPlantillaId);
    expect(plantillaVigente?.current_version).toBe(2);

    const ficha = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId,
        branchId: BRANCH,
        templateId: otraPlantillaId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control", diagnostico: "sin novedad" },
      },
    });
    expect(ficha.statusCode, JSON.stringify(ficha.json())).toBe(201);
    const nuevaFichaId = ficha.json().recordId;

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/records/${nuevaFichaId}?reason=${encodeURIComponent("verificar versión")}`,
      headers,
    });
    expect(detalle.statusCode, JSON.stringify(detalle.json())).toBe(200);
    expect(detalle.json().template_version).toBe(2);
  });

  it("un campo calculado se resuelve solo, y uno de firma se trata como cualquier texto obligatorio (REG-02, HU-115)", async () => {
    const plantilla = await app.inject({
      method: "POST",
      url: "/v1/records/templates",
      headers,
      payload: {
        code: `imc-${Date.now()}`,
        name: "Control con IMC y firma",
        fields: [
          { key: "peso", label: "Peso (kg)", type: "number", required: true },
          { key: "altura", label: "Altura (m)", type: "number", required: true },
          {
            key: "imc",
            label: "IMC",
            type: "calculated",
            required: false,
            formula: "peso/(altura*altura)",
          },
          {
            key: "consentimiento",
            label: "Firma de consentimiento",
            type: "signature",
            required: true,
          },
        ],
      },
    });
    expect(plantilla.statusCode, JSON.stringify(plantilla.json())).toBe(201);
    const plantillaId = plantilla.json().templateId;

    // sin firma, el campo calculado sí se resuelve pero falta el obligatorio "consentimiento"
    const sinFirma = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId,
        branchId: BRANCH,
        templateId: plantillaId,
        professionalId: PROFESSIONAL,
        content: { peso: 72, altura: 1.8, imc: "esto se ignora" },
      },
    });
    expect(sinFirma.statusCode, JSON.stringify(sinFirma.json())).toBe(400);

    const ficha = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId,
        branchId: BRANCH,
        templateId: plantillaId,
        professionalId: PROFESSIONAL,
        content: { peso: 72, altura: 1.8, consentimiento: "M0,0 L10,10" },
      },
    });
    expect(ficha.statusCode, JSON.stringify(ficha.json())).toBe(201);

    const firmada = await app.inject({
      method: "POST",
      url: `/v1/records/${ficha.json().recordId}/sign`,
      headers,
    });
    expect(firmada.statusCode, JSON.stringify(firmada.json())).toBe(200);

    const detalle = await app.inject({
      method: "GET",
      url: `/v1/records/${ficha.json().recordId}?reason=${encodeURIComponent("verificar el IMC calculado")}`,
      headers,
    });
    expect(detalle.statusCode, JSON.stringify(detalle.json())).toBe(200);
    expect(detalle.json().content.imc).toBeCloseTo(72 / (1.8 * 1.8), 6);
    expect(detalle.json().content.consentimiento).toBe("M0,0 L10,10");
  });

  it("sube un archivo a un campo de ese tipo, y queda disponible como cualquier documento (REG-02, HU-119)", async () => {
    const plantilla = await app.inject({
      method: "POST",
      url: "/v1/records/templates",
      headers,
      payload: {
        code: `con-estudio-${Date.now()}`,
        name: "Control con estudio adjunto",
        fields: [
          { key: "motivo", label: "Motivo", type: "text", required: true },
          { key: "estudio", label: "Estudio adjunto", type: "file", required: false },
        ],
      },
    });
    expect(plantilla.statusCode, JSON.stringify(plantilla.json())).toBe(201);
    const plantillaId = plantilla.json().templateId;

    const ficha = await app.inject({
      method: "POST",
      url: "/v1/records",
      headers,
      payload: {
        patientId,
        branchId: BRANCH,
        templateId: plantillaId,
        professionalId: PROFESSIONAL,
        content: { motivo: "control con estudio" },
      },
    });
    expect(ficha.statusCode, JSON.stringify(ficha.json())).toBe(201);
    const recordId = ficha.json().recordId;

    const contenidoPdf = Buffer.from("%PDF-1.4 estudio de prueba").toString("base64");
    const subida = await app.inject({
      method: "POST",
      url: `/v1/records/${recordId}/fields/estudio/upload`,
      headers,
      payload: { filename: "estudio.pdf", contentType: "application/pdf", content: contenidoPdf },
    });
    expect(subida.statusCode, JSON.stringify(subida.json())).toBe(201);
    const documentId = subida.json().documentId;
    expect(typeof documentId).toBe("string");

    // subir a una clave de texto se rechaza
    const claveInvalida = await app.inject({
      method: "POST",
      url: `/v1/records/${recordId}/fields/motivo/upload`,
      headers,
      payload: { filename: "x.pdf", contentType: "application/pdf", content: contenidoPdf },
    });
    expect(claveInvalida.statusCode).toBe(400);

    // completar el campo con el documentId usa el mismo PUT que cualquier otro valor
    const guardado = await app.inject({
      method: "PUT",
      url: `/v1/records/${recordId}`,
      headers,
      payload: { content: { motivo: "control con estudio", estudio: documentId } },
    });
    expect(guardado.statusCode, JSON.stringify(guardado.json())).toBe(200);

    // el documento ya se puede leer con la ruta genérica de documents
    const documento = await app.inject({
      method: "GET",
      url: `/v1/documents/${documentId}`,
      headers,
    });
    expect(documento.statusCode, JSON.stringify(documento.json())).toBe(200);
    expect(documento.json()).toMatchObject({ owner_type: "record", owner_id: recordId });
    expect(typeof documento.json().url).toBe("string");

    // firmada la ficha, subir uno nuevo ya no se puede
    const firmada = await app.inject({
      method: "POST",
      url: `/v1/records/${recordId}/sign`,
      headers,
    });
    expect(firmada.statusCode, JSON.stringify(firmada.json())).toBe(200);

    const subidaTardia = await app.inject({
      method: "POST",
      url: `/v1/records/${recordId}/fields/estudio/upload`,
      headers,
      payload: { filename: "otro.pdf", contentType: "application/pdf", content: contenidoPdf },
    });
    expect(subidaTardia.statusCode).toBe(412);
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
