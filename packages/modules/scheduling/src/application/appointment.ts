/**
 * Casos de uso de agenda.
 *
 * Si la base rechaza por superposición, se traduce a un error de dominio entendible: el usuario
 * necesita saber que el horario está ocupado, no leer un mensaje de PostgreSQL.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  type AppointmentStatus,
  assertAppointmentInput,
  assertTransition,
  endsAt,
  findConflict,
  freeSlots,
} from "../domain/appointment.ts";

export interface SchedulingContext {
  tenantId: TenantId;
  userId?: UserId;
}

const CONFLICTO_PG = "23P01"; // exclusion_violation

function esSuperposicion(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === CONFLICTO_PG
  );
}

export interface CreateAppointmentInput {
  branchId: string;
  patientId: string;
  serviceId: string;
  professionalId: string;
  resourceId?: string;
  startsAt: string;
  durationMinutes: number;
  priceMinor?: bigint;
}

export async function createAppointment(
  context: SchedulingContext,
  input: CreateAppointmentInput,
): Promise<{ appointmentId: string; endsAt: string }> {
  assertAppointmentInput({ startsAt: input.startsAt, durationMinutes: input.durationMinutes });
  const fin = endsAt(input.startsAt, input.durationMinutes);

  try {
    return await withTenantTx(context, async (tx) => {
      // el cliente debe existir y admitir turnos
      const { rows: paciente } = await tx.query("SELECT status FROM crm.patient WHERE id = $1", [
        input.patientId,
      ]);
      if (!paciente[0]) {
        throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId: input.patientId });
      }
      if (paciente[0].status === "deceased" || paciente[0].status === "legal") {
        throw new DomainError("PRECONDITION_FAILED", "el cliente no admite turnos nuevos", {
          status: paciente[0].status,
        });
      }

      const appointmentId = uuidv7();
      await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, id, branch_id, patient_id, service_id, professional_id, resource_id,
            starts_at, ends_at, price_minor, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          context.tenantId,
          appointmentId,
          input.branchId,
          input.patientId,
          input.serviceId,
          input.professionalId,
          input.resourceId ?? null,
          input.startsAt,
          fin,
          input.priceMinor ?? 0n,
          context.userId ?? null,
        ],
      );

      await tx.query(
        `INSERT INTO scheduling.appointment_status_history
           (tenant_id, appointment_id, from_status, to_status, created_by)
         VALUES ($1, $2, NULL, 'scheduled', $3)`,
        [context.tenantId, appointmentId, context.userId ?? null],
      );

      await publishEvent(
        tx,
        createEvent({
          type: "scheduling.appointment.created",
          tenantId: context.tenantId,
          payload: { appointmentId, patientId: input.patientId, startsAt: input.startsAt },
        }),
      );

      return { appointmentId, endsAt: fin };
    });
  } catch (error) {
    if (esSuperposicion(error)) {
      throw new DomainError(
        "CONFLICT",
        "el horario ya está ocupado para ese recurso o profesional",
        {
          startsAt: input.startsAt,
          endsAt: fin,
        },
      );
    }
    throw error;
  }
}

export async function changeAppointmentStatus(
  context: SchedulingContext,
  appointmentId: string,
  status: AppointmentStatus,
  reason?: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT status FROM scheduling.appointment WHERE id = $1", [
      appointmentId,
    ]);
    const actual = rows[0]?.status as AppointmentStatus | undefined;
    if (!actual) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });
    assertTransition(actual, status);

    await tx.query(
      "UPDATE scheduling.appointment SET status = $2, updated_at = now(), updated_by = $3, version = version + 1 WHERE id = $1",
      [appointmentId, status, context.userId ?? null],
    );
    await tx.query(
      `INSERT INTO scheduling.appointment_status_history
         (tenant_id, appointment_id, from_status, to_status, reason, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [context.tenantId, appointmentId, actual, status, reason ?? null, context.userId ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "scheduling.appointment.status_changed",
        tenantId: context.tenantId,
        payload: { appointmentId, from: actual, to: status, reason: reason ?? null },
      }),
    );

    return { appointmentId, status };
  });
}

/** Agenda de un día para una sucursal, con los datos que la pantalla necesita. */
export async function agendaForDay(
  context: SchedulingContext,
  input: { branchId: string; day: string },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status, a.price_minor, a.currency,
              p.full_name AS patient_name, p.id AS patient_id,
              s.name AS service_name, s.duration_minutes,
              pr.full_name AS professional_name,
              r.name AS resource_name
         FROM scheduling.appointment a
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         LEFT JOIN scheduling.resource r ON r.tenant_id = a.tenant_id AND r.id = a.resource_id
        WHERE a.branch_id = $1
          AND a.starts_at >= $2::date
          AND a.starts_at < ($2::date + interval '1 day')
        ORDER BY a.starts_at`,
      [input.branchId, input.day],
    );
    return rows;
  });
}

/** Huecos libres de un profesional en una jornada. */
export async function availability(
  context: SchedulingContext,
  input: {
    professionalId: string;
    dayStart: string;
    dayEnd: string;
    durationMinutes: number;
    slotMinutes?: number;
  },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT starts_at, ends_at, status
         FROM scheduling.appointment
        WHERE professional_id = $1 AND starts_at < $3 AND ends_at > $2`,
      [input.professionalId, input.dayStart, input.dayEnd],
    );

    const ocupados = rows.map(
      (row: { starts_at: string; ends_at: string; status: AppointmentStatus }) => ({
        startsAt: new Date(row.starts_at).toISOString(),
        endsAt: new Date(row.ends_at).toISOString(),
        status: row.status,
      }),
    );

    return freeSlots({
      dayStart: input.dayStart,
      dayEnd: input.dayEnd,
      slotMinutes: input.slotMinutes ?? 15,
      durationMinutes: input.durationMinutes,
      busy: ocupados,
    });
  });
}

