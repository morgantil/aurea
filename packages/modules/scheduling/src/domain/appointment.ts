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
    if (!findConflict(propuesta, input.busy)) libres.push(propuesta.startsAt);
    cursor += paso;
  }

  return libres;
}
