/**
 * Punto de entrada del trabajador.
 *
 * Registra los manejadores y arranca el despachador. Los manejadores son idempotentes: si el
 * proceso muere después de procesar y antes de marcar, el registro en `inbox_event` evita repetir.
 */
import type { TenantId } from "@aurea/kernel";
import { accrueForAppointment } from "@aurea/module-staff";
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

/**
 * Un turno atendido devenga la comisión del profesional. El caso de uso ya es idempotente por
 * (turno, profesional); acá solo se filtra el estado y se delega.
 */
on("scheduling.appointment.status_changed", async (payload, eventId, tenantId) => {
  const { appointmentId, to } = payload as { appointmentId: string; to: string };
  if (to !== "attended") return;

  const resultado = await accrueForAppointment({ tenantId: tenantId as TenantId }, appointmentId);
  console.log(
    JSON.stringify({
      nivel: "info",
      evento: "scheduling.appointment.status_changed",
      id: eventId,
      appointmentId,
      resultado,
    }),
  );
});

process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

run().catch((error) => {
  console.error(error);
  process.exit(1);
});

// El worker no responde HTTP: es un proceso que despacha eventos en loop. Pero Render (igual que
// la mayoría de los free tiers) solo ofrece el plan gratis a un "web service", que exige escuchar
// un puerto y responder algo. Este endpoint no cumple ningún propósito de negocio — existe
// únicamente para que la plataforma de despliegue considere el proceso "vivo".
if (process.env.PORT) {
  const { createServer } = await import("node:http");
  const port = Number(process.env.PORT);
  createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true, service: "worker" }));
  }).listen(port, "0.0.0.0", () => {
    console.log(
      JSON.stringify({ nivel: "info", evento: "worker.http_placeholder_listening", port }),
    );
  });
}
