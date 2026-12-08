/**
 * Módulo de planes prepagos de sesiones del cliente (PLN).
 * Cubre los 7 requisitos Must (`PLN-01` a `06`, `09`, `HU-098`): catálogo, alta, detalle,
 * movimientos, consumo vinculado a turno/profesional y la excepción de consumo sin saldo.
 * `PLN-07`/`08`/`10` (vencimiento, transferencia, congelamiento) quedan fuera de alcance.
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
