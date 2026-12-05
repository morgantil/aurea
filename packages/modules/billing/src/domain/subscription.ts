/**
 * Dominio de suscripciones y límites.
 *
 * Un límite que no se controla en el momento de uso no es un límite: es una sugerencia. Acá están
 * las reglas; el control se ejerce en los casos de uso que crean recursos.
 */
import { DomainError, prorate } from "@aurea/kernel";

export const LIMIT_METRICS = [
  "seats",
  "branches",
  "patients",
  "storage_mb",
  "messages_month",
  "documents",
] as const;

export type LimitMetric = (typeof LIMIT_METRICS)[number];

export interface UsageSnapshot {
  metric: LimitMetric;
  used: number;
  limit: number | null;
}

export interface LimitCheck {
  allowed: boolean;
  used: number;
  limit: number | null;
  remaining: number | null;
  nearLimit: boolean;
  reason?: string;
}

/** Umbral de la alerta temprana (`COM-09`, `HU-058`): 80 % del tope, todavía sin bloquear. */
export const UMBRAL_ALERTA_CUPO = 0.8;

/**
 * ¿Se puede crear un recurso más?
 *
 * Límite nulo significa sin tope. Al llegar al tope **no se bloquea el uso existente**: solo se
 * impide crear más. Un negocio que ya tiene 500 pacientes no pierde el acceso a los 500.
 *
 * `nearLimit` avisa temprano (`COM-09`): llegó al 80 % del tope pero todavía puede seguir. Una
 * vez bloqueado, lo relevante es el bloqueo, no la cercanía — `nearLimit` vuelve a `false`.
 */
export function checkLimit(snapshot: UsageSnapshot, adding = 1): LimitCheck {
  const { metric, used, limit } = snapshot;

  if (limit === null) {
    return { allowed: true, used, limit: null, remaining: null, nearLimit: false };
  }

  const restante = Math.max(limit - used, 0);
  if (used + adding > limit) {
    return {
      allowed: false,
      used,
      limit,
      remaining: restante,
      nearLimit: false,
      reason: `el plan permite ${limit} ${metric} y ya hay ${used}`,
    };
  }
  return {
    allowed: true,
    used,
    limit,
    remaining: restante - adding,
    nearLimit: used + adding >= limit * UMBRAL_ALERTA_CUPO,
  };
}

export function assertWithinLimit(snapshot: UsageSnapshot, adding = 1): void {
  const chequeo = checkLimit(snapshot, adding);
  if (!chequeo.allowed) {
    throw new DomainError("PRECONDITION_FAILED", chequeo.reason ?? "límite del plan alcanzado", {
      metric: snapshot.metric,
      used: snapshot.used,
      limit: snapshot.limit,
    });
  }
}

// ---------------------------------------------------------------- ciclo

export interface Cycle {
  start: string;
  end: string;
}

/** Ciclo mensual: del día de inicio al día anterior del mes siguiente. */
export function monthlyCycle(startDate: string): Cycle {
  const inicio = new Date(`${startDate}T00:00:00Z`);
  const fin = new Date(inicio);
  fin.setUTCMonth(fin.getUTCMonth() + 1);
  fin.setUTCDate(fin.getUTCDate() - 1);
  return { start: inicio.toISOString().slice(0, 10), end: fin.toISOString().slice(0, 10) };
}

/** Ciclo siguiente al actual. */
export function nextCycle(cycle: Cycle): Cycle {
  const diaSiguiente = new Date(new Date(`${cycle.end}T00:00:00Z`).getTime() + 86_400_000);
  return monthlyCycle(diaSiguiente.toISOString().slice(0, 10));
}

export function daysBetween(from: string, to: string): number {
  return Math.max(
    0,
    Math.floor(
      (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) /
        86_400_000,
    ),
  );
}

/**
 * Cambio de plan a mitad de ciclo: se cobra la diferencia **prorrateada por días restantes**.
 *
 * Si se sube de plan, se cobra la diferencia; si se baja, se acredita. El cálculo reparte el monto
 * con prorrateo por mayor resto, así no se pierde ni un centavo.
 */
export function proratedChange(input: {
  fromPriceMinor: bigint;
  toPriceMinor: bigint;
  cycle: Cycle;
  changeDate: string;
}): {
  amountMinor: bigint;
  daysRemaining: number;
  daysInCycle: number;
  kind: "charge" | "credit" | "none";
} {
  const diasCiclo = daysBetween(input.cycle.start, input.cycle.end) + 1;
  const diasRestantes = daysBetween(input.changeDate, input.cycle.end) + 1;

  if (diasRestantes <= 0 || diasRestantes > diasCiclo) {
    return { amountMinor: 0n, daysRemaining: 0, daysInCycle: diasCiclo, kind: "none" };
  }

  const diferencia = input.toPriceMinor - input.fromPriceMinor;
  if (diferencia === 0n) {
    return { amountMinor: 0n, daysRemaining: diasRestantes, daysInCycle: diasCiclo, kind: "none" };
  }

  // se reparte la magnitud (nunca negativa) y después se aplica el signo
  const magnitud = diferencia < 0n ? -diferencia : diferencia;
  const porDia = prorate(
    magnitud,
    Array.from({ length: diasCiclo }, () => 1n),
  );
  const parte = porDia.slice(0, diasRestantes).reduce((suma, valor) => suma + valor, 0n);
  const conSigno = diferencia < 0n ? -parte : parte;

  return {
    amountMinor: conSigno < 0n ? -conSigno : conSigno,
    daysRemaining: diasRestantes,
    daysInCycle: diasCiclo,
    kind: conSigno > 0n ? "charge" : conSigno < 0n ? "credit" : "none",
  };
}

// ---------------------------------------------------------------- estado

export type SubscriptionStatus = "active" | "past_due" | "cancelled" | "trial";

/** ¿El negocio puede operar con esta suscripción? */
export function canOperate(status: SubscriptionStatus): { allowed: boolean; reason?: string } {
  if (status === "cancelled") {
    return { allowed: false, reason: "la suscripción está cancelada" };
  }
  // un pago vencido no corta el servicio el primer día: se avisa y se da margen
  return { allowed: true };
}

export function isInTrial(
  status: SubscriptionStatus,
  trialEndsAt: string | null,
  now = new Date(),
): boolean {
  if (status !== "trial" || !trialEndsAt) return false;
  return new Date(trialEndsAt).getTime() > now.getTime();
}

/** Días de aviso antes de cortar por falta de pago. */
export const GRACE_DAYS = 10;

export function pastDueDeadline(periodEnd: string): string {
  const fin = new Date(`${periodEnd}T00:00:00Z`);
  fin.setUTCDate(fin.getUTCDate() + GRACE_DAYS);
  return fin.toISOString().slice(0, 10);
}
