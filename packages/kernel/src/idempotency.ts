/**
 * Idempotencia.
 *
 * Una solicitud repetida —por reintento de red, por doble clic, por un job que se ejecutó
 * dos veces— no debe producir dos efectos. La clave identifica la intención; la huella
 * detecta que la misma clave se está usando con datos distintos.
 */
import { createHash } from "node:crypto";
import type { Brand } from "./ids.ts";

export type IdempotencyKey = Brand<string, "IdempotencyKey">;

const KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function isIdempotencyKey(value: string): boolean {
  return KEY_RE.test(value);
}

export function idempotencyKey(value: string): IdempotencyKey {
  if (!isIdempotencyKey(value)) {
    throw new Error("la clave de idempotencia debe tener entre 8 y 128 caracteres seguros");
  }
  return value as IdempotencyKey;
}

/**
 * Serialización estable: el orden de las claves no altera la huella.
 * Sin esto, dos objetos iguales con distinto orden producirían huellas distintas.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${entries.join(",")}}`;
}

/** Huella SHA-256 del contenido de una solicitud. */
export function fingerprint(payload: unknown): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

export interface IdempotentRecord {
  key: IdempotencyKey;
  fingerprint: string;
  createdAt: Date;
}

export type IdempotencyDecision = { kind: "new" } | { kind: "replay" } | { kind: "conflict" };

/**
 * Decide qué hacer ante una clave repetida:
 * - `new`: primera vez.
 * - `replay`: misma clave y mismo contenido, se devuelve la respuesta anterior.
 * - `conflict`: misma clave con otro contenido; es un error del cliente.
 */
export function decide(
  existing: { fingerprint: string } | undefined,
  incoming: { fingerprint: string },
): IdempotencyDecision {
  if (!existing) return { kind: "new" };
  return existing.fingerprint === incoming.fingerprint ? { kind: "replay" } : { kind: "conflict" };
}
