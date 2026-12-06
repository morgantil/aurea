/**
 * Trabajador: despachador del outbox.
 *
 * Toma lotes de eventos pendientes con `FOR UPDATE SKIP LOCKED`, los entrega a los manejadores y
 * marca el resultado. Reintenta con espera exponencial y deja los fallidos visibles.
 *
 * Regla: el evento se procesa **una sola vez** por consumidor. El registro en `inbox_event` lo
 * garantiza aunque el proceso se reinicie en el medio.
 */
import { claimBatch, claimInbox, markFailed, markProcessed, withPlatformTx } from "@aurea/db";

export type Handler = (payload: unknown, eventId: string, tenantId: string) => Promise<void>;
export type FanOutHandler = (
  payload: unknown,
  eventId: string,
  tenantId: string,
  type: string,
) => Promise<void>;

const handlers = new Map<string, Handler>();
const fanOutHandlers: FanOutHandler[] = [];

export function on(type: string, handler: Handler): void {
  handlers.set(type, handler);
}

/**
 * Registra un reparto universal: se llama para **cualquier** evento, tenga o no un manejador de
 * negocio para su tipo (`INT-02`, `HU-077`). Usa su propia clave de idempotencia
 * (`fanout:<índice>`), separada de `worker:<tipo>`, así que no interfiere con los manejadores
 * existentes ni con sus reintentos.
 */
export function onEveryEvent(handler: FanOutHandler): void {
  fanOutHandlers.push(handler);
}

const MAX_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 500;
const POLL_MS = 500;

let running = true;

/** Espera exponencial entre reintentos: 0,5 s, 1 s, 2 s, 4 s, 8 s. */
export function backoffFor(attempts: number): number {
  return BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1);
}

export interface DispatchReport {
  tomados: number;
  entregados: number;
  fallidos: number;
  omitidos: number;
  repartidos: number;
}

/**
 * Procesa un lote. Exportada para poder probarla sin levantar el bucle.
 */
export async function dispatchOnce(limit = 20): Promise<DispatchReport> {
  return withPlatformTx(async (tx) => {
    const batch = await claimBatch(tx, limit);
    const report: DispatchReport = {
      tomados: batch.length,
      entregados: 0,
      fallidos: 0,
      omitidos: 0,
      repartidos: 0,
    };

    for (const event of batch) {
      for (const [indice, fanOut] of fanOutHandlers.entries()) {
        const primeraVez = await claimInbox(tx, event.tenantId, `fanout:${indice}`, event.id);
        if (!primeraVez) continue;
        try {
          await fanOut(event.payload, event.id, event.tenantId, event.type);
          report.repartidos += 1;
        } catch (error) {
          console.error(
            JSON.stringify({
              nivel: "error",
              evento: "dispatcher.fan_out_failed",
              tipo: event.type,
              id: event.id,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      }

      const handler = handlers.get(event.type);
      if (!handler) {
        // sin manejador no es un error: el evento queda pendiente para cuando exista consumidor
        report.omitidos += 1;
        continue;
      }

      const first = await claimInbox(tx, event.tenantId, `worker:${event.type}`, event.id);
      if (!first) {
        report.omitidos += 1;
        await markProcessed(tx, event.id);
        continue;
      }

      try {
        await handler(event.payload, event.id, event.tenantId);
        await markProcessed(tx, event.id);
        report.entregados += 1;
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : String(error);
        await markFailed(tx, event.id, mensaje);
        report.fallidos += 1;

        if (event.attempts >= MAX_ATTEMPTS) {
          console.error(
            JSON.stringify({
              nivel: "error",
              evento: event.type,
              id: event.id,
              intentos: event.attempts,
              motivo: "agotó reintentos",
              error: mensaje,
            }),
          );
        }
      }
    }

    return report;
  });
}

/** Bucle principal. Se detiene con `process.on("SIGINT")` o `SIGTERM`. */
export async function run(intervalMs = POLL_MS): Promise<void> {
  console.log(
    JSON.stringify({ nivel: "info", servicio: "worker", mensaje: "despachador iniciado" }),
  );

  while (running) {
    try {
      const report = await dispatchOnce();
      if (report.tomados > 0) {
        console.log(JSON.stringify({ nivel: "info", servicio: "worker", ...report }));
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          nivel: "error",
          servicio: "worker",
          mensaje: "falló el despacho",
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  console.log(
    JSON.stringify({ nivel: "info", servicio: "worker", mensaje: "despachador detenido" }),
  );
}

export function stop(): void {
  running = false;
}
