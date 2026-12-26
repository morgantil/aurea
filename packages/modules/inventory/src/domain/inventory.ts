/**
 * Dominio de inventario.
 *
 * Las cantidades se manejan en milésimas de unidad (3 decimales) para admitir mililitros y gramos
 * sin punto flotante. Todo se guarda como entero escalado.
 */
import { DomainError } from "@aurea/kernel";

export const SCALE = 1000;

export type MovementKind = "in" | "out" | "adjust" | "transfer_in" | "transfer_out";

/** Convierte "12.5" o 12.5 a milésimas (12500). */
export function toScaled(value: number | string): number {
  const numero = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  if (!Number.isFinite(numero)) {
    throw new DomainError("VALIDATION_FAILED", "cantidad inválida", { value: String(value) });
  }
  return Math.round(numero * SCALE);
}

export function fromScaled(scaled: number): string {
  return (scaled / SCALE).toFixed(3);
}

export interface StockState {
  quantityScaled: number;
}

export interface MovementInput {
  kind: MovementKind;
  quantityScaled: number;
}

/**
 * Aplica un movimiento y devuelve el nuevo saldo.
 *
 * Regla: el stock **no puede quedar negativo**. Si el negocio quiere permitirlo —porque cargó la
 * venta antes de la compra— tiene que decirlo explícitamente con `allowNegative`.
 */
export function applyMovement(
  current: number,
  movement: MovementInput,
  options: { allowNegative?: boolean } = {},
): number {
  if (!Number.isInteger(movement.quantityScaled) || movement.quantityScaled <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la cantidad del movimiento debe ser positiva");
  }

  const signo = movement.kind === "out" || movement.kind === "transfer_out" ? -1 : 1;
  const nuevo = current + signo * movement.quantityScaled;

  if (nuevo < 0 && !options.allowNegative) {
    throw new DomainError("PRECONDITION_FAILED", "el stock no puede quedar negativo", {
      disponible: fromScaled(current),
      solicitado: fromScaled(movement.quantityScaled),
    });
  }
  return nuevo;
}

/** Valor del stock a costo. */
export function stockValue(costMinor: bigint, quantityScaled: number): bigint {
  if (quantityScaled <= 0) return 0n;
  // se multiplica y se divide una sola vez para no arrastrar redondeos
  return (costMinor * BigInt(quantityScaled)) / BigInt(SCALE);
}

/** ¿Está por debajo del mínimo? Sin mínimo definido (cero) no se avisa. */
export function isLowStock(quantityScaled: number, minStockScaled: number): boolean {
  return minStockScaled > 0 && quantityScaled <= minStockScaled;
}

/** Ajuste por conteo físico: el movimiento es la diferencia absoluta, con el signo que corresponda. */
export function adjustTo(
  current: number,
  counted: number,
  options: { allowNegative?: boolean } = {},
): { direction: "in" | "out"; quantityScaled: number } | null {
  if (counted < 0 && !options.allowNegative) {
    throw new DomainError("VALIDATION_FAILED", "el conteo no puede ser negativo");
  }
  const diferencia = counted - current;
  if (diferencia === 0) return null;
  return {
    direction: diferencia > 0 ? "in" : "out",
    quantityScaled: Math.abs(diferencia),
  };
}

/** Valida un producto antes de crearlo. */
export function assertProduct(input: {
  code: string;
  name: string;
  costMinor: bigint;
  priceMinor: bigint;
}): void {
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(input.code)) {
    throw new DomainError("VALIDATION_FAILED", "el código del producto es inválido", {
      code: input.code,
    });
  }
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el producto necesita un nombre");
  }
  if (input.costMinor < 0n || input.priceMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "los importes no pueden ser negativos");
  }
}

/**
 * Un insumo inactivo no se puede consumir ni comprar (INV-01) — ajustes y transferencias siguen
 * permitidos, el requisito solo nombra esos dos casos.
 */
export function assertProductActive(active: boolean): void {
  if (!active) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "el insumo está inactivo: no se puede consumir ni comprar",
    );
  }
}

/** Un consumo no puede ser cero: no tiene sentido descontar nada. */
export function assertConsumption(quantityScaled: number): void {
  if (!Number.isInteger(quantityScaled) || quantityScaled <= 0) {
    throw new DomainError("VALIDATION_FAILED", "el consumo debe ser mayor que cero");
  }
}

/** Margen bruto por unidad, en puntos básicos. Cero si no hay precio de venta. */
export function marginBps(costMinor: bigint, priceMinor: bigint): number {
  if (priceMinor <= 0n) return 0;
  return Number(((priceMinor - costMinor) * 10_000n) / priceMinor);
}

export type LotStatus = "vigente" | "por_vencer" | "vencido";

/** Un lote vence al terminar su día: todavía se puede consumir el mismo día de `expiresAt`. */
export function isLotExpired(expiresAt: string, asOf: Date = new Date()): boolean {
  return asOf.toISOString().slice(0, 10) > expiresAt.slice(0, 10);
}

/**
 * Estado de un lote según su aviso previo configurable (INV-05): vencido, por vencer dentro de
 * `noticeDays`, o vigente. Sin días de aviso (0), nunca avisa antes de vencer.
 */
export function lotStatus(
  expiresAt: string,
  noticeDays: number,
  asOf: Date = new Date(),
): LotStatus {
  if (isLotExpired(expiresAt, asOf)) return "vencido";
  const hoy = asOf.toISOString().slice(0, 10);
  const avisoDesde = new Date(`${expiresAt}T00:00:00.000Z`);
  avisoDesde.setUTCDate(avisoDesde.getUTCDate() - noticeDays);
  return hoy >= avisoDesde.toISOString().slice(0, 10) ? "por_vencer" : "vigente";
}

/** Valida un lote antes de recibirlo. */
export function assertLot(input: {
  code: string;
  expiresAt: string;
  quantityScaled: number;
}): void {
  if (!input.code?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el lote necesita un código");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) {
    throw new DomainError("VALIDATION_FAILED", "la fecha de vencimiento es inválida", {
      expiresAt: input.expiresAt,
    });
  }
  if (!Number.isInteger(input.quantityScaled) || input.quantityScaled <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la cantidad recibida debe ser positiva");
  }
}

/**
 * Consumir un lote vencido necesita autorización explícita *y* un motivo (INV-05): la
 * autorización sin motivo es indistinguible de un error, mismo criterio que el sobrecupo de
 * `scheduling` y la reversa de `plans`.
 */
export function assertExpiredConsumptionReason(reason: string | undefined): void {
  if (!reason?.trim()) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "autorizar el consumo de un lote vencido necesita el motivo",
    );
  }
}

/**
 * ¿Un producto está disponible en una sucursal? Sin ninguna declarada, disponible en todas —
 * mismo criterio que `catalog.service_branch` (CAT-09, HU-103) y
 * `scheduling.professional_service` (HU-030).
 */
export function isProductAvailableInBranch(declaredBranchIds: string[], branchId: string): boolean {
  return declaredBranchIds.length === 0 || declaredBranchIds.includes(branchId);
}

/** Valida un proveedor antes de crearlo (INV-07/HU-132). */
export function assertSupplier(input: { name: string }): void {
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el proveedor necesita un nombre");
  }
}
