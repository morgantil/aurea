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
  listCategories,
  listServiceBranches,
  listServices,
  priceFor,
  setPrice,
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
  resolvePrice,
  type ServiceInput,
} from "./src/domain/catalog.ts";
export { catalogRoutes } from "./src/interface/routes.ts";
