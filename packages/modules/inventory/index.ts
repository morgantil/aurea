/**
 * Módulo de inventario: productos, stock por sucursal, movimientos y consumo por tratamiento.
 */

export { listServiceConsumption, removeServiceConsumption } from "./src/application/consumption.ts";
export {
  adjustStock,
  consumeForAppointment,
  consumeLot,
  createProduct,
  type InventoryContext,
  listLots,
  listProducts,
  movements,
  moveStock,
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
  fromScaled,
  isLotExpired,
  isLowStock,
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
