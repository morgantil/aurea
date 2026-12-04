/**
 * Dominio de comunicación.
 *
 * Tres reglas antes de que un mensaje salga:
 *  1. **sin consentimiento no hay marketing**;
 *  2. no se molesta fuera del horario razonable;
 *  3. una plantilla con datos faltantes no se envía: se rechaza al encolar.
 */
import { DomainError } from "@aurea/kernel";

export type Channel = "email" | "sms" | "whatsapp" | "internal";
export type MessageKind = "transactional" | "marketing" | "clinical";
export type MessageStatus =
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "bounced"
  | "failed"
  | "suppressed"
  | "cancelled";

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

export interface RenderResult {
  subject?: string;
  body: string;
  usedVars: string[];
}

/**
 * Reemplaza los marcadores `{{variable}}` y falla si falta alguno.
 * Enviar "Hola {{nombre}}" a un paciente es peor que no enviar nada.
 */
export function renderTemplate(
  template: { subject?: string | null; body: string },
  vars: Record<string, string>,
): RenderResult {
  const usados: string[] = [];
  const faltantes: string[] = [];

  const reemplazar = (texto: string): string =>
    texto.replace(PLACEHOLDER, (_coincidencia, clave: string) => {
      usados.push(clave);
      const valor = vars[clave];
      if (valor === undefined || valor === null || valor.trim() === "") {
        faltantes.push(clave);
        return "";
      }
      return valor;
    });

  const cuerpo = reemplazar(template.body);
  const asunto = template.subject ? reemplazar(template.subject) : undefined;

  if (faltantes.length > 0) {
    throw new DomainError("VALIDATION_FAILED", "faltan datos para completar la plantilla", {
      missing: [...new Set(faltantes)],
    });
  }

  return {
    ...(asunto !== undefined ? { subject: asunto } : {}),
    body: cuerpo,
    usedVars: [...new Set(usados)],
  };
}

export interface SuppressionInput {
  patientStatus: string;
  consents: Record<string, boolean>;
  kind: MessageKind;
  channel: Channel;
}

export interface Suppression {
  send: boolean;
  reason?: string;
}

/** Decide si el mensaje se puede enviar. La transaccional no requiere consentimiento, salvo baja. */
export function shouldSend(input: SuppressionInput): Suppression {
  if (input.patientStatus === "do_not_contact") {
    return { send: false, reason: "el cliente pidió no ser contactado" };
  }
  if (input.kind === "transactional") {
    return { send: true };
  }
  const clave = input.channel === "email" ? "email" : input.kind;
  if (input.consents[clave] === true || input.consents[input.kind] === true) {
    return { send: true };
  }
  return { send: false, reason: `sin consentimiento para ${input.kind} por ${input.channel}` };
}

// ---------------------------------------------------------------- horario

export interface QuietHours {
  fromHour: number;
  toHour: number;
}

/**
 * Horario de silencio para marketing: de 21 a 9 por defecto.
 * La transaccional no se restringe: una confirmación de turno a las 7 de la mañana es esperada.
 */
export function inQuietHours(
  when: Date,
  kind: MessageKind,
  quiet: QuietHours = { fromHour: 21, toHour: 9 },
): boolean {
  if (kind !== "marketing") return false;
  const hora = when.getUTCHours();
  if (quiet.fromHour <= quiet.toHour) {
    return hora >= quiet.fromHour && hora < quiet.toHour;
  }
  return hora >= quiet.fromHour || hora < quiet.toHour;
}

/**
 * Ajusta el envío: si cae en horario de silencio, se mueve a la hora de apertura.
 * Nunca se descarta, solo se posterga.
 */
export function adjustForQuietHours(
  when: Date,
  kind: MessageKind,
  quiet: QuietHours = { fromHour: 21, toHour: 9 },
): Date {
  if (!inQuietHours(when, kind, quiet)) return when;
  const ajustado = new Date(when);
  ajustado.setUTCHours(quiet.toHour, 0, 0, 0);
  if (when.getUTCHours() >= quiet.fromHour) {
    ajustado.setUTCDate(ajustado.getUTCDate() + 1);
  }
  return ajustado;
}

// ---------------------------------------------------------------- reintentos

export const MAX_ATTEMPTS = 5;

export function backoffMs(attempts: number): number {
  return 30_000 * 2 ** Math.max(0, attempts - 1);
}

export function shouldRetry(attempts: number, error?: string): boolean {
  if (attempts >= MAX_ATTEMPTS) return false;
  // un error de dirección inválida no se arregla reintentando
  if (error && /invalid|no existe|bounced|hard bounce/i.test(error)) return false;
  return true;
}

/** Momento del próximo intento. */
export function nextAttemptAt(attempts: number, now = new Date()): string {
  return new Date(now.getTime() + backoffMs(attempts)).toISOString();
}

/** Los recordatorios de turno se mandan 24 h antes por defecto. */
export function reminderTime(appointmentStart: string, hoursBefore = 24): string {
  return new Date(new Date(appointmentStart).getTime() - hoursBefore * 3600_000).toISOString();
}
