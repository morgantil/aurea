/**
 * Cliente de comunicación.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Plantilla {
  id: string;
  code: string;
  channel: string;
  kind: string;
  subject: string | null;
  body: string;
  active: boolean;
}

export interface Mensaje {
  id: string;
  channel: string;
  kind: string;
  template_code: string | null;
  status: string;
  subject: string | null;
  sent_at: string | null;
  scheduled_at: string;
  attempts: number;
  last_error: string | null;
  suppression_reason: string | null;
  created_at: string;
}

export function plantillas(sesion: Sesion) {
  return pedir<{ templates: Plantilla[] }>(sesion, "/v1/comms/templates");
}

export function crearPlantilla(
  sesion: Sesion,
  input: { code: string; channel: string; kind: string; subject?: string; body: string },
) {
  return pedir<{ templateId: string }>(sesion, "/v1/comms/templates", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function encolar(
  sesion: Sesion,
  input: {
    patientId: string;
    channel: string;
    templateCode: string;
    vars: Record<string, string>;
    kind?: string;
    scheduledAt?: string;
  },
) {
  return pedir<{ messageId: string; status: string; reason?: string }>(
    sesion,
    "/v1/comms/messages",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function despachar(sesion: Sesion, limit = 20) {
  return pedir<{ taken: number; sent: number; failed: number }>(sesion, "/v1/comms/dispatch", {
    method: "POST",
    body: JSON.stringify({ limit }),
  });
}

export function mensajesDelPaciente(sesion: Sesion, patientId: string) {
  return pedir<{ messages: Mensaje[] }>(sesion, `/v1/comms/patients/${patientId}/messages`);
}

export interface MensajeDeHilo {
  id: string;
  direction: "inbound" | "outbound";
  body: string;
  address: string | null;
  status: string | null;
  createdAt: string;
}

/** Bandeja de conversaciones (COM-08, HU-061/HU-065): entrantes y salientes de un canal, en orden. */
export function hiloDeConversacion(sesion: Sesion, patientId: string, channel: string) {
  return pedir<{ thread: MensajeDeHilo[] }>(
    sesion,
    `/v1/comms/conversations/${patientId}/${channel}`,
  );
}

export function responderEnHilo(sesion: Sesion, patientId: string, channel: string, body: string) {
  return pedir<{ messageId: string; status: string; reason?: string }>(
    sesion,
    `/v1/comms/conversations/${patientId}/${channel}/reply`,
    { method: "POST", body: JSON.stringify({ body }) },
  );
}

export function textoEstado(status: string): string {
  const mapa: Record<string, string> = {
    queued: "En cola",
    sending: "Enviando",
    sent: "Enviado",
    failed: "Falló",
    suppressed: "Suprimido",
    cancelled: "Cancelado",
  };
  return mapa[status] ?? status;
}

export function textoCanal(channel: string): string {
  const mapa: Record<string, string> = {
    email: "Correo",
    sms: "SMS",
    whatsapp: "WhatsApp",
    internal: "Interno",
  };
  return mapa[channel] ?? channel;
}
