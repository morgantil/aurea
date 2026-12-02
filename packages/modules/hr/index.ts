/**
 * Módulo de recursos humanos: fichaje del personal.
 *
 * Única superficie pública: los casos de uso y el registro de rutas. Nadie importa archivos
 * internos de este módulo.
 */

export {
  correctTimeEntry,
  type HrContext,
  listTimeEntries,
  recordTimeEntry,
} from "./src/application/time-entry.ts";
export {
  assertCorrectionReason,
  TIME_ENTRY_KINDS,
  type TimeEntryKind,
} from "./src/domain/time-entry.ts";
export { hrRoutes } from "./src/interface/routes.ts";
