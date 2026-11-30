/**
 * Módulo del portal: acceso por enlace, turnos y cuenta corriente para el paciente.
 */

export {
  appointments,
  authenticate,
  book,
  bookableServices,
  cancel,
  issueToken,
  type PortalSession,
  profile,
  reschedule,
  revokeToken,
} from "./src/application/portal.ts";
export { setup } from "./src/application/setup.ts";
export {
  assertActiveLimit,
  assertBookable,
  assertTokenUsable,
  BOOKING_HOURS,
  type BookingInput,
  CAMPOS_OCULTOS,
  canCancelFromPortal,
  canPatientBook,
  expiryFor,
  MAX_ACTIVE_APPOINTMENTS,
  MAX_DAYS_AHEAD,
  projectForPatient,
  SESSION_HOURS,
  type TokenRecord,
  type TokenState,
  tokenState,
} from "./src/domain/portal.ts";
export { portalRoutes } from "./src/interface/routes.ts";
