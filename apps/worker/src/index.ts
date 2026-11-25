/**
 * Punto de entrada del trabajador.
 *
 * Registra los manejadores y arranca el despachador. Los manejadores son idempotentes: si el
 * proceso muere después de procesar y antes de marcar, el registro en `inbox_event` evita repetir.
 */
import { on, run, stop } from "./dispatcher.ts";

/**
 * Manejadores actuales. Por ahora solo registran: los efectos reales llegan con cada módulo
 * (por ejemplo, el alta de organización al crear un negocio).
 */
on("platform.tenant.provisioned", async (payload, eventId) => {
  console.log(
    JSON.stringify({ nivel: "info", evento: "platform.tenant.provisioned", id: eventId, payload }),
  );
});

on("org.branch.created", async (_payload, eventId) => {
  console.log(JSON.stringify({ nivel: "info", evento: "org.branch.created", id: eventId }));
});

on("iam.user.created", async (_payload, eventId) => {
  console.log(JSON.stringify({ nivel: "info", evento: "iam.user.created", id: eventId }));
});

process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
