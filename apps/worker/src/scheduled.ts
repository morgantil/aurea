/**
 * Trabajos programados: a diferencia del despachador del outbox (reacciona a eventos), estos
 * corren por tiempo, no por evento. Primer uso: cumplir el cierre de un negocio cuando pasa su
 * período de gracia (PLT-11, HU-037).
 */

export interface ScheduledTask {
  name: string;
  run: () => Promise<void>;
}

const tareas: ScheduledTask[] = [];

export function schedule(task: ScheduledTask): void {
  tareas.push(task);
}

/** Corre todas las tareas una vez. Exportada para poder probarlas sin esperar al intervalo. */
export async function runScheduledOnce(): Promise<void> {
  for (const tarea of tareas) {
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
}

export function startScheduler(intervalMs: number): ReturnType<typeof setInterval> {
  return setInterval(() => {
    runScheduledOnce().catch((error) => console.error(error));
  }, intervalMs);
}
