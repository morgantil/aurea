/**
 * Dominio de retención.
 *
 * Tres reglas que no se negocian:
 *  1. un bloqueo legal **gana** sobre cualquier política de borrado;
 *  2. lo que se conserva por obligación legal no se toca antes del plazo;
 *  3. anonimizar es irreversible y deja el registro de que se hizo.
 */
import { DomainError } from "@aurea/kernel";

export type RetentionEntity = "records" | "documents" | "sales" | "patients" | "messages" | "audit";
export type RetentionAction = "purge" | "anonymize" | "archive";

export interface Policy {
  entity: RetentionEntity;
  retentionMonths: number;
  action: RetentionAction;
  legalBasis: string;
}

/** Fecha a partir de la cual el dato puede tratarse según la política. */
export function expiryDate(lastActivity: string, retentionMonths: number): string {
  if (!Number.isInteger(retentionMonths) || retentionMonths <= 0) {
    throw new DomainError("VALIDATION_FAILED", "el plazo debe ser un número de meses positivo");
  }
  const [anio, mes, dia] = lastActivity.slice(0, 10).split("-").map(Number);
  if (!anio || !mes || !dia) {
    throw new DomainError("VALIDATION_FAILED", "fecha de actividad inválida", { lastActivity });
  }

  // se avanza el mes y se recorta el día al último del mes destino: el 31 de enero más un mes
  // es el 28 de febrero, no el 3 de marzo
  const destino = new Date(Date.UTC(anio, mes - 1 + retentionMonths, 1));
  const ultimoDia = new Date(
    Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const recortado = Math.min(dia, ultimoDia);

  return `${destino.getUTCFullYear()}-${String(destino.getUTCMonth() + 1).padStart(2, "0")}-${String(recortado).padStart(2, "0")}`;
}

export function isExpired(lastActivity: string, retentionMonths: number, today: string): boolean {
  return expiryDate(lastActivity, retentionMonths) <= today;
}

/**
 * Fecha de corte para una purga masiva (AUD-07): todo lo creado antes de esto superó el plazo.
 * Es el reverso de `expiryDate` — resta meses en vez de sumarlos — porque acá no hay un registro
 * puntual con su propia "última actividad": la purga de la bitácora recorta por fecha de creación
 * sobre millones de filas, no fila por fila como `eligibility`.
 */
export function retentionCutoff(today: string, retentionMonths: number): string {
  if (!Number.isInteger(retentionMonths) || retentionMonths <= 0) {
    throw new DomainError("VALIDATION_FAILED", "el plazo debe ser un número de meses positivo");
  }
  const [anio, mes, dia] = today.slice(0, 10).split("-").map(Number);
  if (!anio || !mes || !dia) {
    throw new DomainError("VALIDATION_FAILED", "fecha inválida", { today });
  }
  const destino = new Date(Date.UTC(anio, mes - 1 - retentionMonths, 1));
  const ultimoDia = new Date(
    Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const recortado = Math.min(dia, ultimoDia);

  return `${destino.getUTCFullYear()}-${String(destino.getUTCMonth() + 1).padStart(2, "0")}-${String(recortado).padStart(2, "0")}`;
}

export interface HoldRow {
  reason: string;
  placedAt: string;
  releasedAt?: string | null;
}

/** ¿Hay un bloqueo vigente? */
export function hasActiveHold(holds: HoldRow[]): { blocked: boolean; reason?: string } {
  const vigente = holds.find((hold) => !hold.releasedAt);
  if (!vigente) return { blocked: false };
  return { blocked: true, reason: vigente.reason };
}

export interface EligibilityInput {
  policy: Policy;
  lastActivity: string;
  today: string;
  holds: HoldRow[];
  hasOpenAppointment?: boolean;
}

export interface Eligibility {
  allowed: boolean;
  action?: RetentionAction;
  reason?: string;
}

/**
 * Decide si un dato se puede tratar.
 *
 * Además del bloqueo y el plazo, se frena si la persona tiene un turno futuro: borrar la ficha de
 * alguien que viene la semana que viene sería un error operativo, no una decisión de cumplimiento.
 */
export function eligibility(input: EligibilityInput): Eligibility {
  const bloqueo = hasActiveHold(input.holds);
  if (bloqueo.blocked) {
    return { allowed: false, reason: `bloqueo legal vigente: ${bloqueo.reason}` };
  }
  if (input.hasOpenAppointment) {
    return { allowed: false, reason: "el cliente tiene un turno próximo" };
  }
  if (!isExpired(input.lastActivity, input.policy.retentionMonths, input.today)) {
    return {
      allowed: false,
      reason: `todavía está dentro del plazo (${input.policy.retentionMonths} meses desde ${input.lastActivity})`,
    };
  }
  return { allowed: true, action: input.policy.action };
}

/** Anonimiza un texto dejando una huella estable: sirve para mantener vínculos sin exponer el dato. */
export function anonymizeText(value: string | null | undefined, seed: string): string {
  if (!value) return "";
  // no se usa criptografía fuerte a propósito: la huella es para correlación, no para secreto
  let hash = 2166136261;
  const entrada = `${seed}:${value}`;
  for (let indice = 0; indice < entrada.length; indice += 1) {
    hash ^= entrada.charCodeAt(indice);
    hash = Math.imul(hash, 16777619);
  }
  return `anon-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/** Datos que se anonimizan de un cliente. El identificador y el historial clínico se conservan. */
export function anonymizePatient(patient: {
  id: string;
  fullName: string;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}): {
  fullName: string;
  document: null;
  email: null;
  phone: null;
  address: null;
} {
  return {
    fullName: `Cliente anonimizado ${anonymizeText(patient.fullName, patient.id)}`,
    document: null,
    email: null,
    phone: null,
    address: null,
  };
}

/** Valida una política antes de guardarla. */
export function assertPolicy(policy: Policy): void {
  if (policy.retentionMonths <= 0) {
    throw new DomainError("VALIDATION_FAILED", "el plazo de retención debe ser positivo");
  }
  if (!policy.legalBasis?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la política necesita fundamento legal escrito");
  }
  // la historia clínica no se borra: se anonimiza o se archiva
  if (policy.entity === "records" && policy.action === "purge") {
    throw new DomainError(
      "VALIDATION_FAILED",
      "la historia clínica no se elimina: corresponde anonimizar o archivar",
      { entity: policy.entity },
    );
  }
}

/** Un bloqueo liberado no se vuelve a liberar. */
export function assertReleasable(hold: { releasedAt?: string | null }): void {
  if (hold.releasedAt) {
    throw new DomainError("CONFLICT", "el bloqueo ya fue liberado");
  }
}

/** Bloqueo sin motivo escrito no es bloqueo. */
export function assertHoldReason(reason: string | undefined): void {
  if (!reason || reason.trim().length < 10) {
    throw new DomainError("VALIDATION_FAILED", "el bloqueo necesita un motivo concreto", {
      minimo: 10,
    });
  }
}
