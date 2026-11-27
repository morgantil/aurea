/**
 * Dominio del portal del paciente.
 *
 * El paciente no tiene contraseña: entra con un enlace de un solo uso. Eso cambia el modelo de
 * amenaza —el enlace es la credencial— y por eso vence rápido, se guarda hasheado y se cuenta el uso.
 */
import { DomainError } from "@aurea/kernel";

export const SESSION_HOURS = 72;
export const BOOKING_HOURS = 2;
/** Se puede reservar hasta 120 días adelante: más lejos es un error de tipeo. */
export const MAX_DAYS_AHEAD = 120;
/** Tope de turnos activos por paciente desde el portal: frena el abuso del enlace. */
export const MAX_ACTIVE_APPOINTMENTS = 5;

export interface TokenRecord {
  expiresAt: string;
  revokedAt?: string | null;
  purpose: "session" | "booking" | "payment";
}

export type TokenState = "valid" | "expired" | "revoked";

export function tokenState(token: TokenRecord, now = new Date()): TokenState {
  if (token.revokedAt) return "revoked";
  if (new Date(token.expiresAt).getTime() <= now.getTime()) return "expired";
  return "valid";
}

export function assertTokenUsable(token: TokenRecord, now = new Date()): void {
  const estado = tokenState(token, now);
  if (estado === "revoked") {
    throw new DomainError("UNAUTHENTICATED", "el enlace fue anulado");
  }
  if (estado === "expired") {
    throw new DomainError("UNAUTHENTICATED", "el enlace venció: pedí uno nuevo");
  }
}

export function expiryFor(purpose: TokenRecord["purpose"], now = new Date()): string {
  const horas = purpose === "session" ? SESSION_HOURS : BOOKING_HOURS;
  return new Date(now.getTime() + horas * 3600_000).toISOString();
}

// ---------------------------------------------------------------- reserva

export interface BookingInput {
  startsAt: string;
  today?: Date;
}

/**
 * Valida una reserva hecha por el paciente.
 *
 * Se exige al menos dos horas de anticipación: el portal no es el mostrador, y un turno «para en
 * veinte minutos» que nadie confirmó es peor que no tenerlo.
 */
export function assertBookable(input: BookingInput, now = new Date()): void {
  const inicio = new Date(input.startsAt);
  if (Number.isNaN(inicio.getTime())) {
    throw new DomainError("VALIDATION_FAILED", "fecha inválida");
  }
  const minimo = now.getTime() + 2 * 3600_000;
  if (inicio.getTime() < minimo) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "se puede reservar con al menos dos horas de anticipación",
    );
  }
  const maximo = now.getTime() + MAX_DAYS_AHEAD * 86_400_000;
  if (inicio.getTime() > maximo) {
    throw new DomainError(
      "VALIDATION_FAILED",
      `se puede reservar hasta ${MAX_DAYS_AHEAD} días adelante`,
    );
  }
}

/** ¿Se puede cancelar desde el portal? Con menos de 24 h, no: tiene que llamar. */
export function canCancelFromPortal(
  startsAt: string,
  now = new Date(),
): { allowed: boolean; reason?: string } {
  const inicio = new Date(startsAt).getTime();
  if (inicio < now.getTime()) {
    return { allowed: false, reason: "el turno ya pasó" };
  }
  const horas = (inicio - now.getTime()) / 3600_000;
  if (horas < 24) {
    return { allowed: false, reason: "faltan menos de 24 horas: comunicate con el consultorio" };
  }
  return { allowed: true };
}

/** Estados del cliente que impiden reservar desde el portal. */
export function canPatientBook(patientStatus: string): { allowed: boolean; reason?: string } {
  if (patientStatus === "do_not_contact") {
    return { allowed: false, reason: "el cliente pidió no ser contactado" };
  }
  if (patientStatus === "deceased" || patientStatus === "legal") {
    return { allowed: false, reason: "el cliente no admite turnos nuevos" };
  }
  return { allowed: true };
}

/** Un paciente no puede acumular turnos sin límite. */
export function assertActiveLimit(active: number): void {
  if (active >= MAX_ACTIVE_APPOINTMENTS) {
    throw new DomainError("PRECONDITION_FAILED", "ya tenés el máximo de turnos reservados", {
      maximo: MAX_ACTIVE_APPOINTMENTS,
    });
  }
}

/**
 * Datos que el portal **nunca** muestra: notas internas, etiquetas clínicas y auditoría.
 * Lo que el paciente ve es su propia información, no el expediente completo del negocio.
 */
export const CAMPOS_OCULTOS = [
  "notes",
  "internal_notes",
  "tags",
  "created_by",
  "updated_by",
] as const;

export function projectForPatient<T extends Record<string, unknown>>(row: T): Partial<T> {
  const copia: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(row)) {
    if ((CAMPOS_OCULTOS as readonly string[]).includes(clave)) continue;
    copia[clave] = valor;
  }
  return copia as Partial<T>;
}
