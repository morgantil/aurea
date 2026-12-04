import { afterEach, describe, expect, it, vi } from "vitest";
import { runScheduledOnce, schedule, startScheduler } from "./scheduled.ts";

describe("tareas programadas", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runScheduledOnce corre todas las tareas registradas, una vez", async () => {
    const corridas: string[] = [];
    schedule({ name: "prueba-a", run: async () => void corridas.push("a") });
    schedule({ name: "prueba-b", run: async () => void corridas.push("b") });

    await runScheduledOnce();

    expect(corridas).toContain("a");
    expect(corridas).toContain("b");
  });

  it("una tarea que falla no detiene a las demás", async () => {
    const corridas: string[] = [];
    schedule({
      name: "prueba-falla",
      run: async () => {
        throw new Error("boom");
      },
    });
    schedule({ name: "prueba-sigue", run: async () => void corridas.push("sigue") });

    await expect(runScheduledOnce()).resolves.toBeUndefined();
    expect(corridas).toContain("sigue");
  });

  it("cada tarea usa su propio intervalo si lo definió, y el general si no", () => {
    vi.useFakeTimers();
    const rapida = vi.fn().mockResolvedValue(undefined);
    const lenta = vi.fn().mockResolvedValue(undefined);
    schedule({ name: "rapida", intervalMs: 1_000, run: rapida });
    schedule({ name: "lenta", run: lenta });

    const handles = startScheduler(60_000);

    vi.advanceTimersByTime(1_000);
    expect(rapida).toHaveBeenCalledTimes(1);
    expect(lenta).not.toHaveBeenCalled();

    vi.advanceTimersByTime(59_000);
    expect(lenta).toHaveBeenCalledTimes(1);

    handles.forEach(clearInterval);
  });
});
