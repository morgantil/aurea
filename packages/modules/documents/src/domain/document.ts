/**
 * Dominio de archivos.
 *
 * La lista de tipos permitidos es **cerrada**: lo que no está, no entra. Un sistema que acepta
 * cualquier archivo termina alojando un ejecutable con un nombre inocente.
 */
import { DomainError } from "@aurea/kernel";

export const MAX_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_BYTES_IMAGE = 10 * 1024 * 1024;

/** Tipos aceptados con su extensión canónica. */
export const TIPOS_PERMITIDOS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

export interface UploadInput {
  filename: string;
  contentType: string;
  sizeBytes: number;
}

export interface UploadCheck {
  ok: boolean;
  reason?: string;
  normalizedName?: string;
  extension?: string;
}

/**
 * Valida una subida antes de tocar el almacenamiento.
 * Se mira el tipo declarado **y** la extensión: si no coinciden, se rechaza.
 */
export function checkUpload(input: UploadInput): UploadCheck {
  const tipo = input.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const extension = TIPOS_PERMITIDOS[tipo];

  if (!extension) {
    return { ok: false, reason: `tipo no permitido: ${tipo || "desconocido"}` };
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, reason: "el archivo está vacío" };
  }

  const tope = tipo.startsWith("image/") ? MAX_BYTES_IMAGE : MAX_BYTES;
  if (input.sizeBytes > tope) {
    return {
      ok: false,
      reason: `el archivo supera el máximo de ${Math.round(tope / 1024 / 1024)} MB`,
    };
  }

  const nombre = sanitizeFilename(input.filename);
  if (!nombre) {
    return { ok: false, reason: "nombre de archivo inválido" };
  }

  const declarada = nombre.split(".").pop()?.toLowerCase();
  const compatibles = compatiblesCon(extension);
  if (declarada && !compatibles.includes(declarada)) {
    return { ok: false, reason: `la extensión .${declarada} no corresponde al tipo ${tipo}` };
  }

  return { ok: true, normalizedName: nombre, extension };
}

function compatiblesCon(extension: string): string[] {
  if (extension === "jpg") return ["jpg", "jpeg"];
  return [extension];
}

/**
 * Limpia el nombre: sin rutas, sin caracteres de control, con extensión acotada.
 * Se conserva algo reconocible para la persona, no se reemplaza por un hash.
 */
export function sanitizeFilename(raw: string): string {
  if (!raw?.trim()) return "";
  const base = raw.split(/[\\/]/).pop() ?? "";
  const limpio = base
    // biome-ignore lint/suspicious/noControlCharactersInRegex: se eliminan a propósito
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "_")
    .trim()
    .slice(0, 120);
  if (!limpio || limpio === "." || limpio === "..") return "";
  return limpio;
}

/** Clave de almacenamiento: por negocio y por dueño, para poder borrar en bloque si hace falta. */
export function storageKey(input: {
  tenantId: string;
  ownerType: string;
  ownerId: string;
  documentId: string;
  extension: string;
}): string {
  return `${input.tenantId}/${input.ownerType}/${input.ownerId}/${input.documentId}.${input.extension}`;
}

/** Enlace firmado: vence, y no se puede adivinar. */
export interface SignedLink {
  url: string;
  expiresAt: string;
}

export function linkExpiry(seconds = 300, now = new Date()): string {
  const limite = Math.min(Math.max(seconds, 30), 3600);
  return new Date(now.getTime() + limite * 1000).toISOString();
}

export function assertOwnedBy(status: string, tenantId: string, currentTenant: string): void {
  if (status === "deleted") {
    throw new DomainError("NOT_FOUND", "el archivo fue eliminado");
  }
  if (tenantId !== currentTenant) {
    throw new DomainError("FORBIDDEN", "el archivo pertenece a otro negocio");
  }
}

/** Un archivo borrado conserva nombre y hash para auditoría, pero no se sirve. */
export function canServe(status: string): boolean {
  return status === "stored";
}
