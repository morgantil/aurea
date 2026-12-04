/**
 * El puerto elige el adaptador real solo si las tres variables de Twilio están completas
 * (`HU-054`). Cada caso se prueba en un módulo recién importado: `getMessagePort` cachea la
 * instancia, así que mezclar casos en el mismo módulo escondería el otro branch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.resetModules();
});

describe("getMessagePort", () => {
  it("sin las tres variables de Twilio, usa MemoryAdapter", async () => {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_API_KEY_SID;
    delete process.env.TWILIO_API_KEY_SECRET;
    vi.resetModules();

    const { getMessagePort, MemoryAdapter } = await import("./port.ts");
    expect(getMessagePort()).toBeInstanceOf(MemoryAdapter);
  });

  it("con las tres variables de Twilio completas, usa TwilioAdapter", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxx";
    process.env.TWILIO_API_KEY_SID = "SKyyy";
    process.env.TWILIO_API_KEY_SECRET = "secreto";
    vi.resetModules();

    const { getMessagePort, MemoryAdapter } = await import("./port.ts");
    expect(getMessagePort()).not.toBeInstanceOf(MemoryAdapter);
  });

  it("si falta una sola variable, sigue usando MemoryAdapter", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxx";
    process.env.TWILIO_API_KEY_SID = "SKyyy";
    delete process.env.TWILIO_API_KEY_SECRET;
    vi.resetModules();

    const { getMessagePort, MemoryAdapter } = await import("./port.ts");
    expect(getMessagePort()).toBeInstanceOf(MemoryAdapter);
  });
});
