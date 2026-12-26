/**
 * Módulo de clientes: alta, búsqueda, duplicados, etiquetas y consentimiento.
 */

export {
  activeConsentDocument,
  activeConsentDocuments,
  listConsentDocuments,
  publishConsentDocument,
  signConsentDocument,
} from "./src/application/consent-document.ts";
export {
  anonymizePatient,
  assertCanBook,
  assertPatientInCartera,
  assignOwner,
  assignOwnerBulk,
  assignTag,
  type CreatePatientResult,
  type CrmContext,
  canContactPatient,
  changePatientStatus,
  createPatient,
  createTag,
  getPatient,
  listTags,
  type MergeResult,
  mergePatients,
  patientTaxId,
  type SearchInput,
  searchPatients,
  setConsent,
  undoMergePatients,
  updatePatientContact,
} from "./src/application/patient.ts";
export {
  assertMergeable,
  assertPatientInput,
  type ConsentKind,
  type ConsentMap,
  canBook,
  canContact,
  type DuplicateMatch,
  findDuplicates,
  nameKey,
  normalizeDocument,
  normalizeEmail,
  normalizePhone,
  PATIENT_STATUSES,
  type PatientInput,
  type PatientStatus,
} from "./src/domain/patient.ts";
export { crmRoutes } from "./src/interface/routes.ts";
