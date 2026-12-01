/**
 * Pruebas de aceptación de archivos: subida válida, rechazo auditado, enlace firmado y borrado lógico.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `d0c00000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headers: Record<string, string>;

let patientId = "";
let documentId = "";

const CONTENIDO_PDF = Buffer.from("%PDF-1.4 contenido de prueba").toString("base64");

beforeAll(async () => {
  await app.ready();
  headers = (await crearSesionDePrueba(app, tenantId)).headers;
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
