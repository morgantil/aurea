/**
 * Cliente de agenda avanzada: recursos (AGE-04), series (AGE-12), lista de espera (AGE-13) y
 * check-in / sala de espera (AGE-10, AGE-11).
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface EntradaSalaDeEspera {
  id: string;
  patient_id: string;
  patient_name: string;
  appointment_id: string | null;
  kind: "appointment" | "walk_in";
  ticket_number: number;
  status: "waiting" | "called";
  checked_in_at: string;
  called_at: string | null;
}

export function registrarLlegada(
  sesion: Sesion,
  input: { branchId: string; patientId: string; appointmentId?: string },
) {
  return pedir<{ id: string; ticketNumber: number }>(sesion, "/v1/scheduling/checkins", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function salaDeEspera(sesion: Sesion, branchId: string) {
  return pedir<{ entries: EntradaSalaDeEspera[] }>(
    sesion,
    `/v1/scheduling/checkins?branchId=${branchId}`,
  );
}

export function llamarSiguiente(sesion: Sesion, checkinId: string) {
  return pedir<{ id: string; status: string }>(
    sesion,
    `/v1/scheduling/checkins/${checkinId}/call`,
    {
      method: "POST",
    },
  );
}

export function completarCheckin(sesion: Sesion, checkinId: string) {
  return pedir<{ id: string; status: string }>(
    sesion,
    `/v1/scheduling/checkins/${checkinId}/complete`,
    { method: "POST" },
  );
}

export interface Recurso {
  id: string;
  name: string;
  kind: "room" | "equipment" | "chair";
  active: boolean;
}

export function recursos(sesion: Sesion, branchId: string) {
  return pedir<{ resources: Recurso[] }>(sesion, `/v1/scheduling/resources?branchId=${branchId}`);
}

export function crearRecurso(
  sesion: Sesion,
  input: { branchId: string; name: string; kind: Recurso["kind"] },
) {
  return pedir<{ resourceId: string }>(sesion, "/v1/scheduling/resources", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface OcurrenciaSerie {
  id: string;
  series_index: number;
  starts_at: string;
  ends_at: string;
  status: string;
}

export function crearSerie(
  sesion: Sesion,
  input: {
    branchId: string;
    patientId: string;
    serviceId: string;
    professionalId: string;
    resourceId?: string;
    startsAt: string;
    durationMinutes: number;
    intervalWeeks: number;
    occurrences: number;
  },
) {
  return pedir<{
    seriesId: string;
    created: { appointmentId: string; startsAt: string }[];
    skipped: { startsAt: string; reason: string }[];
  }>(sesion, "/v1/scheduling/appointments/series", { method: "POST", body: JSON.stringify(input) });
}

export function ocurrenciasDeSerie(sesion: Sesion, seriesId: string) {
  return pedir<{ occurrences: OcurrenciaSerie[] }>(
    sesion,
    `/v1/scheduling/appointments/series/${seriesId}`,
  );
}

export function cancelarSerie(sesion: Sesion, seriesId: string, reason?: string) {
  return pedir<{ cancelled: number }>(
    sesion,
    `/v1/scheduling/appointments/series/${seriesId}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export interface EntradaEspera {
  id: string;
  patient_id: string;
  patient_name: string;
  service_id: string;
  professional_id: string | null;
  preferred_weekdays: number[];
  preferred_from: string;
  preferred_to: string;
  created_at: string;
}

export interface CoincidenciaEspera {
  id: string;
  patient_id: string;
  patient_name: string;
  professional_id: string | null;
  created_at: string;
}

export function anotarEnEspera(
  sesion: Sesion,
  input: {
    branchId: string;
    patientId: string;
    serviceId: string;
    professionalId?: string;
    preferredWeekdays: number[];
    preferredFrom: string;
    preferredTo: string;
  },
) {
  return pedir<{ id: string }>(sesion, "/v1/scheduling/waitlist", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listaDeEspera(sesion: Sesion, branchId: string) {
  return pedir<{ entries: EntradaEspera[] }>(
    sesion,
    `/v1/scheduling/waitlist?branchId=${branchId}`,
  );
}

export function coincidenciasDeEspera(
  sesion: Sesion,
  input: { branchId: string; professionalId?: string; startsAt: string; endsAt: string },
) {
  const query = new URLSearchParams({
    branchId: input.branchId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    ...(input.professionalId ? { professionalId: input.professionalId } : {}),
  });
  return pedir<{ matches: CoincidenciaEspera[] }>(
    sesion,
    `/v1/scheduling/waitlist/matches?${query}`,
  );
}

export function cancelarEspera(sesion: Sesion, id: string) {
  return pedir<{ id: string; status: string }>(sesion, `/v1/scheduling/waitlist/${id}/cancel`, {
    method: "POST",
  });
}
