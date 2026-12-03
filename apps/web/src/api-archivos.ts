/**
 * Cliente de archivos.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Documento {
  id: string;
  filename: string;
  content_type: string;
  sizeBytes: string;
  sha256: string;
  created_at: string;
}

export function archivosDe(sesion: Sesion, ownerType: string, ownerId: string) {
  return pedir<{ documents: Documento[] }>(
    sesion,
    `/v1/documents?ownerType=${ownerType}&ownerId=${ownerId}`,
  );
}

export function subirArchivo(
  sesion: Sesion,
  input: {
    ownerType: string;
    ownerId: string;
    filename: string;
    contentType: string;
    content: string;
  },
) {
  return pedir<{ documentId: string; sha256: string; sizeBytes: number }>(sesion, "/v1/documents", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function borrarArchivo(sesion: Sesion, documentId: string, reason: string) {
  return pedir<{ documentId: string; status: string }>(sesion, `/v1/documents/${documentId}`, {
    method: "DELETE",
    body: JSON.stringify({ reason }),
  });
}

export function enlaceDescarga(sesion: Sesion, documentId: string, expiresSeconds?: number) {
  return pedir<{ url: string; filename: string }>(
    sesion,
    `/v1/documents/${documentId}${expiresSeconds ? `?expires=${expiresSeconds}` : ""}`,
  );
}

export interface FotoGaleria {
  id: string;
  filename: string;
  doc_type: string;
  created_at: string;
  root_document_id: string;
  version_number: number;
  shared_with_patient: boolean;
  professional_name: string | null;
  treatment_name: string | null;
}

export function compartirFoto(sesion: Sesion, documentId: string, shared: boolean) {
  return pedir<{ documentId: string; sharedWithPatient: boolean }>(
    sesion,
    `/v1/documents/${documentId}/share`,
    { method: "POST", body: JSON.stringify({ shared }) },
  );
}

export function galeriaDe(sesion: Sesion, patientId: string) {
  return pedir<{ photos: FotoGaleria[] }>(sesion, `/v1/documents/gallery?patientId=${patientId}`);
}

export function crearVersion(
  sesion: Sesion,
  documentId: string,
  input: { filename: string; contentType: string; content: string },
) {
  return pedir<{ documentId: string; versionNumber: number }>(
    sesion,
    `/v1/documents/${documentId}/versions`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/** Tamaño legible: 1536 bytes → "1,5 kB". */
export function tamanio(bytes: string): string {
  const valor = Number(bytes);
  if (valor < 1024) return `${valor} B`;
  if (valor < 1024 * 1024) return `${(valor / 1024).toFixed(1).replace(".", ",")} kB`;
  return `${(valor / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Lee un archivo del navegador y lo devuelve en base64. */
export function aBase64(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => {
      const resultado = String(lector.result ?? "");
      resolver(resultado.slice(resultado.indexOf(",") + 1));
    };
    lector.onerror = () => rechazar(new Error("No pudimos leer el archivo."));
    lector.readAsDataURL(archivo);
  });
}
