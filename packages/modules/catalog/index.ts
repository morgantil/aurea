/**
 * Módulo de catálogo: servicios, precios versionados por sucursal y paquetes.
 */

export {
  type CatalogContext,
  createPackage,
  createService,
  listServices,
  priceFor,
  setPrice,
} from "./src/application/catalog.ts";
export {
  assertPackageInput,
  assertServiceInput,
  closingDateFor,
  isActiveOn,
  type PackageInput,
  type PriceRow,
  packageDuration,
  resolvePrice,
  type ServiceInput,
} from "./src/domain/catalog.ts";
export { catalogRoutes } from "./src/interface/routes.ts";
