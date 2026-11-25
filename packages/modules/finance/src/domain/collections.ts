/**
 * Dominio de cobros.
 *
 * Dos reglas sostienen la cuenta corriente:
 *  1. un pago se imputa a las ventas **más viejas primero** (FIFO), salvo indicación contraria;
 *  2. la imputación nunca supera lo que la venta debe.
 */
import { DomainError } from "@aurea/kernel";

export interface OpenSale {
  saleId: string;
  totalMinor: bigint;
  paidMinor: bigint;
  convertedAt: string;
}

export interface Allocation {
  saleId: string;
  amountMinor: bigint;
}

export function outstandingOf(sale: OpenSale): bigint {
  return sale.totalMinor - sale.paidMinor;
}

/**
 * Reparte un pago entre las ventas abiertas, de la más antigua a la más nueva.
 *
 * Si el pago supera la deuda total, el excedente **no se imputa**: queda a favor del cliente y la
 * función lo informa. Imputar de más ensuciaría el saldo y escondería un error de carga.
 */
export function allocatePayment(
  paymentMinor: bigint,
  sales: OpenSale[],
  options: { preferSaleIds?: string[] } = {},
): { allocations: Allocation[]; unappliedMinor: bigint } {
  if (paymentMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el pago debe ser mayor que cero");
  }

  const ordenadas = [...sales];
  if (options.preferSaleIds?.length) {
    // las ventas indicadas primero, en el orden recibido, después el resto por antigüedad
    const preferidas = options.preferSaleIds
      .map((id) => ordenadas.find((venta) => venta.saleId === id))
      .filter((venta): venta is OpenSale => venta !== undefined);
    const resto = ordenadas
      .filter((venta) => !options.preferSaleIds?.includes(venta.saleId))
      .sort((a, b) => a.convertedAt.localeCompare(b.convertedAt));
    ordenadas.length = 0;
    ordenadas.push(...preferidas, ...resto);
  } else {
    ordenadas.sort((a, b) => a.convertedAt.localeCompare(b.convertedAt));
  }

  let restoPago = paymentMinor;
  const allocations: Allocation[] = [];

  for (const venta of ordenadas) {
    if (restoPago === 0n) break;
    const pendiente = outstandingOf(venta);
    if (pendiente <= 0n) continue;

    const aplicar = pendiente < restoPago ? pendiente : restoPago;
    allocations.push({ saleId: venta.saleId, amountMinor: aplicar });
    restoPago -= aplicar;
  }

  return { allocations, unappliedMinor: restoPago };
}

// ---------------------------------------------------------------- antigüedad

export type AgingBucket = "current" | "d0_30" | "d31_60" | "d61_90" | "d90_plus";

export interface AgingRow {
  patientId: string;
  bucket: AgingBucket;
  amountMinor: bigint;
}

/** Antigüedad de la deuda según los días desde la venta. */
export function agingBucket(days: number): AgingBucket {
  if (days < 0) return "current";
  if (days <= 30) return "d0_30";
  if (days <= 60) return "d31_60";
  if (days <= 90) return "d61_90";
  return "d90_plus";
}

export function daysBetween(from: string, to: string): number {
  const inicio = new Date(from).getTime();
  const fin = new Date(to).getTime();
  return Math.floor((fin - inicio) / 86_400_000);
}

export interface AgingInput {
  patientId: string;
  convertedAt: string;
  outstandingMinor: bigint;
}

export function agingReport(
  input: AgingInput[],
  today: string,
): Record<AgingBucket, bigint> & { total: bigint } {
  const totales: Record<AgingBucket, bigint> = {
    current: 0n,
    d0_30: 0n,
    d31_60: 0n,
    d61_90: 0n,
    d90_plus: 0n,
  };

  for (const fila of input) {
    if (fila.outstandingMinor <= 0n) continue;
    const bucket = agingBucket(daysBetween(fila.convertedAt, today));
    totales[bucket] += fila.outstandingMinor;
  }

  const total = Object.values(totales).reduce((suma, valor) => suma + valor, 0n);
  return { ...totales, total };
}

/** Número de recibo legible: prefijo de sucursal y correlativo de seis dígitos. */
export function receiptNumber(branchPrefix: string, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la secuencia del recibo debe ser positiva");
  }
  return `${branchPrefix}-${String(sequence).padStart(6, "0")}`;
}
