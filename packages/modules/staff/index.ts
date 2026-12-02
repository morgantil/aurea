/**
 * Módulo de personal: reglas de comisión, devengo por turno atendido y liquidación quincenal.
 */

export {
  accrueForAppointment,
  createRule,
  listRules,
  listSalesTargets,
  listSettlements,
  paySettlement,
  pendingCommissions,
  type StaffContext,
  setSalesTarget,
  settle,
} from "./src/application/commission.ts";
export {
  type AccrualRow,
  assertNotSettled,
  assertPeriodNotSettled,
  assertRule,
  assertSettleable,
  assertSettlementPayable,
  type CommissionRule,
  computeCommission,
  type RuleKind,
  type RuleScope,
  resolveRule,
  ruleApplies,
  type SettlementPeriod,
  type SettlementSummary,
  settlementPeriod,
  summarizeSettlement,
} from "./src/domain/commission.ts";
export { staffRoutes } from "./src/interface/routes.ts";
