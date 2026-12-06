/**
 * Dominio de webhooks salientes (INT-02).
 *
 * Los tipos de evento a los que se suscribe no son un catálogo propio: son los mismos `type` que
 * ya publica `events.outbox_event` en todo el sistema.
 */
import { DomainError } from "@aurea/kernel";

export function assertWebhookUrl(url: unknown): asserts url is string {
  if (typeof url !== "string" || !/^https?:\/\/.+/.test(url)) {
    throw new DomainError("VALIDATION_FAILED", "la URL del webhook tiene que ser http o https");
  }
}

export function assertEventTypes(eventTypes: unknown): asserts eventTypes is string[] {
  if (
    !Array.isArray(eventTypes) ||
    eventTypes.length === 0 ||
    !eventTypes.every((tipo) => typeof tipo === "string" && tipo.trim().length > 0)
  ) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "eventTypes tiene que ser una lista con al menos un tipo de evento",
    );
  }
}

export const MAX_WEBHOOK_ATTEMPTS = 5;

/** Mismo retroceso que ya usan los adaptadores externos: hasta una hora entre intentos. */
export function webhookBackoffMs(attempt: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, attempt - 1), 3_600_000);
}

export type WebhookDeliveryStatus = "pending" | "delivered" | "failed";

/** INT-02: "agotados los intentos, queda fallido" — no se reintenta para siempre. */
export function nextDeliveryState(attempts: number): {
  status: WebhookDeliveryStatus;
  nextAttemptAt: Date | null;
} {
  if (attempts >= MAX_WEBHOOK_ATTEMPTS) {
    return { status: "failed", nextAttemptAt: null };
  }
  return { status: "pending", nextAttemptAt: new Date(Date.now() + webhookBackoffMs(attempts)) };
}
