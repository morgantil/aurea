/**
 * Dominio de puntos de fidelización (RET-06).
 *
 * El saldo nunca se guarda: siempre es la suma de los movimientos. Una regla define un concepto
 * fijo de puntos, de acumulación o de canje, con una vigencia opcional.
 */
import { DomainError } from "@aurea/kernel";

export const LOYALTY_RULE_KINDS = ["earn", "redeem"] as const;
export type LoyaltyRuleKind = (typeof LOYALTY_RULE_KINDS)[number];

export function assertKind(kind: unknown): asserts kind is LoyaltyRuleKind {
  if (typeof kind !== "string" || !LOYALTY_RULE_KINDS.includes(kind as LoyaltyRuleKind)) {
    throw new DomainError("VALIDATION_FAILED", `tipo de regla desconocido: ${String(kind)}`);
  }
}

export function assertConcept(concept: unknown): asserts concept is string {
  if (typeof concept !== "string" || !concept.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la regla necesita un concepto");
  }
}

export function assertPoints(points: unknown): asserts points is number {
  if (typeof points !== "number" || !Number.isInteger(points) || points <= 0) {
    throw new DomainError("VALIDATION_FAILED", "los puntos tienen que ser un entero positivo");
  }
}

export interface LoyaltyRule {
  id: string;
  kind: LoyaltyRuleKind;
  points: number;
  active: boolean;
  validFrom: string | null;
  validUntil: string | null;
}

/** RET-06: "una regla fuera de su vigencia no se puede aplicar". */
export function assertRuleApplicable(rule: LoyaltyRule, now: Date = new Date()): void {
  if (!rule.active) {
    throw new DomainError("PRECONDITION_FAILED", "esta regla está inactiva");
  }
  if (rule.validFrom && now < new Date(rule.validFrom)) {
    throw new DomainError("PRECONDITION_FAILED", "esta regla todavía no está vigente");
  }
  if (rule.validUntil && now > new Date(rule.validUntil)) {
    throw new DomainError("PRECONDITION_FAILED", "esta regla ya no está vigente");
  }
}

/** RET-06: "no se puede canjear más de lo que hay". */
export function assertSufficientBalance(balance: number, points: number): void {
  if (balance < points) {
    throw new DomainError("PRECONDITION_FAILED", "saldo de puntos insuficiente para este canje", {
      balance,
      points,
    });
  }
}
