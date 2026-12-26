/**
 * Módulo de catálogo: servicios, precios versionados por sucursal y paquetes.
 */

export {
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
  priceFor,
  setPrice,
  updatePackage,
} from "./src/application/catalog.ts";
export {
  assertCategoryInput,
  assertPackageInput,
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
  type ServiceInput,
} from "./src/domain/catalog.ts";
export { catalogRoutes } from "./src/interface/routes.ts";
