/**
 * Módulo de fichas clínicas: plantillas, firmas inmutables, enmiendas y auditoría de acceso.
 */

export {
  accessTrail,
  amendRecord,
  assertSignedIntact,
  createTemplate,
  getTemplateVersion,
  listTemplates,
  openRecord,
  publishTemplateVersion,
  type RecordsContext,
  recordHistory,
  saveDraft,
  signRecord,
  startRecord,
} from "./src/application/record.ts";
export {
  type AccessAction,
  assertBreakGlassReason,
  assertContentValid,
  assertEditable,
  assertSignable,
  CAMPOS_SENSIBLES,
  canSign,
  decideAccess,
  type RecordStatus,
  redactForLog,
  type TemplateDefinition,
  type TemplateField,
  validateContent,
} from "./src/domain/record.ts";
export { recordsRoutes } from "./src/interface/routes.ts";
