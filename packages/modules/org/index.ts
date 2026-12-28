/**
 * Módulo de organización: entidades legales, sucursales, configuración y terminología.
 */

export {
  addHoliday,
  createBranch,
  createLegalEntity,
  deactivateBranch,
  fiscalConfigForBranch,
  getTerminology,
  type LegalEntityInput,
  listBranches,
  listHolidays,
  listLegalEntities,
  nextSequenceValue,
  type OrgContext,
  provisionOrg,
  removeHoliday,
  resolveSettings,
  resolveSettingsAnonimo,
  setCertificateExpiry,
  setSetting,
  setTerminology,
} from "./src/application/org.ts";
export {
  assertBranchInput,
  assertCanDeleteBranch,
  assertHolidayInput,
  type BranchInput,
  type CertificateStatus,
  canIssueInvoice,
  certificateStatus,
  DEFAULT_TERMINOLOGY,
  formatSequence,
  type HolidayInput,
  type ResolvedSetting,
  resolveSetting,
  resolveTerminology,
  type ScopeType,
  type SettingRow,
} from "./src/domain/org.ts";
export { orgRoutes } from "./src/interface/routes.ts";
