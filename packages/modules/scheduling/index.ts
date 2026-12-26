/**
 * Módulo de agenda: turnos, recursos, profesionales y disponibilidad.
 */

export {
  agendaForDay,
  assertAppointmentBookable,
  availability,
  type CreateAppointmentInput,
  changeAppointmentStatus,
  checkAvailability,
  createAppointment,
  getAppointmentSlot,
  hasFutureAppointments,
  rescheduleAppointment,
  type SchedulingContext,
  waitlistMatches,
} from "./src/application/appointment.ts";
export {
  type CancellationPolicySummary,
  deactivateCancellationPolicy,
  listCancellationPolicies,
  resolveCancellationPolicy,
  setCancellationPolicy,
} from "./src/application/cancellation-policy.ts";
export { changeProfessionalStatus, createProfessional } from "./src/application/professionals.ts";
export {
  APPOINTMENT_STATUSES,
  type AppointmentInput,
  type AppointmentStatus,
  assertAppointmentInput,
  assertTransition,
  type BusyInterval,
  canTransition,
  endsAt,
  findConflict,
  freeSlots,
  occupiesSlot,
} from "./src/domain/appointment.ts";
export { schedulingRoutes } from "./src/interface/routes.ts";
