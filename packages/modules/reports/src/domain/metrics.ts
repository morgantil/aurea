/**
 * Dominio de reportes.
 *
 * Un reporte sin definición es una opinión. Acá cada número tiene su fórmula, su unidad y su
 * tratamiento del caso vacío: dividir por cero devuelve cero, no `NaN`.
 */
import { DomainError } from "@aurea/kernel";

export interface Period {
  from: string;
  to: string;
}

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

export function assertPeriod(period: Period): void {
  if (!FECHA_RE.test(period.from) || !FECHA_RE.test(period.to)) {
    throw new DomainError("VALIDATION_FAILED", "las fechas del período deben ser YYYY-MM-DD", {
      from: period.from,
      to: period.to,
    });
  }
  if (period.from > period.to) {
    throw new DomainError("VALIDATION_FAILED", "el período termina antes de empezar", {
      from: period.from,
      to: period.to,
    });
  }
}

/** Días incluidos en el período, contando ambos extremos. */
export function daysIn(period: Period): number {
  const inicio = new Date(`${period.from}T00:00:00Z`).getTime();
  const fin = new Date(`${period.to}T00:00:00Z`).getTime();
  return Math.floor((fin - inicio) / 86_400_000) + 1;
}

export function monthPeriod(reference: string): Period {
  const [anio, mes] = reference.split("-").map(Number);
  if (!anio || !mes) throw new DomainError("VALIDATION_FAILED", "mes inválido, se espera YYYY-MM");
  const desde = `${reference}-01`;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return { from: desde, to: `${reference}-${String(ultimo).padStart(2, "0")}` };
}

export function quarterPeriod(reference: string): Period {
  const [anioTexto, trimestreTexto] = reference.split("-Q");
  const anio = Number(anioTexto);
  const trimestre = Number(trimestreTexto);
  if (!anio || !trimestre || trimestre < 1 || trimestre > 4) {
    throw new DomainError("VALIDATION_FAILED", "trimestre inválido, se espera YYYY-Qn");
  }
  const mesInicio = (trimestre - 1) * 3 + 1;
  const mesFin = mesInicio + 2;
  const desde = `${anio}-${String(mesInicio).padStart(2, "0")}-01`;
  const ultimo = new Date(Date.UTC(anio, mesFin, 0)).getUTCDate();
  return {
    from: desde,
    to: `${anio}-${String(mesFin).padStart(2, "0")}-${String(ultimo).padStart(2, "0")}`,
  };
}

/** Período anterior de igual duración: sirve para comparar sin engaños. */
export function previousPeriod(period: Period): Period {
  const dias = daysIn(period);
  // el anterior termina el día antes de que empiece el actual, y dura lo mismo
  const fin = new Date(new Date(`${period.from}T00:00:00Z`).getTime() - 86_400_000);
  const inicio = new Date(fin.getTime() - (dias - 1) * 86_400_000);
  return { from: inicio.toISOString().slice(0, 10), to: fin.toISOString().slice(0, 10) };
}

// ---------------------------------------------------------------- fórmulas

/** Porcentaje con un decimal, y cero cuando el denominador es cero. */
export function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total === 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export interface Variation {
  absolute: bigint;
  percent: number;
  direction: "up" | "down" | "flat";
}

/** Variación entre dos importes, con dirección explícita. */
export function variation(current: bigint, previous: bigint): Variation {
  const absoluta = current - previous;
  const direccion: Variation["direction"] =
    absoluta === 0n ? "flat" : absoluta > 0n ? "up" : "down";
  const porcentaje =
    previous === 0n
      ? current === 0n
        ? 0
        : 100
      : Math.round(Number((absoluta * 10_000n) / previous)) / 100;
  return { absolute: absoluta, percent: porcentaje, direction: direccion };
}

/** Ticket promedio en centavos. Cero si no hubo ventas. */
export function averageTicket(totalMinor: bigint, salesCount: number): bigint {
  if (salesCount <= 0) return 0n;
  return totalMinor / BigInt(salesCount);
}

/**
 * Tasa de ausencias: ausentes sobre turnos que debían ocurrir.
 * Los cancelados con aviso **no** cuentan como ausencia: avisar es un comportamiento responsable.
 */
export function noShowRate(noShow: number, attended: number, scheduled: number): number {
  const base = noShow + attended + scheduled;
  return percent(noShow, base);
}

/** Ocupación: minutos agendados sobre minutos disponibles de los profesionales. */
export function occupancyRate(bookedMinutes: number, availableMinutes: number): number {
  return Math.min(percent(bookedMinutes, availableMinutes), 100);
}

/**
 * Retención: clientes que volvieron sobre clientes que podían volver.
 * Un cliente que vino una sola vez y es nuevo no cuenta en contra.
 */
export function retentionRate(returning: number, eligible: number): number {
  return percent(returning, eligible);
}

/** Importe por día del período, para el gráfico de línea. */
export function dailySeries(
  rows: { day: string; amountMinor: bigint }[],
  period: Period,
): { day: string; amountMinor: string }[] {
  const porDia = new Map(rows.map((fila) => [fila.day, fila.amountMinor]));
  const serie: { day: string; amountMinor: string }[] = [];
  const total = daysIn(period);
  const inicio = new Date(`${period.from}T00:00:00Z`).getTime();

  for (let indice = 0; indice < total; indice += 1) {
    const dia = new Date(inicio + indice * 86_400_000).toISOString().slice(0, 10);
    serie.push({ day: dia, amountMinor: (porDia.get(dia) ?? 0n).toString() });
  }
  return serie;
}

/** Redondea un porcentaje a un decimal sin notación exponencial. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
