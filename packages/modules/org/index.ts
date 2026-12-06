/**
 * Módulo de organización: entidades legales, sucursales, configuración y terminología.
 */

export {
  createBranch,
  createLegalEntity,
  deactivateBranch,
  getTerminology,
  type LegalEntityInput,
  listBranches,
  listLegalEntities,
  nextSequenceValue,
  type OrgContext,
  provisionOrg,
  resolveSettings,
  setSetting,
  setTerminology,
} from "./src/application/org.ts";
export {
  assertBranchInput,
  assertCanDeleteBranch,
  type BranchInput,
  DEFAULT_TERMINOLOGY,
  formatSequence,
  type ResolvedSetting,
  resolveSetting,
  resolveTerminology,
  type ScopeType,
  type SettingRow,
} from "./src/domain/org.ts";
export { orgRoutes } from "./src/interface/routes.ts";
