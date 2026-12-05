/**
 * Pruebas del adaptador de SendGrid: nunca le pegan a la API real, `fetch` se reemplaza en cada
 * prueba (ver `HU-064`, mismo criterio que `twilio-adapter.test.ts`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { SendGridAdapter } from "./sendgrid-adapter.ts";

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

function mockFetch(respuesta: {
  ok: boolean;
  status?: number;
  headers?: Record<string, string>;
  body?: string;
}) {
  const llamadas: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return {
      ok: respuesta.ok,
      status: respuesta.status ?? (respuesta.ok ? 202 : 400),
      headers: new Headers(respuesta.headers ?? {}),
      text: async () => respuesta.body ?? "",
    } as Response;
  }) as typeof fetch;
  return llamadas;
}

describe("SendGridAdapter", () => {
  it("manda un correo con el remitente configurado", async () => {
    const llamadas = mockFetch({ ok: true, headers: { "x-message-id": "sg-123" } });
    const adaptador = new SendGridAdapter("clave-secreta", "no-reply@negocio.test");

    const resultado = await adaptador.send({
      channel: "email",
      to: "paciente@ejemplo.test",
      subject: "Turno confirmado",
      body: "Te esperamos el martes",
    });

    expect(resultado.providerId).toBe("sg-123");
    expect(llamadas).toHaveLength(1);
    const llamada = llamadas[0];
    if (!llamada) throw new Error("se esperaba una llamada a fetch");
    expect(llamada.url).toBe("https://api.sendgrid.com/v3/mail/send");
    expect((llamada.init.headers as Record<string, string>).Authorization).toBe(
      "Bearer clave-secreta",
    );
    const cuerpo = JSON.parse(llamada.init.body as string);
    expect(cuerpo.from).toEqual({ email: "no-reply@negocio.test" });
    expect(cuerpo.personalizations[0].to).toEqual([{ email: "paciente@ejemplo.test" }]);
    expect(cuerpo.subject).toBe("Turno confirmado");
    expect(cuerpo.content[0]).toEqual({ type: "text/plain", value: "Te esperamos el martes" });
  });

  it("si SendGrid rechaza el envío, lanza con el detalle", async () => {
    mockFetch({
      ok: false,
      status: 403,
      body: "the from address does not match a verified Sender",
    });
    const adaptador = new SendGridAdapter("clave", "no-verificado@negocio.test");

    await expect(
      adaptador.send({ channel: "email", to: "x@x.test", body: "hola" }),
    ).rejects.toThrow(/sendgrid rechazó el envío/);
  });

  it("rechaza canales que no son email", async () => {
    const adaptador = new SendGridAdapter("clave", "no-reply@negocio.test");
    await expect(
      adaptador.send({ channel: "whatsapp", to: "+5491100000000", body: "hola" }),
    ).rejects.toThrow(/no existe un adaptador de SendGrid/);
  });

  it("sin X-Message-Id en la respuesta, devuelve un id vacío en vez de romper", async () => {
    mockFetch({ ok: true });
    const adaptador = new SendGridAdapter("clave", "no-reply@negocio.test");
    const resultado = await adaptador.send({ channel: "email", to: "x@x.test", body: "hola" });
    expect(resultado.providerId).toBe("");
  });
});
