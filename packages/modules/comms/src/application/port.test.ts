/**
 * El puerto elige el adaptador real por canal, de forma independiente (`HU-054` para
 * `whatsapp`/`sms` con Twilio, `HU-064` para `email` con SendGrid). Cada caso se prueba en un
 * módulo recién importado: `getMessagePort` cachea la instancia, así que mezclar casos en el
 * mismo módulo escondería el otro branch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  globalThis.fetch = ORIGINAL_FETCH;
  vi.resetModules();
});

function mockFetch(body: unknown = {}) {
  const llamadas: string[] = [];
  globalThis.fetch = vi.fn(async (url: string | URL) => {
    llamadas.push(String(url));
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => body,
      text: async () => "",
    } as Response;
  }) as typeof fetch;
  return llamadas;
}

describe("getMessagePort", () => {
  it("sin ninguna credencial, todos los canales se simulan", async () => {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_API_KEY_SID;
    delete process.env.TWILIO_API_KEY_SECRET;
    delete process.env.SENDGRID_API_KEY;
    delete process.env.SENDGRID_FROM_EMAIL;
    vi.resetModules();

    const { getMessagePort } = await import("./port.ts");
    const puerto = getMessagePort();
    const whatsapp = await puerto.send({ channel: "whatsapp", to: "+5491100000000", body: "x" });
    const email = await puerto.send({ channel: "email", to: "x@x.test", body: "x" });
    expect(whatsapp.providerId).toMatch(/^mem-/);
    expect(email.providerId).toMatch(/^mem-/);
  });

  it("con Twilio completo pero sin SendGrid, whatsapp va a Twilio y email se simula", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxx";
    process.env.TWILIO_API_KEY_SID = "SKyyy";
    process.env.TWILIO_API_KEY_SECRET = "secreto";
    delete process.env.SENDGRID_API_KEY;
    delete process.env.SENDGRID_FROM_EMAIL;
    vi.resetModules();
    const llamadas = mockFetch({ sid: "SM1" });

    const { getMessagePort } = await import("./port.ts");
    const puerto = getMessagePort();
    const whatsapp = await puerto.send({ channel: "whatsapp", to: "+5491100000000", body: "x" });
    const email = await puerto.send({ channel: "email", to: "x@x.test", body: "x" });

    expect(whatsapp.providerId).toBe("SM1");
    expect(llamadas).toEqual(["https://api.twilio.com/2010-04-01/Accounts/ACxxx/Messages.json"]);
    expect(email.providerId).toMatch(/^mem-/);
  });

  it("con SendGrid completo pero sin Twilio, email va a SendGrid y whatsapp se simula", async () => {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_API_KEY_SID;
    delete process.env.TWILIO_API_KEY_SECRET;
    process.env.SENDGRID_API_KEY = "clave";
    process.env.SENDGRID_FROM_EMAIL = "no-reply@negocio.test";
    vi.resetModules();
    const llamadas = mockFetch();

    const { getMessagePort } = await import("./port.ts");
    const puerto = getMessagePort();
    const whatsapp = await puerto.send({ channel: "whatsapp", to: "+5491100000000", body: "x" });
    const email = await puerto.send({ channel: "email", to: "x@x.test", body: "x" });

    expect(whatsapp.providerId).toMatch(/^mem-/);
    expect(llamadas).toEqual(["https://api.sendgrid.com/v3/mail/send"]);
    expect(email.providerId).toBe("");
  });

  it("con las dos credenciales completas, cada canal va a su propio proveedor", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxx";
    process.env.TWILIO_API_KEY_SID = "SKyyy";
    process.env.TWILIO_API_KEY_SECRET = "secreto";
    process.env.SENDGRID_API_KEY = "clave";
    process.env.SENDGRID_FROM_EMAIL = "no-reply@negocio.test";
    vi.resetModules();
    const llamadas = mockFetch({ sid: "SM1" });

    const { getMessagePort } = await import("./port.ts");
    const puerto = getMessagePort();
    await puerto.send({ channel: "whatsapp", to: "+5491100000000", body: "x" });
    await puerto.send({ channel: "email", to: "x@x.test", body: "x" });

    expect(llamadas).toEqual([
      "https://api.twilio.com/2010-04-01/Accounts/ACxxx/Messages.json",
      "https://api.sendgrid.com/v3/mail/send",
    ]);
  });

  it("si falta una sola variable de Twilio, whatsapp/sms siguen simulados", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxx";
    process.env.TWILIO_API_KEY_SID = "SKyyy";
    delete process.env.TWILIO_API_KEY_SECRET;
    vi.resetModules();

    const { getMessagePort } = await import("./port.ts");
    const resultado = await getMessagePort().send({
      channel: "sms",
      to: "+5491100000000",
      body: "x",
    });
    expect(resultado.providerId).toMatch(/^mem-/);
  });

  it("si falta una sola variable de SendGrid, email sigue simulado", async () => {
    process.env.SENDGRID_API_KEY = "clave";
    delete process.env.SENDGRID_FROM_EMAIL;
    vi.resetModules();

    const { getMessagePort } = await import("./port.ts");
    const resultado = await getMessagePort().send({ channel: "email", to: "x@x.test", body: "x" });
    expect(resultado.providerId).toMatch(/^mem-/);
  });

  it("'internal' siempre se simula, aunque las dos credenciales estén completas", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxx";
    process.env.TWILIO_API_KEY_SID = "SKyyy";
    process.env.TWILIO_API_KEY_SECRET = "secreto";
    process.env.SENDGRID_API_KEY = "clave";
    process.env.SENDGRID_FROM_EMAIL = "no-reply@negocio.test";
    vi.resetModules();
    mockFetch();

    const { getMessagePort } = await import("./port.ts");
    const resultado = await getMessagePort().send({ channel: "internal", to: "x", body: "x" });
    expect(resultado.providerId).toMatch(/^mem-/);
  });
});
