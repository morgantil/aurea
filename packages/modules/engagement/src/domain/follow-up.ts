/**
 * Dominio de seguimientos (RET-03) y sus alertas (RET-04).
 *
 * Un reclamo no es una entidad aparte: es un seguimiento con `type = 'complaint'` que sigue
 * abierto. "Reclamo abierto" (RET-04) es, literal, ese mismo seguimiento sin cerrar.
 */
import { DomainError } from "@aurea/kernel";

export const FOLLOW_UP_TYPES = [
  "call",
  "whatsapp",
  "email",
  "visit",
  "complaint",
  "other",
] as const;
export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];

export function assertType(type: unknown): asserts type is FollowUpType {
  if (typeof type !== "string" || !FOLLOW_UP_TYPES.includes(type as FollowUpType)) {
    throw new DomainError("VALIDATION_FAILED", `tipo de seguimiento desconocido: ${String(type)}`);
  }
}

/** RET-03: "un seguimiento sin resultado no se puede cerrar". */
export function assertCanClose(result: unknown): asserts result is string {
  if (typeof result !== "string" || !result.trim()) {
    throw new DomainError("VALIDATION_FAILED", "cerrar un seguimiento necesita un resultado");
  }
}

export function assertNotClosed(status: "open" | "closed"): void {
  if (status === "closed") {
    throw new DomainError("CONFLICT", "este seguimiento ya está cerrado");
  }
}

export const ALERT_KINDS = [
  "inactividad",
  "presupuesto_sin_seguimiento",
  "reclamo_abierto",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface Alert {
  kind: AlertKind;
  patientId: string;
  patientName: string;
  detail: string;
  since: string;
}
