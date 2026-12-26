/**
 * Módulo de retención: plazos legales, bloqueo judicial, anonimización y exportación.
 */

export {
  activeHolds,
  anonymizePatientData,
  expiryReport,
  exportPatient,
  listPolicies,
  placeHold,
  type RetentionContext,
  releaseHold,
  retentionLog,
  sweepAuditRetention,
  sweepRetention,
  upsertPolicy,
} from "./src/application/retention.ts";
export {
  anonymizePatient,
  anonymizeText,
  assertHoldReason,
  assertPolicy,
  assertReleasable,
  type Eligibility,
  eligibility,
  expiryDate,
  hasActiveHold,
  isExpired,
  type Policy,
  type RetentionAction,
  type RetentionEntity,
  retentionCutoff,
} from "./src/domain/retention.ts";
export { retentionRoutes } from "./src/interface/routes.ts";
