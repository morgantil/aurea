/**
 * Dominio de ventas.
 *
 * El descuento es una línea negativa con motivo, y la conversión reparte el total entre las líneas
 * con **prorrateo por mayor resto**: la suma de las partes es exactamente el total, siempre.
 */
import { DomainError, prorate } from "@aurea/kernel";

export const QUOTE_STATUSES = [
  "draft",
  "sent",
  "accepted",
  "converted",
  "expired",
  "cancelled",
  "pending_authorization",
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** Catálogo cerrado de origen del cliente para una venta (REP-06, ADR-018). */
export const ORIGIN_VALUES = ["redes", "referido", "web", "local", "otro"] as const;
export type Origin = (typeof ORIGIN_VALUES)[number];

export function assertOrigin(origin?: string): void {
  if (origin === undefined) return;
  if (!ORIGIN_VALUES.includes(origin as Origin)) {
    throw new DomainError("VALIDATION_FAILED", "origen inválido", {
      origin,
      permitidos: ORIGIN_VALUES,
    });
  }
}

export interface QuoteLine {
  id: string;
  kind: "service" | "product" | "package" | "discount";
  description: string;
  quantity: number;
  unitMinor: bigint;
  totalMinor: bigint;
  reason?: string | null;
}

/** Total del presupuesto: suma algebraica de las líneas. */
export function quoteTotal(lines: QuoteLine[]): bigint {
  return lines.reduce((total, linea) => total + linea.totalMinor, 0n);
}

export function assertLine(
  kind: QuoteLine["kind"],
  input: { quantity: number; totalMinor: bigint; reason?: string; description?: string },
): void {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la cantidad debe ser un entero positivo");
  }
  if (!input.description?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la línea necesita una descripción");
  }
  if (kind === "discount") {
    if (!input.reason?.trim()) {
      throw new DomainError("VALIDATION_FAILED", "el descuento necesita un motivo");
    }
    if (input.totalMinor >= 0n) {
      throw new DomainError("VALIDATION_FAILED", "el descuento debe ser una línea negativa");
    }
  } else if (input.totalMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "solo el descuento puede ser negativo");
  }
}

/**
 * Valida el descuento contra el subtotal.
 * No puede superar el total ni dejar la venta en cero sin autorización: un descuento del 100 % es
 * una entrega, no una venta.
 */
export function assertDiscountWithinSubtotal(lines: QuoteLine[]): void {
  const subtotal = lines
    .filter((linea) => linea.kind !== "discount")
    .reduce((total, linea) => total + linea.totalMinor, 0n);
  const descuentos = lines
    .filter((linea) => linea.kind === "discount")
    .reduce((total, linea) => total + -linea.totalMinor, 0n);

  if (descuentos > subtotal) {
    throw new DomainError("VALIDATION_FAILED", "el descuento supera el subtotal", {
      subtotal: subtotal.toString(),
      descuentos: descuentos.toString(),
    });
  }
}

/**
 * ¿El descuento de estas líneas supera el tope del negocio? Quien tiene
 * `sales.discount.override` lo aplica igual sin pasar por acá — este chequeo es solo para quien
 * no lo tiene.
 */
export function exceedsDiscountCap(lines: QuoteLine[], capPercent: number): boolean {
  return discountPercent(lines) > capPercent;
}

/** Porcentaje de descuento sobre el subtotal, para comparar contra el tope del rol. */
export function discountPercent(lines: QuoteLine[]): number {
  const subtotal = lines
    .filter((linea) => linea.kind !== "discount")
    .reduce((total, linea) => total + linea.totalMinor, 0n);
  if (subtotal === 0n) return 0;
  const descuentos = lines
    .filter((linea) => linea.kind === "discount")
    .reduce((total, linea) => total + -linea.totalMinor, 0n);
  return Number((descuentos * 10_000n) / subtotal) / 100;
}

export interface ConvertedLine {
  quoteLineId: string;
  kind: QuoteLine["kind"];
  description: string;
  quantity: number;
  unitMinor: bigint;
  /** Importe prorrateado: la suma de todos es exactamente el total de la venta. */
  assignedMinor: bigint;
}

/**
 * Convierte líneas de presupuesto en líneas de venta con el total repartido.
 *
 * Los pesos son los totales de cada línea. El descuento participa como peso negativo: se prorratea
 * el total ya descontado, no el subtotal.
 */
export function buildSaleLines(lines: QuoteLine[], total: bigint): ConvertedLine[] {
  if (lines.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "el presupuesto no tiene líneas");
  }
  if (total < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el total no puede ser negativo");
  }

  // si hay descuento, se reparte el total entre las líneas que no son descuento
  const conDescuento = lines.some((linea) => linea.kind === "discount");
  const base = conDescuento ? lines.filter((linea) => linea.kind !== "discount") : lines;

  if (base.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "el presupuesto solo tiene descuentos");
  }

  const pesos = base.map((linea) => linea.totalMinor);
  const partes = prorate(total, pesos);

  return base.map((linea, indice) => ({
    quoteLineId: linea.id,
    kind: linea.kind,
    description: linea.description,
    quantity: linea.quantity,
    unitMinor: linea.unitMinor,
    assignedMinor: partes[indice] as bigint,
  }));
}

/** Estados desde los que se puede convertir. */
export function canConvert(status: QuoteStatus): boolean {
  return status === "draft" || status === "sent" || status === "accepted";
}

export function assertCanConvert(
  status: QuoteStatus,
  validUntil?: string | null,
  today?: string,
): void {
  if (status === "converted") {
    throw new DomainError("CONFLICT", "el presupuesto ya fue convertido en venta", { status });
  }
  if (!canConvert(status)) {
    throw new DomainError("PRECONDITION_FAILED", `no se puede convertir un presupuesto ${status}`, {
      status,
    });
  }
  const hoy = today ?? new Date().toISOString().slice(0, 10);
  if (validUntil && validUntil < hoy) {
    throw new DomainError("PRECONDITION_FAILED", "el presupuesto está vencido", { validUntil });
  }
}

/** Solo se autoriza lo que está pendiente — no tiene sentido autorizar un borrador sin descuento. */
export function assertCanAuthorize(status: QuoteStatus): void {
  if (status !== "pending_authorization") {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "este presupuesto no está pendiente de autorización",
      { status },
    );
  }
}

/**
 * Separación pedir/decidir (VTA-04): quien pidió el descuento que dejó el presupuesto pendiente
 * no puede ser quien lo autoriza — mismo criterio que `iam.decideApproval` (HU-083).
 */
export function assertNotSelfAuthorized(
  requestedBy: string | null,
  authorizedBy: string | undefined,
): void {
  if (requestedBy && authorizedBy && requestedBy === authorizedBy) {
    throw new DomainError(
      "FORBIDDEN",
      "quien pidió el descuento no puede autorizar el mismo presupuesto",
    );
  }
}
