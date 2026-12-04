/**
 * Trabajos programados: a diferencia del despachador del outbox (reacciona a eventos), estos
 * corren por tiempo, no por evento. Primer uso: cumplir el cierre de un negocio cuando pasa su
 * período de gracia (PLT-11, HU-037).
 */

export interface ScheduledTask {
  name: string;
  /** Si no se da, usa el intervalo general que recibe `startScheduler`. */
  intervalMs?: number;
  run: () => Promise<void>;
}

const tareas: ScheduledTask[] = [];

export function schedule(task: ScheduledTask): void {
  tareas.push(task);
}

async function runTask(tarea: ScheduledTask): Promise<void> {
  try {
    await tarea.run();
  } catch (error) {
    console.error(
      JSON.stringify({
        nivel: "error",
        evento: "scheduled.task_failed",
        tarea: tarea.name,
        error: String(error),
      }),
    );
  }
}

/** Corre todas las tareas una vez. Exportada para poder probarlas sin esperar al intervalo. */
export async function runScheduledOnce(): Promise<void> {
  for (const tarea of tareas) {
    await runTask(tarea);
  }
}

/**
 * Arranca un timer por tarea, cada una con su propio intervalo (o el general, si no definió uno).
 * Antes había un solo timer para todas: no alcanzaba para una tarea que necesita correr cada
 * minuto (despacho de mensajes, HU-055) junto con otras que solo necesitan correr cada hora.
 */
export function startScheduler(defaultIntervalMs: number): ReturnType<typeof setInterval>[] {
  return tareas.map((tarea) =>
    setInterval(() => {
      runTask(tarea).catch((error) => console.error(error));
    }, tarea.intervalMs ?? defaultIntervalMs),
  );
}
