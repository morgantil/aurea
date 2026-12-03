/**
 * Módulo de archivos: carga validada, enlaces firmados y borrado lógico.
 */

export {
  type DocumentsContext,
  deleteDocument,
  getDocument,
  listDocuments,
  patientOwnedDocuments,
  readDocumentByKey,
  setPhotoSharing,
  sharedPhotoGallery,
  uploadDocument,
} from "./src/application/document.ts";
export {
  getStorage,
  LocalStorage,
  type StoragePort,
  setStorage,
  sha256Hex,
} from "./src/application/storage.ts";
export {
  assertOwnedBy,
  canServe,
  checkUpload,
  linkExpiry,
  MAX_BYTES,
  MAX_BYTES_IMAGE,
  sanitizeFilename,
  storageKey,
  TIPOS_PERMITIDOS,
  type UploadCheck,
  type UploadInput,
} from "./src/domain/document.ts";
export { documentsRoutes } from "./src/interface/routes.ts";
