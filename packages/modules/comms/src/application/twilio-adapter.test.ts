/**
 * Pruebas del adaptador de Twilio: nunca le pegan a la API real, `fetch` se reemplaza en cada
 * prueba (ver `HU-054`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TwilioAdapter } from "./twilio-adapter.ts";

const ORIGINAL_FETCH = globalThis.fetch;
const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  delete process.env.TWILIO_SMS_FROM;
  delete process.env.TWILIO_WHATSAPP_FROM;
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  process.env = { ...ORIGINAL_ENV };
});

function mockFetch(respuesta: { ok: boolean; status?: number; body: unknown }) {
  const llamadas: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return {
      ok: respuesta.ok,
      status: respuesta.status ?? (respuesta.ok ? 200 : 400),
      json: async () => respuesta.body,
    } as Response;
  }) as typeof fetch;
  return llamadas;
}

describe("TwilioAdapter", () => {
  it("manda un whatsapp al sandbox compartido por defecto", async () => {
    const llamadas = mockFetch({ ok: true, body: { sid: "SM123" } });
    const adaptador = new TwilioAdapter("ACxxx", "SKyyy", "secreto");

    const resultado = await adaptador.send({
      channel: "whatsapp",
      to: "+5491100000000",
      body: "hola",
    });

    expect(resultado.providerId).toBe("SM123");
    expect(llamadas).toHaveLength(1);
    const llamada = llamadas[0];
    if (!llamada) throw new Error("se esperaba una llamada a fetch");
    expect(llamada.url).toBe("https://api.twilio.com/2010-04-01/Accounts/ACxxx/Messages.json");
    const cuerpo = new URLSearchParams(llamada.init.body as string);
    expect(cuerpo.get("From")).toBe("whatsapp:+14155238886");
    expect(cuerpo.get("To")).toBe("whatsapp:+5491100000000");
    const auth = (llamada.init.headers as Record<string, string>).Authorization;
    expect(auth).toBe(`Basic ${Buffer.from("SKyyy:secreto").toString("base64")}`);
  });

  it("usa TWILIO_WHATSAPP_FROM si está configurado, en vez del sandbox", async () => {
    process.env.TWILIO_WHATSAPP_FROM = "whatsapp:+5491111111111";
    const llamadas = mockFetch({ ok: true, body: { sid: "SM1" } });
    const adaptador = new TwilioAdapter("ACxxx", "SKyyy", "secreto");

    await adaptador.send({ channel: "whatsapp", to: "+5491100000000", body: "hola" });

    const llamada = llamadas[0];
    if (!llamada) throw new Error("se esperaba una llamada a fetch");
    const cuerpo = new URLSearchParams(llamada.init.body as string);
    expect(cuerpo.get("From")).toBe("whatsapp:+5491111111111");
  });

  it("sin TWILIO_SMS_FROM, un sms falla limpio sin llamar a Twilio", async () => {
    const llamadas = mockFetch({ ok: true, body: {} });
    const adaptador = new TwilioAdapter("ACxxx", "SKyyy", "secreto");

    await expect(
      adaptador.send({ channel: "sms", to: "+5491100000000", body: "hola" }),
    ).rejects.toThrow(/TWILIO_SMS_FROM/);
    expect(llamadas).toHaveLength(0);
  });

  it("con TWILIO_SMS_FROM, un sms sale con ese número de origen", async () => {
    process.env.TWILIO_SMS_FROM = "+5491122223333";
    const llamadas = mockFetch({ ok: true, body: { sid: "SM2" } });
    const adaptador = new TwilioAdapter("ACxxx", "SKyyy", "secreto");

    await adaptador.send({ channel: "sms", to: "+5491100000000", body: "hola" });

    const llamada = llamadas[0];
    if (!llamada) throw new Error("se esperaba una llamada a fetch");
    const cuerpo = new URLSearchParams(llamada.init.body as string);
    expect(cuerpo.get("From")).toBe("+5491122223333");
    expect(cuerpo.get("To")).toBe("+5491100000000");
  });

  it("email e internal no le piden nada a Twilio", async () => {
    const llamadas = mockFetch({ ok: true, body: {} });
    const adaptador = new TwilioAdapter("ACxxx", "SKyyy", "secreto");

    await expect(
      adaptador.send({ channel: "email", to: "x@test.com", body: "hola" }),
    ).rejects.toThrow(/no existe/);
    await expect(adaptador.send({ channel: "internal", to: "x", body: "hola" })).rejects.toThrow(
      /no existe/,
    );
    expect(llamadas).toHaveLength(0);
  });

  it("un rechazo de Twilio se traduce en un error con el motivo real", async () => {
    mockFetch({ ok: false, status: 400, body: { message: "The 'To' number is not valid" } });
    const adaptador = new TwilioAdapter("ACxxx", "SKyyy", "secreto");

    await expect(adaptador.send({ channel: "whatsapp", to: "+1", body: "hola" })).rejects.toThrow(
      /not valid/,
    );
  });
});
