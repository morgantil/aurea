/**
 * Dominio de catálogo.
 *
 * La regla central: **el precio tiene vigencia**. Un precio no se edita, se reemplaza por una
 * versión nueva; así una venta de ayer sigue explicando su importe mañana.
 */
import { DomainError } from "@aurea/kernel";

export interface ServiceInput {
  code: string;
  name: string;
  durationMinutes: number;
  categoryId?: string;
}

const CODE_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;

export function assertServiceInput(input: ServiceInput): void {
  if (!CODE_RE.test(input.code)) {
    throw new DomainError("VALIDATION_FAILED", "el código del servicio es inválido", {
      code: input.code,
      regla: "minúsculas, números y guiones",
    });
  }
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el servicio necesita un nombre");
  }
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la duración debe ser mayor que cero", {
      durationMinutes: input.durationMinutes,
    });
  }
  if (input.durationMinutes > 1440) {
    throw new DomainError("VALIDATION_FAILED", "la duración no puede superar 24 horas");
  }
}

/**
 * Edición del procedimiento (HU-150): mismos campos que el alta, salvo `code` (no se renombra una
 * vez creado) y los que ya tienen su propia pantalla/endpoint (precio, costos, sucursales). Todos
 * los campos son opcionales — se valida solo lo que se manda.
 */
export interface ServiceEditInput {
  name?: string;
  durationMinutes?: number;
  categoryId?: string | null;
}

export function assertServiceEditInput(input: ServiceEditInput): void {
  if (input.name !== undefined && !input.name.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el servicio necesita un nombre");
  }
  if (input.durationMinutes !== undefined) {
    if (!Number.isInteger(input.durationMinutes) || input.durationMinutes <= 0) {
      throw new DomainError("VALIDATION_FAILED", "la duración debe ser mayor que cero", {
        durationMinutes: input.durationMinutes,
      });
    }
    if (input.durationMinutes > 1440) {
      throw new DomainError("VALIDATION_FAILED", "la duración no puede superar 24 horas");
    }
  }
}

export interface PriceRow {
  branchId: string;
  amountMinor: bigint;
  currency: string;
  validFrom: string;
  validTo?: string | null;
}

const WHOLE_TENANT = "00000000-0000-0000-0000-000000000000";

/** ¿La versión de precio estaba vigente en esa fecha? */
export function isActiveOn(price: PriceRow, onDate: string): boolean {
  const desde = price.validFrom <= onDate;
  const hasta = !price.validTo || price.validTo >= onDate;
  return desde && hasta;
}

/**
 * Resuelve el precio de un servicio para una sucursal y una fecha.
 *
 * Orden: precio de la sucursal, si no hay, precio del negocio. Si hay varias versiones vigentes
 * —no debería, la base lo impide— gana la más reciente.
 */
export function resolvePrice(
  prices: PriceRow[],
  input: { branchId: string; onDate: string },
): { amountMinor: bigint; currency: string; source: "branch" | "tenant" } {
  const vigentes = prices.filter((price) => isActiveOn(price, input.onDate));

  const deSucursal = vigentes
    .filter((price) => price.branchId === input.branchId)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));

  if (deSucursal[0]) {
    return {
      amountMinor: deSucursal[0].amountMinor,
      currency: deSucursal[0].currency,
      source: "branch",
    };
  }

  const delNegocio = vigentes
    .filter((price) => price.branchId === WHOLE_TENANT)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));

  if (delNegocio[0]) {
    return {
      amountMinor: delNegocio[0].amountMinor,
      currency: delNegocio[0].currency,
      source: "tenant",
    };
  }

  throw new DomainError("NOT_FOUND", "el servicio no tiene precio vigente", {
    branchId: input.branchId,
    onDate: input.onDate,
  });
}

/**
 * Calcula el fin de la versión anterior al crear una nueva.
 * Se cierra el día anterior para que no se superpongan: la base también lo impide.
 */