/** Reprograma un turno: cancela el original y crea uno nuevo enlazado. */
export async function rescheduleAppointment(
  context: SchedulingContext,
  appointmentId: string,
  input: { startsAt: string; durationMinutes: number; reason?: string },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT branch_id, patient_id, service_id, professional_id, resource_id, price_minor
         FROM scheduling.appointment WHERE id = $1`,
      [appointmentId],
    );
    const original = rows[0];
    if (!original) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });

    await tx.query(
      "UPDATE scheduling.appointment SET status = 'rescheduled', updated_at = now(), version = version + 1 WHERE id = $1",
      [appointmentId],
    );

    const nuevoId = uuidv7();
    const fin = endsAt(input.startsAt, input.durationMinutes);
    await tx.query(
      `INSERT INTO scheduling.appointment
         (tenant_id, id, branch_id, patient_id, service_id, professional_id, resource_id,
          starts_at, ends_at, price_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        context.tenantId,
        nuevoId,
        original.branch_id,
        original.patient_id,
        original.service_id,
        original.professional_id,
        original.resource_id,
        input.startsAt,
        fin,
        original.price_minor,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "scheduling.appointment.rescheduled",
        tenantId: context.tenantId,
        payload: { from: appointmentId, to: nuevoId, reason: input.reason ?? null },
      }),
    );

    return { appointmentId: nuevoId, replaced: appointmentId };
  });
}

/** Consulta si un horario está libre, sin escribir nada. */
export async function checkAvailability(
  tx: Tx,
  input: { professionalId: string; startsAt: string; endsAt: string },
) {
  const { rows } = await tx.query(
    `SELECT starts_at, ends_at, status FROM scheduling.appointment
      WHERE professional_id = $1 AND starts_at < $3 AND ends_at > $2`,
    [input.professionalId, input.startsAt, input.endsAt],
  );
  const ocupados = rows.map(
    (row: { starts_at: string; ends_at: string; status: AppointmentStatus }) => ({
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
      status: row.status,
    }),
  );
  return !findConflict({ startsAt: input.startsAt, endsAt: input.endsAt }, ocupados);
}
