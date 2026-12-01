/**
 * Dominio de comisiones.
 *
 * Dos garantías: la comisión nunca supera la base, y un turno no devenga dos veces.
 */
import { DomainError } from "@aurea/kernel";

export type RuleKind = "percent" | "fixed";
export type RuleScope = "all" | "service" | "category";

export interface CommissionRule {
  id: string;
  scope: RuleScope;
  serviceId?: string | null;
  categoryId?: string | null;
  kind: RuleKind;
  value: bigint;
  validFrom: string;
  validTo?: string | null;
}

/** ¿La regla estaba vigente en esa fecha? */
export function ruleApplies(rule: CommissionRule, onDate: string): boolean {
  return rule.validFrom <= onDate && (!rule.validTo || rule.validTo >= onDate);
}

/**
 * Elige la regla a aplicar.
 *
 * Orden de prioridad: servicio puntual, después categoría, después general. Si dos reglas del mismo
 * nivel están vigentes, gana la más reciente. Si no hay ninguna, no hay comisión (cero), no un error.
 */
export function resolveRule(
  rules: CommissionRule[],
  input: { onDate: string; serviceId?: string | null; categoryId?: string | null },
): CommissionRule | undefined {
  const vigentes = rules.filter((rule) => ruleApplies(rule, input.onDate));

  const porServicio = vigentes
    .filter(
      (rule) => rule.scope === "service" && rule.serviceId && rule.serviceId === input.serviceId,
    )
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  if (porServicio[0]) return porServicio[0];

  const porCategoria = vigentes
    .filter(
      (rule) =>
        rule.scope === "category" && rule.categoryId && rule.categoryId === input.categoryId,
    )
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  if (porCategoria[0]) return porCategoria[0];

  const generales = vigentes
    .filter((rule) => rule.scope === "all")
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  return generales[0];
}

/**
 * Calcula la comisión.
 * Un porcentaje se aplica en puntos básicos y se redondea hacia abajo: nunca se paga de más.
 */
export function computeCommission(baseMinor: bigint, rule: CommissionRule | undefined): bigint {
  if (!rule || baseMinor <= 0n) return 0n;

  // puntos básicos sobre la base, truncando hacia abajo: nunca se paga de más por redondeo
  const bruto = rule.kind === "percent" ? (baseMinor * rule.value) / 10_000n : rule.value;
  if (bruto <= 0n) return 0n;
  // la comisión no puede superar lo facturado: sería pagar por trabajar en contra
  return bruto > baseMinor ? baseMinor : bruto;
}

/** Valida una regla antes de guardarla. */
export function assertRule(input: {
  kind: RuleKind;
  scope: RuleScope;
  value: bigint;
  serviceId?: string | null;
  categoryId?: string | null;
}): void {
  if (input.value < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el valor de la comisión no puede ser negativo");
  }
  if (input.kind === "percent" && input.value > 10_000n) {
    throw new DomainError("VALIDATION_FAILED", "el porcentaje no puede superar el 100 %", {
      value: input.value.toString(),
    });
  }
  if (input.scope === "service" && !input.serviceId) {
    throw new DomainError("VALIDATION_FAILED", "una regla por servicio necesita el servicio");
  }
  if (input.scope === "category" && !input.categoryId) {
    throw new DomainError("VALIDATION_FAILED", "una regla por categoría necesita la categoría");
  }
}

export interface AccrualRow {
  appointmentId: string;
  baseMinor: bigint;
  amountMinor: bigint;
  earnedOn: string;
}

export interface SettlementSummary {
  totalMinor: bigint;
  count: number;
  entries: AccrualRow[];
}

/** Resumen de una liquidación a partir de los devengos pendientes. */
export function summarizeSettlement(rows: AccrualRow[]): SettlementSummary {
  return {
    totalMinor: rows.reduce((suma, fila) => suma + fila.amountMinor, 0n),
    count: rows.length,
    entries: rows,
  };
}

