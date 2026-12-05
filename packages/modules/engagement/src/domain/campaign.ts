/**
 * Dominio de campañas (RET-05).
 *
 * Una campaña es segmento + plantilla + programación. No reinventa el envío: cada destinatario
 * termina siendo un mensaje real de `comms`, así que las reglas de consentimiento y supresión
 * no se repiten acá — las aplica `enqueueMessage` por construcción.
 */
import { DomainError } from "@aurea/kernel";

export const CAMPAIGN_CHANNELS = ["email", "sms", "whatsapp"] as const;
export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];

export function assertChannel(channel: unknown): asserts channel is CampaignChannel {
  if (typeof channel !== "string" || !CAMPAIGN_CHANNELS.includes(channel as CampaignChannel)) {
    throw new DomainError("VALIDATION_FAILED", `canal de campaña desconocido: ${String(channel)}`);
  }
}

export function assertName(name: unknown): asserts name is string {
  if (typeof name !== "string" || !name.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la campaña necesita un nombre");
  }
}

export const CAMPAIGN_STATUSES = ["draft", "sending", "sent"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Una campaña se lanza una sola vez: solo se puede enviar desde `draft`. */
export function assertSendable(status: CampaignStatus): void {
  if (status !== "draft") {
    throw new DomainError("CONFLICT", "esta campaña ya fue enviada");
  }
}
