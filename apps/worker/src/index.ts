/**
 * Punto de entrada del trabajador.
 *
 * Registra los manejadores y arranca el despachador. Los manejadores son idempotentes: si el
 * proceso muere después de procesar y antes de marcar, el registro en `inbox_event` evita repetir.
 */
import type { TenantId } from "@aurea/kernel";
import { finalizeClosures, listActiveTenantIds } from "@aurea/module-platform";
import { sweepRetention } from "@aurea/module-retention";
import { accrueForAppointment } from "@aurea/module-staff";
import { on, run, stop } from "./dispatcher.ts";
import { schedule, startScheduler } from "./scheduled.ts";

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

schedule({
  name: "platform.finalize_closures",
  run: async () => {
    const { closed } = await finalizeClosures();
    if (closed.length > 0) {
      console.log(JSON.stringify({ nivel: "info", evento: "platform.finalize_closures", closed }));
    }
  },
});

/**
 * Retención (RET, HU-038): recorre cada negocio activo y aplica sus políticas vencidas. No
 * reemplaza el botón manual de anonimizar — lo complementa, para el negocio que nunca lo usa.
 */
schedule({
  name: "retention.sweep",
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const resultado = await sweepRetention({ tenantId: tenantId as TenantId });
      if (resultado.eligible > 0) {
        console.log(
          JSON.stringify({ nivel: "info", evento: "retention.sweep", tenantId, ...resultado }),
        );
      }
    }
  },
});

const SCHEDULED_INTERVAL_MS = Number(process.env.SCHEDULED_INTERVAL_MS ?? 60 * 60 * 1000);
const schedulerHandle = startScheduler(SCHEDULED_INTERVAL_MS);

process.on("SIGINT", () => {
  clearInterval(schedulerHandle);
  stop();
});
process.on("SIGTERM", () => {
  clearInterval(schedulerHandle);
  stop();
});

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
