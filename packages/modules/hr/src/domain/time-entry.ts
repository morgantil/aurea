/**
 * Dominio de fichaje (RRH-05).
 */
import { DomainError } from "@aurea/kernel";

export const TIME_ENTRY_KINDS = ["check_in", "check_out"] as const;
export type TimeEntryKind = (typeof TIME_ENTRY_KINDS)[number];

/** Corregir siempre necesita un motivo escrito: sin él, no se puede distinguir de un error. */
export function assertCorrectionReason(reason: string | undefined): void {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "corregir un fichaje necesita un motivo");
  }
}
