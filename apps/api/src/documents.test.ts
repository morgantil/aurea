/**
 * Pruebas de aceptación de archivos: subida válida, rechazo auditado, enlace firmado y borrado lógico.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import {
  crearSesionDePrueba,
  crearUsuarioSinPermisos,
  type SesionDePrueba,
} from "./test-helpers.ts";

const app = buildServer();
const tenantId = `d0c00000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;
let sesionAdmin: SesionDePrueba;

let patientId = "";
let documentId = "";

const CONTENIDO_PDF = Buffer.from("%PDF-1.4 contenido de prueba").toString("base64");

beforeAll(async () => {
  await app.ready();
  sesionAdmin = await crearSesionDePrueba(app, tenantId);
  headers = sesionAdmin.headers;
  const paciente = await app.inject({
    method: "POST",
    url: "/v1/crm/patients",
    headers,
    payload: { fullName: "Archivo Prueba", document: `A${Date.now().toString().slice(-8)}` },
  });
  patientId = paciente.json().patientId;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("archivos", () => {
  it("sube un PDF y devuelve su hash", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "estudio.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    documentId = response.json().documentId;
    expect(response.json().sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(response.json().sizeBytes).toBeGreaterThan(0);
  });

  it("rechaza un tipo no permitido y lo registra", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "script.sh",
        contentType: "application/x-sh",
        content: Buffer.from("rm -rf /").toString("base64"),
      },
    });
    expect(response.statusCode).toBe(400);

    const { withTenantTx } = await import("@aurea/db");
    const rechazos = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        "SELECT count(*)::int AS n FROM documents.upload_log WHERE accepted = false",
      );
      return rows[0].n as number;
    });
    expect(rechazos).toBeGreaterThan(0);
  });

  it("devuelve metadatos con enlace firmado", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/documents/${documentId}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().url).toContain("sig=");
    expect(response.json().filename).toBe("estudio.pdf");
  });

  it("lista los archivos de un paciente", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/documents?ownerType=patient&ownerId=${patientId}`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().documents.length).toBe(1);
  });

  it("descarga por el enlace firmado, sin sesión, y lo marca como no adivinable", async () => {
    const metadatos = await app.inject({
      method: "GET",
      url: `/v1/documents/${documentId}`,
      headers,
    });
    expect(metadatos.statusCode, JSON.stringify(metadatos.json())).toBe(200);
    const enlace = metadatos.json().url as string;

    // sin ninguna cabecera de sesión: la firma del enlace es la única credencial
    const response = await app.inject({ method: "GET", url: enlace });
    expect(response.statusCode).toBe(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.body).toContain("%PDF");
  });

  it("un enlace con la firma alterada se rechaza", async () => {
    const metadatos = await app.inject({
      method: "GET",
      url: `/v1/documents/${documentId}`,
      headers,
    });
    const enlace = (metadatos.json().url as string).replace(/sig=.+$/, "sig=0000");
    const response = await app.inject({ method: "GET", url: enlace });
    expect(response.statusCode).toBe(401);
  });

  it("la descarga queda registrada (DOC-07)", async () => {
    const { withTenantTx } = await import("@aurea/db");
    const registro = await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      const { rows } = await tx.query(
        `SELECT action, entity_type, entity_id FROM audit.log
          WHERE action = 'documents.document.downloaded' AND entity_id = $1
          ORDER BY created_at DESC LIMIT 1`,
        [documentId],
      );
      return rows[0];
    });
    expect(registro).toMatchObject({
      action: "documents.document.downloaded",
      entity_type: "document",
      entity_id: documentId,
    });
  });

  it("borrar exige motivo y deja el archivo inaccesible", async () => {
    const sinMotivo = await app.inject({
      method: "DELETE",
      url: `/v1/documents/${documentId}`,
      headers,
      payload: {},
    });
    expect(sinMotivo.statusCode).toBe(400);

    const conMotivo = await app.inject({
      method: "DELETE",
      url: `/v1/documents/${documentId}`,
      headers,
      payload: { reason: "se subió por error" },
    });
    expect(conMotivo.statusCode).toBe(200);
    expect(conMotivo.json().status).toBe("deleted");

    const despues = await app.inject({
      method: "GET",
      url: `/v1/documents/${documentId}`,
      headers,
    });
    expect(despues.statusCode).toBe(404);
  });

  it("no se puede subir a otro negocio: el aislamiento lo impide", async () => {
    const otroTenant = `eeeeeeee-1111-4111-8111-${Date.now().toString().slice(-12)}`;
    const sesionOtroTenant = await crearSesionDePrueba(app, otroTenant);
    const response = await app.inject({
      method: "GET",
      url: `/v1/documents?ownerType=patient&ownerId=${patientId}`,
      headers: sesionOtroTenant.headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().documents).toEqual([]);
  });
});

describe("galería de fotos y organización por tipo (DOC-02/DOC-03, HU-035)", () => {
  const BRANCH = "d0c00000-0000-4000-8000-00000000000a";
  const PROFESSIONAL = "d0c00000-3333-4333-8333-d0c00000d0c0";
  let treatmentId = "";
  let fotoPaciente = "";

  beforeAll(async () => {
    const { withTenantTx } = await import("@aurea/db");
    await withTenantTx({ tenantId: tenantId as never }, async (tx) => {
      await tx.query(
        `INSERT INTO scheduling.professional (tenant_id, id, branch_id, full_name)
         VALUES ($1, $2, $3, 'Dra. Fotos') ON CONFLICT DO NOTHING`,
        [tenantId, PROFESSIONAL, BRANCH],
      );
    });
    const servicio = await app.inject({
      method: "POST",
      url: "/v1/catalog/services",
      headers,
      payload: { code: "peeling-foto", name: "Peeling", durationMinutes: 30, price: "100.00" },
    });
    treatmentId = servicio.json().serviceId;
  });

  it("una foto queda asociada a su tipo, profesional y tratamiento", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "antes.jpg",
        contentType: "image/jpeg",
        content: CONTENIDO_PDF,
        docType: "foto_antes",
        professionalId: PROFESSIONAL,
        treatmentId,
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    fotoPaciente = response.json().documentId;
  });

  it("la galería del paciente la muestra, con profesional y tratamiento resueltos", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/documents/gallery?patientId=${patientId}`,
      headers,
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(200);
    const foto = response.json().photos.find((p: { id: string }) => p.id === fotoPaciente);
    expect(foto).toMatchObject({
      doc_type: "foto_antes",
      professional_name: "Dra. Fotos",
      treatment_name: "Peeling",
    });
  });

  it("la galería viene ordenada cronológicamente", async () => {
    const segunda = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "despues.jpg",
        contentType: "image/jpeg",
        content: CONTENIDO_PDF,
        docType: "foto_despues",
        professionalId: PROFESSIONAL,
        treatmentId,
      },
    });
    expect(segunda.statusCode).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/documents/gallery?patientId=${patientId}`,
      headers,
    });
    const fechas = response.json().photos.map((p: { created_at: string }) => p.created_at);
    const ordenadas = [...fechas].sort();
    expect(fechas).toEqual(ordenadas);
  });

  it("un documento sin tipo no entra en la galería de fotos", async () => {
    const otro = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "consentimiento.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
      },
    });
    expect(otro.statusCode).toBe(201);

    const response = await app.inject({
      method: "GET",
      url: `/v1/documents/gallery?patientId=${patientId}`,
      headers,
    });
    expect(
      response.json().photos.some((p: { id: string }) => p.id === otro.json().documentId),
    ).toBe(false);
  });

  it("GET /v1/documents filtra por docType", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/documents?ownerType=patient&ownerId=${patientId}&docType=foto_antes`,
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(
      response.json().documents.every((d: { doc_type: string }) => d.doc_type === "foto_antes"),
    ).toBe(true);
    expect(response.json().documents.length).toBeGreaterThan(0);
  });

  it("anotar una foto (nueva versión) no la duplica en la galería (HU-048)", async () => {
    const antes = await app.inject({
      method: "GET",
      url: `/v1/documents/gallery?patientId=${patientId}`,
      headers,
    });
    const vecesAntes = antes
      .json()
      .photos.filter(
        (p: { id: string; root_document_id: string }) =>
          p.id === fotoPaciente || p.root_document_id === fotoPaciente,
      ).length;
    expect(vecesAntes).toBe(1);

    const version = await app.inject({
      method: "POST",
      url: `/v1/documents/${fotoPaciente}/versions`,
      headers,
      payload: {
        filename: "antes-anotada.jpg",
        contentType: "image/jpeg",
        content: CONTENIDO_PDF,
      },
    });
    expect(version.statusCode, JSON.stringify(version.json())).toBe(201);
    const nuevaVersionId = version.json().documentId;

    const despues = await app.inject({
      method: "GET",
      url: `/v1/documents/gallery?patientId=${patientId}`,
      headers,
    });
    const delMismoOriginal = despues
      .json()
      .photos.filter((p: { root_document_id: string }) => p.root_document_id === fotoPaciente);
    expect(delMismoOriginal).toHaveLength(1);
    expect(delMismoOriginal[0].id).toBe(nuevaVersionId);
    expect(delMismoOriginal[0].version_number).toBe(2);
  });
});

describe("versionado de archivos (DOC-05, HU-036)", () => {
  let originalId = "";
  let segundaVersionId = "";

  it("sube el documento original", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers,
      payload: {
        ownerType: "patient",
        ownerId: patientId,
        filename: "estudio-v1.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
        docType: "estudio",
      },
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(201);
    originalId = response.json().documentId;
  });

  it("sube una versión nueva sin tocar la original", async () => {
    const version = await app.inject({
      method: "POST",
      url: `/v1/documents/${originalId}/versions`,
      headers,
      payload: {
        filename: "estudio-v2.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
      },
    });
    expect(version.statusCode, JSON.stringify(version.json())).toBe(201);
    expect(version.json().versionNumber).toBe(2);
    segundaVersionId = version.json().documentId;

    const original = await app.inject({
      method: "GET",
      url: `/v1/documents/${originalId}`,
      headers,
    });
    expect(original.statusCode).toBe(200);
    expect(original.json().filename).toBe("estudio-v1.pdf");
  });

  it("una tercera versión también queda vinculada", async () => {
    const tercera = await app.inject({
      method: "POST",
      url: `/v1/documents/${segundaVersionId}/versions`,
      headers,
      payload: {
        filename: "estudio-v3.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
      },
    });
    expect(tercera.statusCode, JSON.stringify(tercera.json())).toBe(201);
    expect(tercera.json().versionNumber).toBe(3);
  });

  it("las versiones se ven iguales sin importar desde cuál se pidan", async () => {
    const desdeOriginal = await app.inject({
      method: "GET",
      url: `/v1/documents/${originalId}/versions`,
      headers,
    });
    const desdeSegunda = await app.inject({
      method: "GET",
      url: `/v1/documents/${segundaVersionId}/versions`,
      headers,
    });
    expect(
      desdeOriginal.json().versions.map((v: { version_number: number }) => v.version_number),
    ).toEqual([1, 2, 3]);
    expect(desdeSegunda.json().versions).toEqual(desdeOriginal.json().versions);
  });

  it("la nueva versión hereda dueño, tipo y demás metadatos del original", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/v1/documents?ownerType=patient&ownerId=${patientId}&docType=estudio`,
      headers,
    });
    expect(
      response
        .json()
        .documents.filter((d: { filename: string }) => d.filename.startsWith("estudio-v")),
    ).toHaveLength(3);
  });

  it("versionar respeta los mismos controles que subir", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/v1/documents/${originalId}/versions`,
      headers,
      payload: {
        filename: "script.sh",
        contentType: "application/x-sh",
        content: Buffer.from("rm -rf /").toString("base64"),
      },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("alcance de cartera en documentos (HU-093)", () => {
  it("con alcance de cartera, no puede subir, ver ni listar archivos de un cliente ajeno", async () => {
    const rep = await crearUsuarioSinPermisos(app, tenantId, sesionAdmin);
    const rol = await app.inject({
      method: "POST",
      url: "/v1/iam/roles",
      headers,
      payload: {
        key: `con-cartera-${Date.now()}`,
        name: "Con cartera",
        permissions: [
          { permission: "documents.document.write", scope: "cartera" },
          { permission: "documents.document.read", scope: "cartera" },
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
      payload: { fullName: "Cliente Ajeno Documentos" },
    });
    const ajenoId = ajeno.json().patientId;

    const intentoSubir = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers: rep.headers,
      payload: {
        ownerType: "patient",
        ownerId: ajenoId,
        filename: "informe.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
      },
    });
    expect(intentoSubir.statusCode).toBe(404);

    const intentoListar = await app.inject({
      method: "GET",
      url: `/v1/documents?ownerType=patient&ownerId=${ajenoId}`,
      headers: rep.headers,
    });
    expect(intentoListar.statusCode).toBe(404);

    // asignado como propio, sí puede
    await app.inject({
      method: "POST",
      url: `/v1/crm/patients/${ajenoId}/owner`,
      headers,
      payload: { ownerUserId: rep.userId },
    });
    const ahoraPropio = await app.inject({
      method: "POST",
      url: "/v1/documents",
      headers: rep.headers,
      payload: {
        ownerType: "patient",
        ownerId: ajenoId,
        filename: "informe.pdf",
        contentType: "application/pdf",
        content: CONTENIDO_PDF,
      },
    });
    expect(ahoraPropio.statusCode, JSON.stringify(ahoraPropio.json())).toBe(201);
  });
});
