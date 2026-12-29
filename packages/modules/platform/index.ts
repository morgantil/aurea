/**
 * Módulo de plataforma: negocios, planes, módulos, flags y rutas.
 *
 * Única superficie pública: los casos de uso y el registro de rutas. Nadie importa
 * archivos internos de este módulo.
 */

export { cancelClosure, finalizeClosures, requestClosure } from "./src/application/closure.ts";
export {
  type ErrorLogInput,
  type ErrorLogRow,
  listErrors,
  recordError,
} from "./src/application/error-log.ts";
export { exportTenantData, type TenantExport } from "./src/application/export-tenant.ts";
export {
  cambiarEstadoFactura,
  emitirFacturasDelPeriodo,
  type FacturaSaaS,
  listarFacturas,
  periodoDe,
} from "./src/application/invoices.ts";
export {
  createFeatureFlags,
  enabledModules,
  type FeatureFlagClient,
  type FeatureFlagRow,
  type FlagContext,
  listFlags,
  setFlag,
  toggleModule,
} from "./src/application/modules.ts";
export {
  authenticateOperator,
  hashToken,
  loginOperator,
  type Operador,
} from "./src/application/operator-auth.ts";
export {
  asignarPlan,
  cambiarEstadoPlan,
  listarPlanes,
  type PlanPlataforma,
} from "./src/application/plans.ts";
export {
  type ProvisionTenantInput,
  type ProvisionTenantResult,
  provisionTenant,
} from "./src/application/provision-tenant.ts";
export {
  changeTenantStatus,
  clearTenantCache,
  listActiveTenantIds,
  type ResolvedTenant,
  resolveTenantByHost,
} from "./src/application/resolve-tenant.ts";
export { type ResumenNegocio, resumenNegocio } from "./src/application/summary.ts";
export { abrirSoporte, cerrarSoporte, type SesionSoporte } from "./src/application/support.ts";
export {
  acceptsRequests,
  assertCanEnable,
  assertSubdomain,
  canTransition,
  hostFor,
  isWritable,
  MODULE_CATALOG,
  type ModuleCatalogEntry,
  moduleEntry,
  TENANT_STATUSES,
  type TenantStatus,
} from "./src/domain/tenant.ts";
export { platformRoutes } from "./src/interface/routes.ts";
