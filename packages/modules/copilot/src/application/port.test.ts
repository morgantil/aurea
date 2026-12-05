/**
 * El puerto elige el adaptador real si hay `ANTHROPIC_API_KEY` configurada (`HU-067`), igual que
 * `payments` (`HU-062`) y `comms` (`HU-064`). Cada caso se prueba en un módulo recién importado:
 * `getModel` cachea la instancia.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  globalThis.fetch = ORIGINAL_FETCH;
  vi.resetModules();
});

describe("getModel", () => {
  it("sin ANTHROPIC_API_KEY, usa el adaptador determinista (nunca llama a fetch)", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    vi.resetModules();
    globalThis.fetch = vi.fn() as typeof fetch;

    const { getModel, DeterministicModel } = await import("./port.ts");
    const modelo = getModel();
    expect(modelo).toBeInstanceOf(DeterministicModel);
    const texto = await modelo.phrase({ question: "x", facts: {}, tone: "brief" });
    expect(texto).toBe("");
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("con ANTHROPIC_API_KEY, usa el adaptador real", async () => {
    process.env.ANTHROPIC_API_KEY = "clave-de-prueba";
    vi.resetModules();
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ content: [{ type: "text", text: "listo" }] }),
      text: async () => "",
    })) as unknown as typeof fetch;

    const { getModel } = await import("./port.ts");
    const { AnthropicModel } = await import("./anthropic-adapter.ts");
    const modelo = getModel();
    expect(modelo).toBeInstanceOf(AnthropicModel);
    await modelo.phrase({ question: "x", facts: {}, tone: "brief" });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://api.anthropic.com/v1/messages",
      expect.anything(),
    );
  });

  it("setModel reemplaza la instancia, para pruebas de otros módulos", async () => {
    vi.resetModules();
    const { getModel, setModel } = await import("./port.ts");
    const falso = { phrase: async () => "fijo" };
    setModel(falso);
    expect(await getModel().phrase({ question: "x", facts: {}, tone: "brief" })).toBe("fijo");
  });
});
