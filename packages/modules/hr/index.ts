/**
 * Módulo de recursos humanos: fichaje y evaluación de desempeño del personal.
 *
 * Única superficie pública: los casos de uso y el registro de rutas. Nadie importa archivos
 * internos de este módulo.
 */

export {
  listPerformanceReviews,
  recordPerformanceReview,
} from "./src/application/performance-review.ts";
export {
  correctTimeEntry,
  type HrContext,
  listTimeEntries,
  recordTimeEntry,
} from "./src/application/time-entry.ts";
export {
  assertCriteria,
  assertPeriod,
  type PerformanceCriterion,
} from "./src/domain/performance-review.ts";
export {
  assertCorrectionReason,
  TIME_ENTRY_KINDS,
  type TimeEntryKind,
} from "./src/domain/time-entry.ts";
export { hrRoutes } from "./src/interface/routes.ts";
