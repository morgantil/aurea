/**
 * Dominio de membresías (RET-07).
 *
 * El nivel se basa en el saldo de puntos de fidelización de `RET-06`: se recalcula por regla
 * (el umbral de cada nivel), no se asigna a mano.
 */
import { DomainError } from "@aurea/kernel";

export function assertTierName(name: unknown): asserts name is string {
  if (typeof name !== "string" || !name.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el nivel necesita un nombre");
  }
}

export function assertMinPoints(minPoints: unknown): asserts minPoints is number {
  if (typeof minPoints !== "number" || !Number.isInteger(minPoints) || minPoints < 0) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "los puntos mínimos tienen que ser un entero, cero o positivo",
    );
  }
}

export interface MembershipTier {
  id: string;
  name: string;
  minPoints: number;
}

/** El nivel más alto cuyo umbral no supera el saldo — o ninguno, si no alcanza el más bajo. */
export function pickTier(tiers: MembershipTier[], balance: number): MembershipTier | null {
  const elegibles = tiers.filter((tier) => balance >= tier.minPoints);
  if (elegibles.length === 0) return null;
  return elegibles.reduce((mejor, actual) => (actual.minPoints > mejor.minPoints ? actual : mejor));
}
