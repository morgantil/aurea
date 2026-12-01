/**
 * Dominio de agenda.
 *
 * Reglas puras: qué turno es válido, qué transiciones de estado existen y cómo se calcula un
 * hueco. La superposición la garantiza la base; acá se valida lo que la base no puede saber.
 */
import { DomainError } from "@aurea/kernel";

export const APPOINTMENT_STATUSES = [
  "scheduled",
  "confirmed",
  "in_room",
  "attended",
  "no_show",
  "cancelled",
  "rescheduled",
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Estados que ocupan la agenda. Cancelar libera el horario. */
export function occupiesSlot(status: AppointmentStatus): boolean {
  return status !== "cancelled";
}

const TRANSICIONES: Record<AppointmentStatus, AppointmentStatus[]> = {
  scheduled: ["confirmed", "in_room", "cancelled", "no_show", "rescheduled"],
  confirmed: ["in_room", "cancelled", "no_show", "rescheduled"],
  in_room: ["attended", "cancelled"],
  attended: [],
  no_show: [],
  cancelled: [],
  rescheduled: [],
};

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return TRANSICIONES[from].includes(to);
}

export function assertTransition(from: AppointmentStatus, to: AppointmentStatus): void {
  if (!canTransition(from, to)) {
    throw new DomainError("PRECONDITION_FAILED", `no se puede pasar de ${from} a ${to}`, {
      from,
      to,
    });
  }
}

export interface AppointmentInput {
  startsAt: string;
  durationMinutes: number;
}

/**
 * Valida un turno antes de tocar la base.
 *
 * Se rechazan los turnos en el pasado por más de una hora: cargar algo de la semana pasada es un
 * error de tipeo, no un caso de uso.
 */
export function assertAppointmentInput(input: AppointmentInput, now = new Date()): void {
  const inicio = new Date(input.startsAt);
  if (Number.isNaN(inicio.getTime())) {
    throw new DomainError("VALIDATION_FAILED", "fecha de inicio inválida", {
      startsAt: input.startsAt,
    });
  }
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la duración debe ser mayor que cero");
  }
  const tolerancia = 60 * 60 * 1000;
  if (inicio.getTime() < now.getTime() - tolerancia) {
    throw new DomainError("VALIDATION_FAILED", "no se puede agendar en el pasado", {
      startsAt: input.startsAt,
    });
  }
}

export function endsAt(startsAt: string, durationMinutes: number): string {
  return new Date(new Date(startsAt).getTime() + durationMinutes * 60_000).toISOString();
}

export interface BusyInterval {
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
}

/**
 * Detecta si un turno se superpone con otro del mismo recurso.
 * La base lo impide igual; esto sirve para dar un mensaje útil antes de intentar.
 */
export function findConflict(
  candidate: { startsAt: string; endsAt: string },
  busy: BusyInterval[],
): BusyInterval | undefined {
  const inicio = new Date(candidate.startsAt).getTime();
  const fin = new Date(candidate.endsAt).getTime();

  return busy.find((intervalo) => {
    if (!occupiesSlot(intervalo.status)) return false;
    const otroInicio = new Date(intervalo.startsAt).getTime();
    const otroFin = new Date(intervalo.endsAt).getTime();
    return inicio < otroFin && otroInicio < fin;
  });
}

/** Huecos libres de una jornada, entre la apertura y el cierre. */
export function freeSlots(input: {
  dayStart: string;
  dayEnd: string;
  slotMinutes: number;
  busy: BusyInterval[];
  blocked?: BlockedInterval[];
  durationMinutes: number;
}): string[] {
  const libres: string[] = [];
  const paso = input.slotMinutes * 60_000;
  const finJornada = new Date(input.dayEnd).getTime();
  let cursor = new Date(input.dayStart).getTime();

  while (cursor + input.durationMinutes * 60_000 <= finJornada) {
    const propuesta = {
      startsAt: new Date(cursor).toISOString(),
      endsAt: new Date(cursor + input.durationMinutes * 60_000).toISOString(),
    };
    if (!findConflict(propuesta, input.busy) && !findBlock(propuesta, input.blocked ?? [])) {
      libres.push(propuesta.startsAt);
    }
    cursor += paso;
  }

  return libres;
}

