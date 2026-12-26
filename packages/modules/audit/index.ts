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
  exportLog,
  exportLogCsv,
  historyForEntity,
  type LogFilters,
  openSupportSession,
  purgeAuditLogBefore,
  type QuotaStatus,
  quotaStatus,
  record,
  recordAccess,
  searchLog,
  setQuota,
  verifyLogIntegrity,
} from "./src/application/audit.ts";
export { toCsv } from "./src/domain/export.ts";
export {
  type ChainedRow,
  computeLogHash,
  type IntegrityBreak,
  verifyChain,
} from "./src/domain/integrity.ts";
export { auditRoutes } from "./src/interface/routes.ts";
