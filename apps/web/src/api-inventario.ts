/**
 * Cliente de inventario.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Producto {
  id: string;
  code: string;
  name: string;
  unit: string;
  costMinor: string;
  priceMinor: string;
  minStock: number;
  track_stock: boolean;
}

export interface FilaStock {
  productId: string;
  code: string;
  name: string;
  unit: string;
  quantity: string;
  minStock: string;
  lowStock: boolean;
  valueMinor: string;
}

export function productos(sesion: Sesion) {
  return pedir<{ products: Producto[] }>(sesion, "/v1/inventory/products");
}

export function crearProducto(
  sesion: Sesion,
  input: {
    code: string;
    name: string;
    unit: string;
    cost: string;
    price: string;
    minStock: number;
  },
) {
  return pedir<{ productId: string }>(sesion, "/v1/inventory/products", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function stock(sesion: Sesion, branchId: string) {
  return pedir<{ stock: FilaStock[] }>(sesion, `/v1/inventory/stock?branchId=${branchId}`);
}

export function movimiento(
  sesion: Sesion,
  input: {
    branchId: string;
    productId: string;
    kind: "in" | "out";
    quantity: number;
    reason?: string;
  },
) {
  return pedir<{ quantity: string; movementId: string }>(sesion, "/v1/inventory/movements", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function ajustar(
  sesion: Sesion,
  input: { branchId: string; productId: string; counted: number; reason: string },
) {
  return pedir<{ quantity: string; adjusted: boolean }>(sesion, "/v1/inventory/adjust", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function movimientos(sesion: Sesion, productId: string, branchId: string) {
  return pedir<{
    movements: { kind: string; quantity: string; reason: string | null; created_at: string }[];
  }>(sesion, `/v1/inventory/products/${productId}/movements?branchId=${branchId}`);
}

export interface Lote {
  lotId: string;
  branchId: string;
  code: string;
  receivedQty: string;
  remainingQty: string;
  expiresAt: string;
  noticeDays: number;
  status: "vigente" | "por_vencer" | "vencido";
}

export function lotes(sesion: Sesion, productId: string, branchId: string) {
  return pedir<{ lots: Lote[] }>(
    sesion,
    `/v1/inventory/products/${productId}/lots?branchId=${branchId}`,
  );
}

export function recibirLote(
  sesion: Sesion,
  input: {
    branchId: string;
    productId: string;
    code: string;
    quantity: number;
    expiresAt: string;
    noticeDays?: number;
    supplierId?: string;
    unitCost?: string;
    invoiceNumber?: string;
  },
) {
  return pedir<{ lotId: string; quantity: string }>(sesion, "/v1/inventory/lots", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface Proveedor {
  supplierId: string;
  name: string;
}

export function proveedores(sesion: Sesion) {
  return pedir<{ suppliers: Proveedor[] }>(sesion, "/v1/inventory/suppliers");
}

export function crearProveedor(
  sesion: Sesion,
  input: {
    name: string;
    address?: string;
    phone?: string;
    email?: string;
    contact?: string;
    condition?: string;
  },
) {
  return pedir<{ supplierId: string }>(sesion, "/v1/inventory/suppliers", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface FilaValorizado {
  lotId: string;
  branchId: string;
  productId: string;
  productName: string;
  supplierId: string | null;
  supplierName: string | null;
  unitCostMinor: string;
  remainingQty: string;
  valuedMinor: string;
}

export function valorizado(sesion: Sesion, branchId: string) {
  return pedir<{ rows: FilaValorizado[]; totalMinor: string }>(
    sesion,
    `/v1/inventory/stock/branch/${branchId}/valuation`,
  );
}

export function consumirLote(
  sesion: Sesion,
  lotId: string,
  input: { quantity: number; reason?: string; allowExpired?: boolean; expiredReason?: string },
) {
  return pedir<{ quantity: string; movementId: string; wasExpired: boolean }>(
    sesion,
    `/v1/inventory/lots/${lotId}/consume`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function textoUnidad(unit: string): string {
  const mapa: Record<string, string> = {
    unit: "u.",
    ml: "ml",
    g: "g",
    box: "caja",
    session: "sesión",
  };
  return mapa[unit] ?? unit;
}
