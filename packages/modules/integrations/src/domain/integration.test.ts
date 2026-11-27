import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertConnectable,
  assertSignature,
  backoffMs,
  canDisconnect,
  isRetryable,
  PROVIDERS,
  providerSpec,
  toCalendarEvent,
} from "./integration.ts";

describe("catálogo de proveedores", () => {
  it("conoce los cuatro tipos", () => {
    expect(providerSpec("google_calendar").kind).toBe("calendar");
    expect(providerSpec("mercadopago").kind).toBe("payments");
    expect(providerSpec("whatsapp_business").kind).toBe("messaging");
    expect(providerSpec("afip").kind).toBe("fiscal");
    expect(Object.keys(PROVIDERS).length).toBeGreaterThanOrEqual(4);
  });

  it("un proveedor inventado no existe", () => {
    expect(() => providerSpec("inventado")).toThrow(DomainError);
  });
});

describe("conexión", () => {
  it("exige la configuración del proveedor", () => {
    expect(() => assertConnectable("google_calendar", {}, "vault://cal")).toThrow(/configuración/);
    expect(() => assertConnectable("afip", { cuit: "20111111112" }, "vault://afip")).toThrow(
      /configuración/,
    );
    expect(() =>
      assertConnectable("afip", { cuit: "20111111112", puntoVenta: "1" }, "vault://afip"),
    ).not.toThrow();
  });

  it("exige una referencia al secreto, no el secreto", () => {
    expect(() => assertConnectable("stripe", { accountId: "acct_1" }, "")).toThrow(
      /referencia al secreto/,
    );
  });

  it("rechaza secretos pegados en la configuración", () => {
    expect(() =>
      assertConnectable("stripe", { accountId: "acct_1", apiKey: "sk_live_123" }, "vault://stripe"),
    ).toThrow(/no se guardan secretos/);
    expect(() =>
      assertConnectable("stripe", { accountId: "acct_1", clientSecret: "abc" }, "vault://stripe"),
    ).toThrow(/no se guardan secretos/);
  });

  it("una conexión activa se puede desconectar", () => {
    expect(canDisconnect("connected")).toBe(true);
    expect(canDisconnect("disconnected")).toBe(false);
  });
});

describe("evento de calendario", () => {
  it("arma el título y no lleva datos clínicos", () => {
    const evento = toCalendarEvent({
      patientName: "Ana Gómez",
      serviceName: "Limpieza facial",
      professionalName: "Dra. Ruiz",
      branchName: "Sede Centro",
      startsAt: "2026-06-01T13:00:00Z",
      endsAt: "2026-06-01T14:00:00Z",
    });
    expect(evento.title).toBe("Ana Gómez — Limpieza facial");
    expect(evento.description).toBe("Profesional: Dra. Ruiz");
    expect(evento.description).not.toMatch(/diagn|alerg|tratamiento/i);
    expect(evento.location).toBe("Sede Centro");
  });
});

describe("fallos y reintentos", () => {
  it("un problema de credenciales no se reintenta", () => {
    expect(isRetryable("401 Unauthorized")).toBe(false);
    expect(isRetryable("invalid credentials")).toBe(false);
    expect(isRetryable("timeout de conexión")).toBe(true);
  });

  it("la espera crece y tiene techo de una hora", () => {
    expect(backoffMs(1)).toBe(60_000);
    expect(backoffMs(2)).toBe(120_000);
    expect(backoffMs(10)).toBe(3_600_000);
  });

  it("una firma inválida se rechaza", () => {
    expect(() => assertSignature(false, "mercadopago")).toThrow(/firma/);
    expect(() => assertSignature(true, "mercadopago")).not.toThrow();
  });
});
