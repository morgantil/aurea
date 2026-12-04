/**
 * Manejadores de eventos del trabajador, separados de `index.ts` para poder probar la lógica de
 * enganche (qué se llama según el estado) sin depender de que el despachador esté corriendo.
 */
import type { TenantId } from "@aurea/kernel";
import { cancelAppointmentReminders } from "@aurea/module-comms";
import { consumeForAppointment } from "@aurea/module-inventory";
import { accrueForAppointment } from "@aurea/module-staff";

/**
 * Un turno cambia de estado: según a qué estado llega, se dispara lo que corresponde.
 * - `attended`: se devenga la comisión del profesional (HU-013) y se descuenta el stock del
 *   tratamiento (HU-012). Ambas son idempotentes por turno, así que no hay riesgo si el evento
 *   llegara más de una vez.
 * - `cancelled`: se cancelan los recordatorios que todavía estuvieran en cola para ese turno
 *   (HU-055), sin importar si lo canceló el personal o el paciente desde el portal — los dos
 *   caminos publican este mismo evento.
 */
export async function handleAppointmentStatusChanged(
  payload: unknown,
  eventId: string,
  tenantId: string,
): Promise<void> {
  const { appointmentId, to } = payload as { appointmentId: string; to: string };
  const context = { tenantId: tenantId as TenantId };

  if (to === "attended") {
    const comision = await accrueForAppointment(context, appointmentId);
    const consumo = await consumeForAppointment(context, appointmentId);
    console.log(
      JSON.stringify({
        nivel: "info",
        evento: "scheduling.appointment.status_changed",
        id: eventId,
        appointmentId,
        to,
        comision,
        consumo,
      }),
    );
    return;
  }

  if (to === "cancelled") {
    const recordatorios = await cancelAppointmentReminders(context, appointmentId);
    console.log(
      JSON.stringify({
        nivel: "info",
        evento: "scheduling.appointment.status_changed",
        id: eventId,
        appointmentId,
        to,
        recordatorios,
      }),
    );
  }
}
