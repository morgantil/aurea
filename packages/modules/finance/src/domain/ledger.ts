/**
 * Dominio de finanzas.
 *
 * La regla que sostiene todo: un asiento **balancea o no existe**. Y el pasado no se edita.
 */
import { DomainError } from "@aurea/kernel";

export interface JournalLineInput {
  accountId: string;
  debitMinor: bigint;
  creditMinor: bigint;
}

export interface BalanceCheck {
  debits: bigint;
  credits: bigint;
  balanced: boolean;
  difference: bigint;
}

export function checkBalance(lines: JournalLineInput[]): BalanceCheck {
  const debits = lines.reduce((total, linea) => total + linea.debitMinor, 0n);
  const credits = lines.reduce((total, linea) => total + linea.creditMinor, 0n);
  const difference = debits > credits ? debits - credits : credits - debits;
  return { debits, credits, balanced: debits === credits, difference };
}

/**
 * Valida el asiento antes de escribirlo.
 * Un asiento desbalanceado no es un error recuperable: es un bug que corrompe los saldos.
 */
export function assertBalanced(lines: JournalLineInput[]): void {
  if (lines.length < 2) {
    throw new DomainError("VALIDATION_FAILED", "un asiento necesita al menos dos líneas");
  }
  for (const linea of lines) {
    const unLado =
      (linea.debitMinor > 0n && linea.creditMinor === 0n) ||
      (linea.creditMinor > 0n && linea.debitMinor === 0n);
    if (!unLado) {
      throw new DomainError(
        "VALIDATION_FAILED",
        "cada línea lleva débito o crédito, nunca los dos",
        {
          accountId: linea.accountId,
        },
      );
    }
  }
  const chequeo = checkBalance(lines);
  if (!chequeo.balanced) {
    throw new DomainError("VALIDATION_FAILED", "el asiento no balancea", {
      debits: chequeo.debits.toString(),
      credits: chequeo.credits.toString(),
      difference: chequeo.difference.toString(),
    });
  }
}

/** Saldo de una cuenta a partir de sus líneas: débitos menos créditos. */
export function balanceOf(lines: { debitMinor: bigint; creditMinor: bigint }[]): bigint {
  return lines.reduce((total, linea) => total + linea.debitMinor - linea.creditMinor, 0n);
}

// ---------------------------------------------------------------- caja

export type DifferenceKind = "exact" | "short" | "over";

export interface CashDifference {
  differenceMinor: bigint;
  kind: DifferenceKind;
}

/** Diferencia entre lo contado y lo esperado. Negativa es faltante. */
export function cashDifference(expectedMinor: bigint, countedMinor: bigint): CashDifference {
  const difference = countedMinor - expectedMinor;
  const kind: DifferenceKind = difference === 0n ? "exact" : difference < 0n ? "short" : "over";
  return { differenceMinor: difference, kind };
}

/**
 * Un cierre con faltante exige motivo escrito.
 * Un sobrante es igual de sospechoso, pero el faltante es plata que alguien tiene que explicar.
 */
export function assertCloseAllowed(difference: CashDifference, reason?: string): void {
  if (difference.kind === "short" && !reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "un faltante de caja necesita un motivo", {
      differenceMinor: difference.differenceMinor.toString(),
    });
  }
}

/** Total esperado en caja: apertura más cobros en efectivo menos retiros. */
export function expectedCash(input: {
  openingMinor: bigint;
  cashInMinor: bigint;
  cashOutMinor: bigint;
}): bigint {
  return input.openingMinor + input.cashInMinor - input.cashOutMinor;
}

/** ¿Se puede registrar un cobro en esta caja? */
export function assertCashOpen(status: "open" | "closed"): void {
  if (status !== "open") {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "la caja está cerrada: reabrila o abrí una nueva",
      {
        status,
      },
    );
  }
}

/**
 * Código de cuenta de un cliente: una por cliente y moneda.
 *
 * `currency` es obligatoria (HU-149, `AGENTS.md`: nada de hardcodear configuración de negocio) —
 * antes tenía un valor por defecto `"ARS"` que un llamador sin la moneda real terminaba usando en
 * silencio, partiendo en dos la cuenta corriente del mismo cliente si el negocio no fuera ARS.
 */
export function patientAccountCode(patientId: string, currency: string): string {
  return `patient:${patientId}:${currency}`;
}

export function branchCashCode(branchId: string, currency: string): string {
  return `cash:${branchId}:${currency}`;
}

export const REVENUE_CODE = "revenue:services";

// ---------------------------------------------------------------- costo financiero (FIN-07)

/** Código de la cuenta de costo financiero de un medio: una por medio, todo el negocio. */
export function feeAccountCode(method: string): string {
  return `fee:${method}`;
}

/** El costo se guarda en puntos básicos: 290 = 2,90 %. */
export function assertCostBps(costBps: number): void {
  if (!Number.isInteger(costBps) || costBps < 0 || costBps > 10_000) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "el costo financiero debe ser un porcentaje entre 0 % y 100 %",
      { costBps },
    );
  }
}

/** Costo financiero de un cobro, redondeado al centavo. Cero si no hay costo configurado. */
export function financialCost(costBps: number, amountMinor: bigint): bigint {
  if (costBps <= 0) return 0n;
  return (amountMinor * BigInt(costBps)) / 10_000n;
}

/**
 * ¿Un medio de pago está disponible en una sucursal? Sin ninguna sucursal declarada, está
 * disponible en todas — mismo criterio que `catalog.service_branch` (HU-103) y
 * `scheduling.professional_service` (HU-030): la ausencia de configuración nunca es una
 * restricción sorpresa.
 */
export function isPaymentMethodAvailable(declaredBranchIds: string[], branchId: string): boolean {
  return declaredBranchIds.length === 0 || declaredBranchIds.includes(branchId);
}
