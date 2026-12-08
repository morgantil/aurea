/**
 * Invariantes de los planes prepagos de sesiones (PLN-01 a 06, 09).
 *
 * El saldo nunca es un dato propio: siempre se deriva de la suma de los movimientos. `kind` no
 * tiene un tipo cerrado acá a propósito — agregar vencimiento, transferencia o congelamiento
 * (PLN-07/08/10) es agregar un valor nuevo a esta lista, no migrar una columna.
 */
import { DomainError } from "@aurea/kernel";

export const PLAN_MOVEMENT_KINDS = ["grant", "consumption", "reversal"] as const;
export type PlanMovementKind = (typeof PLAN_MOVEMENT_KINDS)[number];

export interface MovementUnits {
  units: number;
}

/** El saldo de un plan es siempre la suma de sus movimientos, nunca un campo editable (PLN-06). */
export function balanceFromMovements(movements: readonly MovementUnits[]): number {
  return movements.reduce((acc, movement) => acc + movement.units, 0);
}

/** Un plan inactivo del catálogo no se puede emitir (PLN-01). */
export function assertDefinitionActive(active: boolean): void {
  if (!active) {
    throw new DomainError("PRECONDITION_FAILED", "el plan del catálogo está inactivo");
  }
}

/** No se puede consumir una sesión de un plan vencido (PLN-04). */
export function assertNotExpired(expiresAt: string | null, asOf: Date = new Date()): void {
  if (expiresAt && new Date(expiresAt).getTime() <= asOf.getTime()) {
    throw new DomainError("PRECONDITION_FAILED", "el plan está vencido");
  }
}

/** No se puede consumir en una sucursal no habilitada por el plan (PLN-04). `null` = todas. */
export function assertBranchAllowed(branchIds: readonly string[] | null, branchId: string): void {
  if (branchIds && branchIds.length > 0 && !branchIds.includes(branchId)) {
    throw new DomainError("PRECONDITION_FAILED", "el plan no está habilitado para esta sucursal");
  }
}

/** Sin saldo, el consumo solo procede con la excepción explícita (PLN-09). */
export function assertSufficientBalance(balance: number, allowDebt: boolean): void {
  if (balance <= 0 && !allowDebt) {
    throw new DomainError("PRECONDITION_FAILED", "el plan no tiene saldo disponible");
  }
}

/** Toda reversa necesita un motivo, igual que el resto de las reversas del sistema. */
export function assertReversalReason(reason?: string): void {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la reversa exige un motivo");
  }
}