// ---------------------------------------------------------------- horarios, bloqueos y feriados

export interface BlockedInterval {
  startsAt: string;
  endsAt: string;
}

function overlapsRange(
  a: { startsAt: string; endsAt: string },
  b: { startsAt: string; endsAt: string },
): boolean {
  const aInicio = new Date(a.startsAt).getTime();
  const aFin = new Date(a.endsAt).getTime();
  const bInicio = new Date(b.startsAt).getTime();
  const bFin = new Date(b.endsAt).getTime();
  return aInicio < bFin && bInicio < aFin;
}

/** ¿El candidato cae sobre algún bloqueo? */
export function findBlock(
  candidate: { startsAt: string; endsAt: string },
  blocks: BlockedInterval[],
): BlockedInterval | undefined {
  return blocks.find((bloqueo) => overlapsRange(candidate, bloqueo));
}

export interface BusinessHours {
  opensAt: string; // "HH:MM"
  closesAt: string; // "HH:MM"
}

/**
 * ¿El candidato entra dentro del horario de atención? Sin horario configurado, siempre entra: la
 * ausencia de configuración nunca es una restricción sorpresa.
 *
 * Simplificación deliberada: no cruza medianoche. Un horario de atención que pasa la medianoche
 * no es el caso común de un consultorio y queda fuera de esta historia.
 */
export function isWithinHours(
  candidate: { startsAt: string; endsAt: string },
  hours: BusinessHours | undefined,
): boolean {
  if (!hours) return true;
  const inicio = new Date(candidate.startsAt);
  const fin = new Date(candidate.endsAt);
  const minutosDesdeMedianoche = (fecha: Date) => fecha.getUTCHours() * 60 + fecha.getUTCMinutes();
  const aMinutos = (hora: string) => {
    const [h, m] = hora.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  return (
    minutosDesdeMedianoche(inicio) >= aMinutos(hours.opensAt) &&
    minutosDesdeMedianoche(fin) <= aMinutos(hours.closesAt)
  );
}

/**
 * Decide si un turno se puede agendar, considerando bloqueos, horario, feriado y día no laborable
 * del profesional (RRH-03: una excepción puntual también exige sobrecupo, igual que un feriado).
 *
 * Sin conflicto, se agenda sin pedir nada especial. Con conflicto, hace falta el permiso de
 * sobrecupo *y* un motivo — el permiso solo no alcanza, porque un sobrecupo sin motivo es
 * indistinguible de un error.
 */
export function assertBookable(
  candidate: { startsAt: string; endsAt: string },
  context: {
    blocks: BlockedInterval[];
    hours: BusinessHours | undefined;
    holiday: boolean;
    personalDayOff?: boolean;
  },
  overbook?: { allowOverbook: boolean; overbookReason?: string },
): void {
  const bloqueo = findBlock(candidate, context.blocks);
  const motivoConflicto = context.holiday
    ? "la sucursal tiene un feriado cargado ese día"
    : context.personalDayOff
      ? "el profesional no atiende ese día"
      : bloqueo
        ? "el horario elegido tiene un bloqueo"
        : !isWithinHours(candidate, context.hours)
          ? "el horario elegido está fuera del horario de atención"
          : null;

  if (!motivoConflicto) return;

  if (!overbook?.allowOverbook) {
    throw new DomainError("PRECONDITION_FAILED", motivoConflicto, { conflict: true });
  }
  if (!overbook.overbookReason?.trim()) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "agendar sobre un conflicto necesita el motivo del sobrecupo",
    );
  }
}
