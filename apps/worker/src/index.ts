/**
 * Punto de entrada del trabajador.
 *
 * Registra los manejadores y arranca el despachador. Los manejadores son idempotentes: si el
 * proceso muere después de procesar y antes de marcar, el registro en `inbox_event` evita repetir.
 */
import type { TenantId } from "@aurea/kernel";
import { dispatchDue, runAutomations } from "@aurea/module-comms";
import { dispatchDueWebhooks, enqueueWebhookDeliveries } from "@aurea/module-integrations";
import { expirePendingDeposits } from "@aurea/module-payments";
import { expirePlans, sendExpiryNotices } from "@aurea/module-plans";
import { finalizeClosures, listActiveTenantIds } from "@aurea/module-platform";
import { sweepAuditRetention, sweepRetention } from "@aurea/module-retention";
import { changeAppointmentStatus } from "@aurea/module-scheduling";
import { on, onEveryEvent, run, stop } from "./dispatcher.ts";
import {
  handleAppointmentRescheduled,
  handleAppointmentStatusChanged,
  handleLoginFailed,
  handlePasswordResetRequested,
  handleRoleAssigned,
  handleUserInvited,
  handleUserLoggedIn,
} from "./handlers.ts";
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

// invitaciones y recuperación de contraseña (IAM-08/09, HU-081): el correo real sale de acá, no
// de `iam` — `iam` no puede depender de `comms` (circular, `comms` ya depende de `iam`)
on("iam.user.invited", handleUserInvited);
on("iam.password_reset.requested", handlePasswordResetRequested);

// auditoría de eventos de IAM (IAM-14, AUD-01, HU-085): mismo motivo que arriba, `iam` no puede
// depender de `audit` (dependencia circular).
on("iam.user.logged_in", handleUserLoggedIn);
on("iam.login.failed", handleLoginFailed);
on("iam.role.assigned", handleRoleAssigned);

on("scheduling.appointment.status_changed", handleAppointmentStatusChanged);
on("scheduling.appointment.rescheduled", handleAppointmentRescheduled);

/**
 * Reparto a webhooks salientes (INT-02, HU-077): para cualquier evento, tenga o no un manejador
 * de negocio arriba. No depende de los `on(...)` anteriores — por eso usa su propio punto de
 * entrada (`onEveryEvent`), no el mapa por tipo.
 */
onEveryEvent(async (payload, eventId, tenantId, type) => {
  await enqueueWebhookDeliveries(
    { tenantId: tenantId as TenantId },
    { type, id: eventId, payload },
  );
});

/**
 * Automatizaciones por evento (COM-03, HU-092): mismo criterio que el reparto a webhooks de
 * arriba — cualquier evento, de cualquier tipo, sin depender de los `on(...)` por tipo.
 */
onEveryEvent(async (payload, _eventId, tenantId, type) => {
  await runAutomations(
    { tenantId: tenantId as TenantId },
    type,
    payload as Record<string, unknown>,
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

/**
 * Purga de la bitácora por retención (AUD-07): sin política activa para `audit` no hace nada, por
 * eso solo se loguea cuando `applied` es true — la ausencia de política no es un evento, es el
 * estado por defecto hasta que el negocio fije su propio plazo.
 */
schedule({
  name: "audit.retention_sweep",
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const resultado = await sweepAuditRetention({ tenantId: tenantId as TenantId });
      if (resultado.applied) {
        console.log(
          JSON.stringify({
            nivel: "info",
            evento: "audit.retention_sweep",
            tenantId,
            ...resultado,
          }),
        );
      }
    }
  },
});

/**
 * Despacho de mensajes (COM, HU-055): antes había que llamar `POST /v1/comms/dispatch` a mano.
 * Corre cada minuto por defecto — mucho más seguido que las demás tareas, que alcanzan con la
 * hora — porque un recordatorio o una notificación tienen que salir cerca de su hora programada,
 * no cuando alguien se acuerde de pedirlo.
 */
schedule({
  name: "comms.dispatch_due",
  intervalMs: Number(process.env.COMMS_DISPATCH_INTERVAL_MS ?? 60 * 1000),
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const resultado = await dispatchDue({ tenantId: tenantId as TenantId });
      if (resultado.taken > 0) {
        console.log(
          JSON.stringify({ nivel: "info", evento: "comms.dispatch_due", tenantId, ...resultado }),
        );
      }
    }
  },
});

