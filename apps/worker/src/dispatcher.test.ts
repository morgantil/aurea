import { beforeEach, describe, expect, it, vi } from "vitest";

const claimBatch = vi.fn();
const claimInbox = vi.fn();
const markProcessed = vi.fn().mockResolvedValue(undefined);
const markFailed = vi.fn().mockResolvedValue(undefined);
const withPlatformTx = vi.fn(async (run: (tx: unknown) => unknown) => run({}));

vi.mock("@aurea/db", () => ({ claimBatch, claimInbox, markProcessed, markFailed, withPlatformTx }));

describe("despachador de eventos", () => {
  it("la espera entre reintentos crece exponencialmente y tiene techo conocido", async () => {
    const { backoffFor } = await import("./dispatcher.ts");
    expect(backoffFor(0)).toBe(500);
    expect(backoffFor(1)).toBe(500);
    expect(backoffFor(2)).toBe(1000);
    expect(backoffFor(3)).toBe(2000);
    expect(backoffFor(4)).toBe(4000);
    expect(backoffFor(5)).toBe(8000);
  });
});

describe("reparto universal (onEveryEvent, INT-02/HU-077)", () => {
  beforeEach(() => {
    vi.resetModules();
    claimBatch.mockReset();
    claimInbox.mockReset();
    markProcessed.mockClear();
    markFailed.mockClear();
  });

  it("se llama para cualquier evento, aunque no tenga manejador de negocio registrado", async () => {
    const { dispatchOnce, onEveryEvent } = await import("./dispatcher.ts");
    const evento = {
      tenantId: "tenant-1",
      id: "evt-sin-manejador",
      type: "algo.sin_manejador_de_negocio",
      payload: { x: 1 },
      occurredAt: new Date(),
      processedAt: null,
      attempts: 1,
    };
    claimBatch.mockResolvedValueOnce([evento]);
    claimInbox.mockResolvedValueOnce(true); // primera vez para el fan-out

    const recibidos: unknown[] = [];
    onEveryEvent(async (payload, eventId, tenantId, type) => {
      recibidos.push({ payload, eventId, tenantId, type });
    });

    const reporte = await dispatchOnce();

    expect(recibidos).toEqual([
      { payload: evento.payload, eventId: evento.id, tenantId: evento.tenantId, type: evento.type },
    ]);
    expect(reporte.repartidos).toBe(1);
    // sin manejador de negocio para ese tipo: sigue contando como omitido, como antes de HU-077
    expect(reporte.omitidos).toBe(1);
    expect(claimInbox).toHaveBeenCalledWith({}, "tenant-1", "fanout:0", "evt-sin-manejador");
  });

  it("no se repite para el mismo evento si ya se repartió antes", async () => {
    const { dispatchOnce, onEveryEvent } = await import("./dispatcher.ts");
    const evento = {
      tenantId: "tenant-1",
      id: "evt-repetido",
      type: "algo.ya_repartido",
      payload: {},
      occurredAt: new Date(),
      processedAt: null,
      attempts: 1,
    };
    claimBatch.mockResolvedValueOnce([evento]);
    claimInbox.mockResolvedValueOnce(false); // ya se había repartido

    const recibidos: unknown[] = [];
    onEveryEvent(async () => {
      recibidos.push("llamado");
    });

    const reporte = await dispatchOnce();

    expect(recibidos).toEqual([]);
    expect(reporte.repartidos).toBe(0);
  });

  it("no interfiere con la clave de idempotencia del manejador de negocio del mismo evento", async () => {
    const { dispatchOnce, on, onEveryEvent } = await import("./dispatcher.ts");
    const evento = {
      tenantId: "tenant-1",
      id: "evt-con-manejador",
      type: "negocio.con_manejador",
      payload: {},
      occurredAt: new Date(),
      processedAt: null,
      attempts: 1,
    };
    claimBatch.mockResolvedValueOnce([evento]);
    claimInbox.mockResolvedValueOnce(true); // fan-out
    claimInbox.mockResolvedValueOnce(true); // manejador de negocio

    const recibidosFanOut: unknown[] = [];
    onEveryEvent(async () => {
      recibidosFanOut.push("repartido");
    });
    const manejador = vi.fn().mockResolvedValue(undefined);
    on("negocio.con_manejador", manejador);

    const reporte = await dispatchOnce();

    expect(recibidosFanOut).toEqual(["repartido"]);
    expect(manejador).toHaveBeenCalledWith(evento.payload, evento.id, evento.tenantId);
    expect(reporte.entregados).toBe(1);
    expect(reporte.repartidos).toBe(1);
    expect(markProcessed).toHaveBeenCalledWith({}, evento.id);
  });
});
