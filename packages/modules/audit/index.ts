/**
 * Módulo de auditoría, soporte y cuotas.
 */
export {
  type AuditContext,
  type AuditEntry,
  type AuditRow,
  activeSupportSession,
  activityForUser,
  closeSupportSession,
  consumeQuota,
  countDistinctActors,
  historyForEntity,
  openSupportSession,
  type QuotaStatus,
  quotaStatus,
  record,
  recordAccess,
  setQuota,
  verifyLogIntegrity,
} from "./src/application/audit.ts";
export {
  type ChainedRow,
  computeLogHash,
  type IntegrityBreak,
  verifyChain,
} from "./src/domain/integrity.ts";
export { auditRoutes } from "./src/interface/routes.ts";