/**
 * Despacho de webhooks salientes (INT-02, HU-077): entregas pendientes cuyo `next_attempt_at`
 * ya llegó, mismo patrón e intervalo que `comms.dispatch_due`.
 */
schedule({
  name: "integrations.webhooks_dispatch_due",
  intervalMs: Number(process.env.WEBHOOKS_DISPATCH_INTERVAL_MS ?? 60 * 1000),
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const resultado = await dispatchDueWebhooks({ tenantId: tenantId as TenantId });
      if (resultado.taken > 0) {
        console.log(
          JSON.stringify({
            nivel: "info",
            evento: "integrations.webhooks_dispatch_due",
            tenantId,
            ...resultado,
          }),
        );
      }
    }
  },
});

/**
 * Seña vencida sin pagar (COB-03, HU-063): libera el turno con el mismo
 * `changeAppointmentStatus` de siempre — así todo lo que ya reacciona a un turno cancelado
 * (cancelar recordatorios, ofrecer el hueco a la lista de espera) sigue andando sin tocar nada.
 * Si el turno ya cambió de estado por otro lado (atendido, cancelado a mano), la transición se
 * rechaza y se registra — no se fuerza nada, y el resto de los vencidos de este negocio sigue.
 */
schedule({
  name: "payments.expire_deposits",
  intervalMs: Number(process.env.DEPOSITS_EXPIRE_INTERVAL_MS ?? 60 * 1000),
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const context = { tenantId: tenantId as TenantId };
      const vencidos = await expirePendingDeposits(context);
      for (const { appointmentId, paymentIntentId } of vencidos) {
        try {
          await changeAppointmentStatus(
            context,
            appointmentId,
            "cancelled",
            "seña vencida sin pago",
          );
          console.log(
            JSON.stringify({
              nivel: "info",
              evento: "payments.expire_deposits",
              tenantId,
              appointmentId,
              paymentIntentId,
            }),
          );
        } catch (error) {
          console.error(
            JSON.stringify({
              nivel: "error",
              evento: "payments.expire_deposits",
              tenantId,
              appointmentId,
              paymentIntentId,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      }
    }
  },
});

/**
 * Vencimiento de planes prepagos (PLN-07, HU-146): pasa a `'expired'` los planes activos cuya
 * fecha ya pasó — el bloqueo de consumo por fecha ya existía antes; esto es el registro explícito
 * (evento + bitácora) que faltaba.
 */
schedule({
  name: "plans.expire",
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const vencidos = await expirePlans({ tenantId: tenantId as TenantId });
      if (vencidos.length > 0) {
        console.log(
          JSON.stringify({
            nivel: "info",
            evento: "plans.expire",
            tenantId,
            vencidos: vencidos.length,
          }),
        );
      }
    }
  },
});

/**
 * Aviso previo al vencimiento de un plan (PLN-07): corre antes que `plans.expire` en el mismo
 * intervalo general — un plan que ya venció no necesita aviso, necesita el paso de arriba.
 */
schedule({
  name: "plans.send_expiry_notices",
  run: async () => {
    const tenantIds = await listActiveTenantIds();
    for (const tenantId of tenantIds) {
      const enviados = await sendExpiryNotices({ tenantId: tenantId as TenantId });
      if (enviados.length > 0) {
        console.log(
          JSON.stringify({
            nivel: "info",
            evento: "plans.send_expiry_notices",
            tenantId,
            enviados: enviados.length,
          }),
        );
      }
    }
  },
});

const SCHEDULED_INTERVAL_MS = Number(process.env.SCHEDULED_INTERVAL_MS ?? 60 * 60 * 1000);
const schedulerHandles = startScheduler(SCHEDULED_INTERVAL_MS);

process.on("SIGINT", () => {
  schedulerHandles.forEach(clearInterval);
  stop();
});
process.on("SIGTERM", () => {
  schedulerHandles.forEach(clearInterval);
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
