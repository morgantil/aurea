/**
 * Módulo de planes prepagos de sesiones del cliente (PLN).
 * Cubre los 8 requisitos Must/Should (`PLN-01` a `07`, `09`, `HU-098`/`HU-146`): catálogo, alta,
 * detalle, movimientos, consumo vinculado a turno/profesional, la excepción de consumo sin saldo
 * y el vencimiento automático con aviso previo. `PLN-08`/`10` (transferencia, congelamiento)
 * quedan fuera de alcance (`ADR-028`).
 */

export {
  createPlanDefinition,
  listPlanDefinitions,
  type PlanDefinitionInput,
  type PlanDefinitionSummary,
  updatePlanDefinition,
} from "./src/application/catalog.ts";
export {
  type ConsumeSessionInput,
  type ConsumeSessionResult,
  consumeSession,
  expirePlans,
  type IssuePlanInput,
  issuePlan,
  listPlansForPatient,
  type PlanMovement,
  type PlanSummary,
  type PlansContext,
  planBalanceAsOf,
  planDetail,
  planMovements,
  reverseConsumption,
  sendExpiryNotices,
} from "./src/application/plan.ts";
export {
  assertBranchAllowed,
  assertDefinitionActive,
  assertNotExpired,
  assertReversalReason,
  assertSufficientBalance,
  balanceFromMovements,
  type MovementUnits,
  PLAN_MOVEMENT_KINDS,
  type PlanMovementKind,
} from "./src/domain/plan.ts";
export { catalogRoutes } from "./src/interface/catalog-routes.ts";
export { planRoutes } from "./src/interface/plan-routes.ts";
