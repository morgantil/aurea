/**
 * Módulo de catálogo: servicios, precios versionados por sucursal y paquetes.
 */

export {
  applyPriceUpdate,
  type CatalogContext,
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
  updateServiceCosts,
} from "./src/application/catalog.ts";
export {
  assertCategoryInput,
  assertPackageInput,
  assertServiceCostsInput,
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
  type ServiceInput,
} from "./src/domain/catalog.ts";
export { catalogRoutes } from "./src/interface/routes.ts";
