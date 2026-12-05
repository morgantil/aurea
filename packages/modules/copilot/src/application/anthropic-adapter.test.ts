/**
 * Pruebas del adaptador de Anthropic: nunca le pegan a la API real, `fetch` se reemplaza en cada
 * prueba (mismo criterio que `sendgrid-adapter.test.ts`, `HU-064`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicModel } from "./anthropic-adapter.ts";

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

function mockFetch(respuesta: { ok: boolean; status?: number; body?: unknown }) {
  const llamadas: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return {
      ok: respuesta.ok,
      status: respuesta.status ?? (respuesta.ok ? 200 : 400),
      json: async () => respuesta.body ?? {},
      text: async () => JSON.stringify(respuesta.body ?? {}),
    } as Response;
  }) as typeof fetch;
  return llamadas;
}

describe("AnthropicModel", () => {
  it("redacta con la clave y el modelo configurados", async () => {
    const llamadas = mockFetch({
      ok: true,
      body: { content: [{ type: "text", text: "Hoy tenés 3 turnos agendados." }] },
    });
    const adaptador = new AnthropicModel("clave-secreta");

    const texto = await adaptador.phrase({
      question: "¿cómo está la agenda de hoy?",
      facts: { turnos: 3, confirmados: 2 },
      tone: "brief",
    });

    expect(texto).toBe("Hoy tenés 3 turnos agendados.");
    expect(llamadas).toHaveLength(1);
    const llamada = llamadas[0];
    if (!llamada) throw new Error("se esperaba una llamada a fetch");
    expect(llamada.url).toBe("https://api.anthropic.com/v1/messages");
    expect((llamada.init.headers as Record<string, string>)["x-api-key"]).toBe("clave-secreta");
    const cuerpo = JSON.parse(llamada.init.body as string);
    expect(cuerpo.model).toBe("claude-haiku-5-5");
    expect(cuerpo.system).toContain("No agregues ni inventes ningún número");
    expect(cuerpo.messages[0].content).toContain("turnos");
  });

  it("usa el modelo que se le pase", async () => {
    mockFetch({ ok: true, body: { content: [{ type: "text", text: "listo" }] } });
    const adaptador = new AnthropicModel("clave", "claude-sonnet-5-5");
    await adaptador.phrase({ question: "x", facts: {}, tone: "brief" });

    const llamadas = vi.mocked(globalThis.fetch).mock.calls;
    const cuerpo = JSON.parse(llamadas[0]?.[1]?.body as string);
    expect(cuerpo.model).toBe("claude-sonnet-5-5");
  });

  it("si Anthropic rechaza el pedido, lanza con el detalle", async () => {
    mockFetch({ ok: false, status: 401, body: { error: { message: "clave inválida" } } });
    const adaptador = new AnthropicModel("clave-mala");

    await expect(adaptador.phrase({ question: "x", facts: {}, tone: "brief" })).rejects.toThrow(
      /anthropic rechazó el pedido/,
    );
  });

  it("sin bloque de texto en la respuesta, devuelve vacío en vez de romper", async () => {
    mockFetch({ ok: true, body: { content: [] } });
    const adaptador = new AnthropicModel("clave");
    const texto = await adaptador.phrase({ question: "x", facts: {}, tone: "brief" });
    expect(texto).toBe("");
  });
});
