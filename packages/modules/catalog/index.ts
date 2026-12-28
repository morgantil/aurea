/**
 * Módulo de catálogo: servicios, precios versionados por sucursal y paquetes.
 */

export {
  applyPriceUpdate,
  type CatalogContext,
  changeServiceStatus,
  createCategory,
  createPackage,
  createService,
  disableServiceBranch,
  enableServiceBranch,
  getPackage,
  listCategories,
  listPackages,
  listServiceBranches,
  listServices,
  type PriceUpdateFilters,
  type PriceUpdatePreview,
  type PriceUpdateRow,
  previewPriceUpdate,
  priceFor,
  setPrice,
  updatePackage,
  updateService,
  updateServiceCosts,
} from "./src/application/catalog.ts";
export {
  assertCategoryInput,
  assertPackageInput,
  assertServiceCostsInput,
  assertServiceEditInput,
  assertServiceInput,
  type CategoryInput,
  closingDateFor,
  isActiveOn,
  isAvailableInBranch,
  type PackageInput,
  type PackageItemInput,
  type PriceRow,
  packageDuration,
  packageItemsTotal,
  resolvePrice,
  type ServiceCostsInput,
  type ServiceEditInput,
  type ServiceInput,
} from "./src/domain/catalog.ts";
export { catalogRoutes } from "./src/interface/routes.ts";
