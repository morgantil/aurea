import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertEventTypes,
  assertWebhookUrl,
  MAX_WEBHOOK_ATTEMPTS,
  nextDeliveryState,
  webhookBackoffMs,
} from "./webhook.ts";

describe("assertWebhookUrl", () => {
  it("rechaza lo que no es http o https", () => {
    expect(() => assertWebhookUrl("ftp://algo")).toThrow(DomainError);
    expect(() => assertWebhookUrl("sin-protocolo.com")).toThrow(DomainError);
    expect(() => assertWebhookUrl("")).toThrow(DomainError);
  });

  it("acepta http y https", () => {
    expect(() => assertWebhookUrl("https://negocio.com/webhook")).not.toThrow();
    expect(() => assertWebhookUrl("http://localhost:4000/hook")).not.toThrow();
  });
});

describe("assertEventTypes", () => {
  it("rechaza una lista vacía o con elementos vacíos", () => {
    expect(() => assertEventTypes([])).toThrow(DomainError);
    expect(() => assertEventTypes(["ok", ""])).toThrow(DomainError);
    expect(() => assertEventTypes("scheduling.appointment.status_changed")).toThrow(DomainError);
  });

  it("acepta una lista con al menos un tipo", () => {
    expect(() => assertEventTypes(["scheduling.appointment.status_changed"])).not.toThrow();
  });
});

describe("webhookBackoffMs", () => {
  it("crece exponencialmente y no supera una hora", () => {
    expect(webhookBackoffMs(1)).toBe(60_000);
    expect(webhookBackoffMs(2)).toBe(120_000);
    expect(webhookBackoffMs(3)).toBe(240_000);
    expect(webhookBackoffMs(10)).toBe(3_600_000);
  });
});

describe("nextDeliveryState", () => {
  it("queda pendiente, con el próximo intento en el futuro, antes de agotar los intentos", () => {
    const estado = nextDeliveryState(1);
    expect(estado.status).toBe("pending");
    expect(estado.nextAttemptAt).not.toBeNull();
    expect((estado.nextAttemptAt as Date).getTime()).toBeGreaterThan(Date.now());
  });

  it("queda fallido, sin más intentos, al llegar al tope", () => {
    const estado = nextDeliveryState(MAX_WEBHOOK_ATTEMPTS);
    expect(estado).toEqual({ status: "failed", nextAttemptAt: null });
  });
});