export function closingDateFor(validFrom: string): string {
  const fecha = new Date(`${validFrom}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() - 1);
  return fecha.toISOString().slice(0, 10);
}

export interface PackageItemInput {
  serviceId?: string;
  productId?: string;
  quantity: number;
  /** "Valor" del ítem en SIAP (CAT-03): referencia, no fija el precio de venta del paquete. */
  unitPriceMinor?: bigint;
}

export interface PackageInput {
  code: string;
  name: string;
  priceMinor: bigint;
  items: PackageItemInput[];
  /** Vigencia del protocolo (CAT-03), igual que la de un precio: sin `validTo`, no vence. */
  validFrom?: string;
  validTo?: string | null;
  /** "Detalle del protocolo" en SIAP (CAT-03): texto libre, opcional. */
  detail?: string | null;
}

/**
 * Un paquete vacío o con precio cero no se puede vender: es un error de carga, no un descuento.
 * Cada ítem es un servicio o un producto (CAT-02), nunca los dos ni ninguno de los dos.
 */
export function assertPackageInput(input: PackageInput): void {
  if (!input.items || input.items.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "el paquete necesita al menos un ítem");
  }
  if (input.priceMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el paquete necesita un precio mayor que cero");
  }
  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new DomainError("VALIDATION_FAILED", "la cantidad debe ser un entero positivo", {
        serviceId: item.serviceId,
        productId: item.productId,
      });
    }
    if (Boolean(item.serviceId) === Boolean(item.productId)) {
      throw new DomainError(
        "VALIDATION_FAILED",
        "cada ítem del paquete es un servicio o un producto, nunca los dos ni ninguno",
        { serviceId: item.serviceId, productId: item.productId },
      );
    }
    if (item.unitPriceMinor !== undefined && item.unitPriceMinor < 0n) {
      throw new DomainError("VALIDATION_FAILED", "el valor del ítem no puede ser negativo", {
        serviceId: item.serviceId,
        productId: item.productId,
      });
    }
  }
}

/** Suma de duraciones de un paquete: sirve para saber cuánto ocupa en la agenda. */
export function packageDuration(items: { durationMinutes: number; quantity: number }[]): number {
  return items.reduce((total, item) => total + item.durationMinutes * item.quantity, 0);
}

/**
 * Totales de la tabla "Contenido del protocolo" (CAT-03): cantidad y valor de los ítems.
 * Nunca reemplaza al precio cerrado del paquete (`priceMinor`), que se fija aparte.
 */
export function packageItemsTotal(items: { quantity: number; unitPriceMinor: bigint }[]): {
  totalQuantity: number;
  totalValueMinor: bigint;
} {
  return items.reduce(
    (total, item) => ({
      totalQuantity: total.totalQuantity + item.quantity,
      totalValueMinor: total.totalValueMinor + item.unitPriceMinor * BigInt(item.quantity),
    }),
    { totalQuantity: 0, totalValueMinor: 0n },
  );
}

// ---------------------------------------------------------------- categorías (CAT-10)

export interface CategoryInput {
  name: string;
  sortOrder?: number;
}

export function assertCategoryInput(input: CategoryInput): void {
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la categoría necesita un nombre");
  }
}

// ---------------------------------------------------------------- costos y comisiones (CAT-07)

export interface ServiceCostsInput {
  costProfessionalFixedMinor?: bigint;
  costProfessionalPercent?: number;
  commissionFixedMinor?: bigint;
  commissionPercent?: number;
}

/**
 * Costo profesional / comisión de vendedor por procedimiento (HU-130, relevado en SIAP: sección
 * "Costos y comisiones" de la edición del procedimiento). Único por procedimiento, sin versión y
 * sin variación por sucursal.
 */
export function assertServiceCostsInput(input: ServiceCostsInput): void {
  if (input.costProfessionalFixedMinor !== undefined && input.costProfessionalFixedMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el costo profesional fijo no puede ser negativo");
  }
  if (input.commissionFixedMinor !== undefined && input.commissionFixedMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "la comisión por importe no puede ser negativa");
  }
  if (
    input.costProfessionalPercent !== undefined &&
    (input.costProfessionalPercent < 0 || input.costProfessionalPercent > 100)
  ) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "el costo profesional porcentual debe estar entre 0 y 100",
      { costProfessionalPercent: input.costProfessionalPercent },
    );
  }
  if (
    input.commissionPercent !== undefined &&
    (input.commissionPercent < 0 || input.commissionPercent > 100)
  ) {
    throw new DomainError("VALIDATION_FAILED", "la comisión porcentual debe estar entre 0 y 100", {
      commissionPercent: input.commissionPercent,
    });
  }
}

// ---------------------------------------------------------------- disponibilidad (CAT-09)

/**
 * ¿Un servicio está disponible en una sucursal? Sin ninguna sucursal declarada, está disponible
 * en todas — la ausencia de configuración nunca es una restricción sorpresa, mismo criterio que
 * `scheduling.professional_service` (HU-030) usa para qué servicio puede agendar un profesional.
 */
export function isAvailableInBranch(declaredBranchIds: string[], branchId: string): boolean {
  return declaredBranchIds.length === 0 || declaredBranchIds.includes(branchId);
}
