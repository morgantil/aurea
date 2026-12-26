/**
 * Módulo de inventario: productos, stock por sucursal, movimientos y consumo por tratamiento.
 */

export { listServiceConsumption, removeServiceConsumption } from "./src/application/consumption.ts";
export {
  activateProduct,
  adjustStock,
  applyProductPriceUpdate,
  consumeForAppointment,
  consumeLot,
  createProduct,
  deactivateProduct,
  disableProductBranch,
  enableProductBranch,
  type InventoryContext,
  listLots,
  listProductBranches,
  listProducts,
  movements,
  moveStock,
  type ProductPriceUpdateFilters,
  type ProductPriceUpdatePreview,
  type ProductPriceUpdateRow,
  previewProductPriceUpdate,
  receiveLot,
  setConsumption,
  stockByBranch,
} from "./src/application/inventory.ts";
export {
  adjustTo,
  applyMovement,
  assertConsumption,
  assertExpiredConsumptionReason,
  assertLot,
  assertProduct,
  assertProductActive,
  fromScaled,
  isLotExpired,
  isLowStock,
  isProductAvailableInBranch,
  type LotStatus,
  lotStatus,
  type MovementInput,
  type MovementKind,
  marginBps,
  SCALE,
  type StockState,
  stockValue,
  toScaled,
} from "./src/domain/inventory.ts";
export { inventoryRoutes } from "./src/interface/routes.ts";
