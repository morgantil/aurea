/**
 * Check-in y pantalla de llamado (AGE-10, AGE-11, HU-051).
 *
 * Cola unificada de sala de espera: con turno (transiciona a "en sala", el mismo estado que ya
 * existía) o espontáneo. La pantalla pública nunca ve el nombre del paciente — solo el número de
 * turno, correlativo por sucursal y por día.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import { changeAppointmentStatus, type SchedulingContext } from "./appointment.ts";

export async function checkIn(
  context: SchedulingContext,
  input: { branchId: string; patientId: string; appointmentId?: string },
): Promise<{ id: string; ticketNumber: number }> {
  if (!input.branchId || !input.patientId) {
    throw new DomainError("VALIDATION_FAILED", "branchId y patientId son obligatorios");
  }

  // el turno transiciona a "en sala" con el mismo mecanismo de siempre, antes de abrir la
  // transacción propia: no se anida withTenantTx dentro de withTenantTx
  if (input.appointmentId) {
    await changeAppointmentStatus(context, input.appointmentId, "in_room");
  }

  return withTenantTx(context, async (tx) => {
    const { rows: ticketRows } = await tx.query(
      `SELECT COALESCE(max(ticket_number), 0) + 1 AS n FROM scheduling.checkin
        WHERE branch_id = $1 AND checked_in_at::date = current_date`,
      [input.branchId],
    );
    const ticketNumber = Number(ticketRows[0].n);

    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.checkin
         (tenant_id, id, branch_id, patient_id, appointment_id, kind, ticket_number, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        input.branchId,
        input.patientId,
        input.appointmentId ?? null,
        input.appointmentId ? "appointment" : "walk_in",
        ticketNumber,
        context.userId ?? null,
      ],
    );
    return { id, ticketNumber };
  });
}

/** Sala de espera de una sucursal, para el staff: con nombre del paciente. */
export async function waitingRoom(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT c.id, c.patient_id, p.full_name AS patient_name, c.appointment_id, c.kind,
              c.ticket_number, c.status, c.checked_in_at, c.called_at
         FROM scheduling.checkin c
         JOIN crm.patient p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
        WHERE c.branch_id = $1 AND c.status IN ('waiting', 'called')
        ORDER BY c.checked_in_at ASC`,
      [branchId],
    );
    return rows;
  });
}

async function setCheckinStatus(
  context: SchedulingContext,
  checkinId: string,
  status: "called" | "done" | "left",
) {
  return withTenantTx(context, async (tx) => {
    const columna = status === "called" ? "called_at" : "completed_at";
    const { rowCount } = await tx.query(
      `UPDATE scheduling.checkin
          SET status = $2, ${columna} = now(), updated_at = now(), version = version + 1
        WHERE id = $1 AND status IN ('waiting', 'called')`,
      [checkinId, status],
    );
    if (!rowCount) {
      throw new DomainError("NOT_FOUND", "la fila de sala de espera no existe o ya se cerró", {
        checkinId,
      });
    }
    return { id: checkinId, status };
  });
}

export const callNext = (context: SchedulingContext, checkinId: string) =>
  setCheckinStatus(context, checkinId, "called");

export const completeCheckin = (context: SchedulingContext, checkinId: string) =>
  setCheckinStatus(context, checkinId, "done");

/**
 * Pantalla pública (AGE-11): sin sesión, solo números de turno. Nunca devuelve `patient_name`
 * ni ningún otro dato identificatorio — ver Supuestos de HU-051.
 */
export async function publicQueue(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const actual = await tx.query(
      `SELECT ticket_number FROM scheduling.checkin
        WHERE branch_id = $1 AND status = 'called'
        ORDER BY called_at DESC LIMIT 1`,
      [branchId],
    );
    const siguientes = await tx.query(
      `SELECT ticket_number FROM scheduling.checkin
        WHERE branch_id = $1 AND status = 'waiting'
        ORDER BY checked_in_at ASC LIMIT 5`,
      [branchId],
    );
    return {
      current: actual.rows[0] ? { ticketNumber: actual.rows[0].ticket_number } : null,
      next: siguientes.rows.map((row: { ticket_number: number }) => ({
        ticketNumber: row.ticket_number,
      })),
    };
  });
}
