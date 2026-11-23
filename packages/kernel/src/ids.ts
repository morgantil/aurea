/**
 * Identificadores con marca y generación de UUIDv7.
 *
 * Los tipos con marca impiden pasar un `UserId` donde va un `TenantId`: el compilador lo
 * detiene antes que la base.
 *
 * UUIDv7: ordenable por tiempo, monótono dentro del mismo milisegundo. Eso hace que los
 * índices no se fragmenten y que el orden de inserción sea el orden natural.
 */
import { randomBytes } from "node:crypto";

declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type TenantId = Brand<string, "TenantId">;
export type BranchId = Brand<string, "BranchId">;
export type UserId = Brand<string, "UserId">;
export type PatientId = Brand<string, "PatientId">;
export type AppointmentId = Brand<string, "AppointmentId">;
export type EventId = Brand<string, "EventId">;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Marca un texto ya validado como identificador. No verifica el formato. */
export function brandId<T extends string>(value: string): T {
  return value as T;
}

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

let lastMs = -1;
let sequence = 0;

/**
 * Genera un UUIDv7 monótono.
 *
 * Si se pide más de uno en el mismo milisegundo, el contador de 12 bits se incrementa,
 * de modo que el resultado sigue siendo creciente. Al agotarse, se avanza al milisegundo
 * siguiente en lugar de repetir un identificador.
 */
export function uuidv7(now: number = Date.now()): string {
  let ms = Math.floor(now);
  if (ms > lastMs) {
    lastMs = ms;
    sequence = 0;
  } else {
    sequence += 1;
    if (sequence > 0xfff) {
      lastMs += 1;
      ms = lastMs;
      sequence = 0;
    }
  }

  const bytes = randomBytes(16);
  // 48 bits de tiempo en milisegundos, big-endian
  bytes[0] = (ms / 2 ** 40) & 0xff;
  bytes[1] = (ms / 2 ** 32) & 0xff;
  bytes[2] = (ms / 2 ** 24) & 0xff;
  bytes[3] = (ms / 2 ** 16) & 0xff;
  bytes[4] = (ms / 2 ** 8) & 0xff;
  bytes[5] = ms & 0xff;
  // versión 7
  bytes[6] = 0x70 | ((sequence >> 8) & 0x0f);
  // contador monótono en los 8 bits bajos de rand_a
  bytes[7] = sequence & 0xff;
  // variante RFC 4122
  bytes[8] = 0x80 | (bytes[8]! & 0x3f);

  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Extrae el instante con el que se generó un UUIDv7. */
export function timestampOf(uuid: string): number | undefined {
  if (!isUuid(uuid)) return undefined;
  const hex = uuid.replace(/-/g, "").slice(0, 12);
  return Number.parseInt(hex, 16);
}