export function assertSettleable(rows: AccrualRow[], period: { start: string; end: string }): void {
  if (rows.length === 0) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "no hay comisiones pendientes en ese período",
      period,
    );
  }
  for (const fila of rows) {
    if (fila.earnedOn < period.start || fila.earnedOn > period.end) {
      throw new DomainError("VALIDATION_FAILED", "hay un devengo fuera del período", {
        appointmentId: fila.appointmentId,
        earnedOn: fila.earnedOn,
      });
    }
  }
}

/** Una vez liquidada, la comisión no se vuelve a liquidar. */
export function assertNotSettled(status: string): void {
  if (status === "settled") {
    throw new DomainError("CONFLICT", "la comisión ya fue liquidada");
  }
}

export interface SettlementPeriod {
  start: string;
  end: string;
}

function overlap(a: SettlementPeriod, b: SettlementPeriod): boolean {
  return a.start <= b.end && b.start <= a.end;
}

/**
 * Impide emitir una liquidación que se superponga con una ya existente del mismo profesional.
 *
 * Hace falta aunque los devengos ya liquidados no vuelvan a aparecer (quedan en `settled`): si un
 * turno se corrige después y devenga tarde dentro de un período ya cerrado, ese devengo sí vuelve
 * a aparecer como pendiente, y liquidarlo crearía una segunda liquidación para el mismo período en
 * lugar de un error claro.
 */
export function assertPeriodNotSettled(
  existing: SettlementPeriod[],
  period: SettlementPeriod,
): void {
  const previa = existing.find((otro) => overlap(otro, period));
  if (previa) {
    throw new DomainError(
      "CONFLICT",
      "ya existe una liquidación que se superpone con este período",
      {
        period,
        existente: previa,
      },
    );
  }
}

/**
 * Una liquidación pagada no se vuelve a pagar.
 * El pago es un hecho aparte (la liquidación es inmutable), así que esto no mira una columna de
 * estado: mira si ya existe el pago.
 */
export function assertSettlementPayable(yaPagada: boolean): void {
  if (yaPagada) {
    throw new DomainError("CONFLICT", "la liquidación ya fue pagada");
  }
}

export type Concept = "commission" | "referral" | "fee";

export interface FeeRate {
  id: string;
  category: string;
  valueMinor: bigint;
  validFrom: string;
  validTo?: string | null;
}

/** ¿La tarifa estaba vigente en esa fecha? */
export function feeRateApplies(rate: FeeRate, onDate: string): boolean {
  return rate.validFrom <= onDate && (!rate.validTo || rate.validTo >= onDate);
}

/** Tarifa vigente de una categoría. Sin categoría o sin tarifa vigente, no hay honorario. */
export function resolveFeeRate(
  rates: FeeRate[],
  input: { onDate: string; category: string | null },
): FeeRate | undefined {
  if (!input.category) return undefined;
  return rates
    .filter((rate) => rate.category === input.category && feeRateApplies(rate, input.onDate))
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1))[0];
}

/** Valida una tarifa antes de guardarla. */
export function assertFeeRate(input: { category: string; valueMinor: bigint }): void {
  if (!input.category?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la categoría es obligatoria");
  }
  if (input.valueMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el honorario no puede ser negativo");
  }
}

/**
 * Una comisión devengada se puede revertir. Una ya revertida no se revierte otra vez, y una ya
 * liquidada necesita un ajuste posterior, no esta vía: la liquidación es inmutable (HU-013).
 */
export function assertReversible(status: string): void {
  if (status === "reversed") {
    throw new DomainError("CONFLICT", "la comisión ya fue revertida");
  }
  if (status === "settled") {
    throw new DomainError(
      "CONFLICT",
      "una comisión liquidada no se revierte por esta vía: hace falta un ajuste posterior",
    );
  }
}

/** Período de liquidación quincenal, que es como se paga en la mayoría de los consultorios. */
export function settlementPeriod(reference: string, half: 1 | 2): { start: string; end: string } {
  const [anio, mes] = reference.split("-").map(Number);
  if (!anio || !mes) throw new DomainError("VALIDATION_FAILED", "mes inválido, se espera YYYY-MM");
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();

  if (half === 1) {
    return { start: `${reference}-01`, end: `${reference}-15` };
  }
  return { start: `${reference}-16`, end: `${reference}-${String(ultimoDia).padStart(2, "0")}` };
}
