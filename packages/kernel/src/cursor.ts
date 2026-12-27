/**
 * Cursor opaco para paginación por servidor (RT-10): un listado nunca expone `offset` como
 * contrato — un alta/baja entre dos páginas corre o repite filas. El cursor codifica el último
 * valor de orden visto, no una posición numérica.
 */
import { DomainError } from "./result.ts";

export function encodeCursor(value: Record<string, string>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

/** Lanza `VALIDATION_FAILED` si el cursor no es el que esta función misma generó. */
export function decodeCursor<T extends Record<string, string>>(cursor: string): T {
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!value || typeof value !== "object") throw new Error("forma inválida");
    return value as T;
  } catch {
    throw new DomainError("VALIDATION_FAILED", "cursor inválido", { cursor });
  }
}
