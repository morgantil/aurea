/**
 * Casos de uso de agenda.
 *
 * Si la base rechaza por superposición, se traduce a un error de dominio entendible: el usuario
 * necesita saber que el horario está ocupado, no leer un mensaje de PostgreSQL.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  type AppointmentStatus,
  assertAppointmentInput,
  assertBookable,
  assertTransition,
  type BlockedInterval,
  type BusinessHours,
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
  resourceIds?: string[];
  startsAt: string;
  durationMinutes: number;
  priceMinor?: bigint;
  overbookReason?: string;
  seriesId?: string;
  seriesIndex?: number;
}

/** Normaliza `resourceId` (uno) y `resourceIds` (varios, AGE-04) a una sola lista sin duplicados. */
function resolveResourceIds(input: { resourceId?: string; resourceIds?: string[] }): string[] {
  const todos = [...(input.resourceIds ?? []), ...(input.resourceId ? [input.resourceId] : [])];
  return [...new Set(todos)];
}

/** Bloqueos, horario y feriado que aplican a una franja de una sucursal/profesional/recursos. */
async function conflictContext(
  tx: Tx,
  input: {
    branchId: string;
    professionalId?: string;
    resourceId?: string;
    resourceIds?: string[];
    startsAt: string;
    endsAt: string;
  },
): Promise<{
  blocks: BlockedInterval[];
  hours: BusinessHours | undefined;
  holiday: boolean;
  personalDayOff: boolean;
}> {
  const resourceIds = resolveResourceIds(input);
  const { rows: bloqueos } = await tx.query(
    `SELECT starts_at, ends_at FROM scheduling.block
      WHERE branch_id = $1
        AND (professional_id IS NULL OR professional_id = $2)
        AND (resource_id IS NULL OR resource_id = ANY($3::uuid[]))
        AND starts_at < $5 AND ends_at > $4`,
    [input.branchId, input.professionalId ?? null, resourceIds, input.startsAt, input.endsAt],
  );

  // feriado propio de la sucursal (`scheduling.holiday`) o del negocio entero (`app.holiday`,
  // ORG-03/HU-102): cualquiera de los dos bloquea, se suman, uno no reemplaza al otro.
  const { rows: feriados } = await tx.query(
    `SELECT 1 FROM scheduling.holiday WHERE branch_id = $1 AND on_date = $2::date
     UNION ALL
     SELECT 1 FROM app.holiday WHERE day = $2::date
     LIMIT 1`,
    [input.branchId, input.startsAt.slice(0, 10)],
  );

  const { hours, personalDayOff } = await resolveHours(tx, {
    branchId: input.branchId,
    ...(input.professionalId ? { professionalId: input.professionalId } : {}),
    date: input.startsAt.slice(0, 10),
    weekday: new Date(input.startsAt).getUTCDay(),
  });

  return {
    blocks: bloqueos.map((row: { starts_at: string; ends_at: string }) => ({
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
    })),
    hours,
    holiday: feriados.length > 0,
    personalDayOff,
  };
}

/**
 * Horario que aplica para un profesional en una fecha (RRH-03), de más específico a más general:
 * excepción puntual de esa fecha → plantilla propia del profesional para ese día de semana →
 * plantilla de la sucursal → sin restricción.
 */
async function resolveHours(
  tx: Tx,
  input: { branchId: string; professionalId?: string; date: string; weekday: number },
): Promise<{ hours: BusinessHours | undefined; personalDayOff: boolean }> {
  if (input.professionalId) {
    const { rows: excepcion } = await tx.query(
      `SELECT opens_at::text AS opens_at, closes_at::text AS closes_at, closed
         FROM scheduling.schedule_exception
        WHERE professional_id = $1 AND on_date = $2::date`,
      [input.professionalId, input.date],
    );
    if (excepcion[0]) {
      if (excepcion[0].closed) return { hours: undefined, personalDayOff: true };
      return { hours: horasA(excepcion[0]), personalDayOff: false };
    }

    const { rows: propio } = await tx.query(
      `SELECT opens_at::text AS opens_at, closes_at::text AS closes_at
         FROM scheduling.business_hours WHERE professional_id = $1 AND weekday = $2`,
      [input.professionalId, input.weekday],
    );
    if (propio[0]) return { hours: horasA(propio[0]), personalDayOff: false };
  }

  const { rows: sucursal } = await tx.query(
    `SELECT opens_at::text AS opens_at, closes_at::text AS closes_at
       FROM scheduling.business_hours WHERE branch_id = $1 AND professional_id IS NULL AND weekday = $2`,
    [input.branchId, input.weekday],
  );
  return { hours: horasA(sucursal[0]), personalDayOff: false };
}

function horasA(
  row: { opens_at: string; closes_at: string } | undefined,
): BusinessHours | undefined {
  if (!row) return undefined;
  return { opensAt: row.opens_at.slice(0, 5), closesAt: row.closes_at.slice(0, 5) };
}

/**
 * Valida horario, bloqueos y feriados (HU-027) para quien no tiene — ni puede tener — el permiso
 * de sobrecupo: usada por `portal.reschedule`, donde el paciente reprograma su propio turno sin
 * ninguna sesión interna de por medio.
 */
export async function assertAppointmentBookable(
  context: SchedulingContext,
  input: {
    branchId: string;
    professionalId?: string;
    resourceId?: string;
    startsAt: string;
    endsAt: string;
  },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const conflictos = await conflictContext(tx, input);
    assertBookable({ startsAt: input.startsAt, endsAt: input.endsAt }, conflictos);
  });
}

/**
 * Todos los recursos deben existir y estar activos (caso borde de HU-002: uno se desactivó entre
 * la selección y la confirmación).
 */
async function assertResourcesActive(tx: Tx, resourceIds: string[]): Promise<void> {
  if (resourceIds.length === 0) return;
  const { rows } = await tx.query(
    "SELECT id FROM scheduling.resource WHERE id = ANY($1::uuid[]) AND active",
    [resourceIds],
  );
  const activos = new Set(rows.map((row: { id: string }) => row.id));
  const faltantes = resourceIds.filter((id) => !activos.has(id));
  if (faltantes.length > 0) {
    throw new DomainError("PRECONDITION_FAILED", "hay un recurso inexistente o desactivado", {
      resourceIds: faltantes,
    });
  }
}

/**
 * Reserva atómica de varios recursos (AGE-04, HU-002): antes de escribir nada, busca si alguno ya
 * está ocupado en ese horario y, si lo está, lo nombra en el error — a diferencia del 409 genérico
 * de una violación de la restricción de la base, que no sabe decir cuál de los recursos chocó.
 *
 * Sigue existiendo una corrida posible entre esta lectura y el `INSERT` (dos personas reservando
 * el mismo recurso al mismo instante): para ese caso, la restricción de exclusión de
 * `appointment_resource` es quien de verdad lo impide; esta función solo mejora el mensaje del
 * caso común, sin reemplazar esa garantía.
 */
async function assertResourcesAvailable(
  tx: Tx,
  input: { resourceIds: string[]; startsAt: string; endsAt: string },
): Promise<void> {
  if (input.resourceIds.length === 0) return;
  const { rows } = await tx.query(
    `SELECT ar.resource_id, r.name AS resource_name
       FROM scheduling.appointment_resource ar
       JOIN scheduling.resource r ON r.tenant_id = ar.tenant_id AND r.id = ar.resource_id
      WHERE ar.resource_id = ANY($1::uuid[])
        AND ar.status <> 'cancelled'
        AND ar.starts_at < $3 AND ar.ends_at > $2
      LIMIT 1`,
    [input.resourceIds, input.startsAt, input.endsAt],
  );
  const conflicto = rows[0] as { resource_id: string; resource_name: string } | undefined;
  if (conflicto) {
    throw new DomainError(
      "CONFLICT",
      `el recurso "${conflicto.resource_name}" ya está ocupado en ese horario`,
      { resourceId: conflicto.resource_id, startsAt: input.startsAt, endsAt: input.endsAt },
    );
  }
}

async function insertAppointmentResources(
  tx: Tx,
  input: {
    tenantId: string;
    appointmentId: string;
    resourceIds: string[];
    startsAt: string;
    endsAt: string;
  },
): Promise<void> {
  for (const resourceId of input.resourceIds) {
    await tx.query(
      `INSERT INTO scheduling.appointment_resource
         (tenant_id, appointment_id, resource_id, starts_at, ends_at, status)
       VALUES ($1,$2,$3,$4,$5,'scheduled')`,
      [input.tenantId, input.appointmentId, resourceId, input.startsAt, input.endsAt],
    );
  }
}

export async function createAppointment(
  context: SchedulingContext,
  input: CreateAppointmentInput,
  options?: { allowOverbook?: boolean; allowServiceOverride?: boolean },
  restrictToOwner?: string,
): Promise<{ appointmentId: string; endsAt: string }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  assertAppointmentInput({ startsAt: input.startsAt, durationMinutes: input.durationMinutes });
  const fin = endsAt(input.startsAt, input.durationMinutes);
  const resourceIds = resolveResourceIds(input);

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

      await assertResourcesActive(tx, resourceIds);

      const conflictos = await conflictContext(tx, {
        branchId: input.branchId,
        professionalId: input.professionalId,
        resourceIds,
        startsAt: input.startsAt,
        endsAt: fin,
      });
      assertBookable({ startsAt: input.startsAt, endsAt: fin }, conflictos, {
        allowOverbook: options?.allowOverbook ?? false,
        ...(input.overbookReason ? { overbookReason: input.overbookReason } : {}),
      });
      // el sobrecupo de horario/bloqueo no dispensa de la atomicidad: un recurso ocupado por otro
      // turno siempre se rechaza, tenga o no permiso de sobrecupo quien pregunta
      await assertResourcesAvailable(tx, { resourceIds, startsAt: input.startsAt, endsAt: fin });

      // servicios habilitados por profesional (HU-030): sin ninguna fila declarada, cualquier
      // servicio se puede agendar — la ausencia de configuración nunca es una restricción sorpresa
      const { rows: declarados } = await tx.query(
        "SELECT service_id FROM scheduling.professional_service WHERE professional_id = $1",
        [input.professionalId],
      );
      if (declarados.length > 0) {
        const habilitado = declarados.some(
          (row: { service_id: string }) => row.service_id === input.serviceId,
        );
        if (!habilitado && !options?.allowServiceOverride) {
          throw new DomainError(
            "PRECONDITION_FAILED",
            "ese servicio no está habilitado para este profesional",
            { professionalId: input.professionalId, serviceId: input.serviceId },
          );
        }
      }

      const appointmentId = uuidv7();
      await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, id, branch_id, patient_id, service_id, professional_id, resource_id,
            starts_at, ends_at, price_minor, overbook_reason, series_id, series_index, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          context.tenantId,
          appointmentId,
          input.branchId,
          input.patientId,
          input.serviceId,
          input.professionalId,
          resourceIds[0] ?? null,
          input.startsAt,
          fin,
          input.priceMinor ?? 0n,
          input.overbookReason ?? null,
          input.seriesId ?? null,
          input.seriesIndex ?? null,
          context.userId ?? null,
        ],
      );

      // atómico porque vive en la misma transacción que el INSERT de arriba: si la restricción de
      // exclusión de `appointment_resource` rechaza cualquiera de los recursos, todo el `INSERT`
      // del turno se deshace también — nunca queda un turno creado con solo algunos recursos
      await insertAppointmentResources(tx, {
        tenantId: context.tenantId,
        appointmentId,
        resourceIds,
        startsAt: input.startsAt,
        endsAt: fin,
      });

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
  restrictToOwner?: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT status, patient_id FROM scheduling.appointment WHERE id = $1",
      [appointmentId],
    );
    const actual = rows[0]?.status as AppointmentStatus | undefined;
    if (!actual) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });
    await assertPatientInCartera(context, rows[0].patient_id, restrictToOwner);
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
/**
 * Agenda de un día para una sucursal, con los datos que la pantalla necesita.
 *
 * El "día" que manda la pantalla es la fecha local de quien lo pide, no la de la sesión de
 * Postgres (que vive en UTC). Sin la zona horaria de la sucursal, `$2::date` se interpreta en UTC
 * y el límite del día queda corrido: durante las últimas horas de cada jornada (en Argentina,
 * UTC-3, desde las 21:00) un turno de "hoy" cae del lado de "mañana" y la agenda se ve vacía.
 */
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
         LEFT JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         LEFT JOIN scheduling.resource r ON r.tenant_id = a.tenant_id AND r.id = a.resource_id
         LEFT JOIN app.branch br ON br.tenant_id = a.tenant_id AND br.id = a.branch_id
        WHERE a.branch_id = $1
          AND a.starts_at >= ($2::date)::timestamp AT TIME ZONE coalesce(br.time_zone, 'America/Argentina/Buenos_Aires')
          AND a.starts_at < ($2::date + interval '1 day') AT TIME ZONE coalesce(br.time_zone, 'America/Argentina/Buenos_Aires')
        ORDER BY a.starts_at`,
      [input.branchId, input.day],
    );
    return rows;
  });
}

/**
 * Huecos libres de un profesional en una jornada.
 *
 * Nunca ofrece un hueco fuera del horario de atención de su sucursal, sobre un bloqueo, o en un
 * feriado (AGE-06). La sucursal se resuelve del profesional: quien pide disponibilidad no
 * necesita saber a qué sucursal pertenece.
 */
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

    const { rows: profesional } = await tx.query(
      "SELECT branch_id FROM scheduling.professional WHERE id = $1",
      [input.professionalId],
    );
    const branchId = profesional[0]?.branch_id as string | undefined;
    if (!branchId) {
      return freeSlots({
        dayStart: input.dayStart,
        dayEnd: input.dayEnd,
        slotMinutes: input.slotMinutes ?? 15,
        durationMinutes: input.durationMinutes,
        busy: ocupados,
      });
    }

    const { blocks, hours, holiday, personalDayOff } = await conflictContext(tx, {
      branchId,
      professionalId: input.professionalId,
      startsAt: input.dayStart,
      endsAt: input.dayEnd,
    });
    if (holiday || personalDayOff) return [];

    let dayStart = input.dayStart;
    let dayEnd = input.dayEnd;
    if (hours) {
      const fecha = input.dayStart.slice(0, 10);
      const apertura = `${fecha}T${hours.opensAt}:00.000Z`;
      const cierre = `${fecha}T${hours.closesAt}:00.000Z`;
      if (apertura > dayStart) dayStart = apertura;
      if (cierre < dayEnd) dayEnd = cierre;
    }

    return freeSlots({
      dayStart,
      dayEnd,
      slotMinutes: input.slotMinutes ?? 15,
      durationMinutes: input.durationMinutes,
      busy: ocupados,
      blocked: blocks,
    });
  });
}

/** Reprograma un turno: cancela el original y crea uno nuevo enlazado. */
/**
 * Reprograma un turno respetando las mismas reglas que agendar uno nuevo (horario, bloqueos,
 * feriados): antes de esta historia, reprogramar no verificaba ninguna — se podía mover un turno
 * a un horario bloqueado o fuera de atención sin que nada lo frenara.
 */
export async function rescheduleAppointment(
  context: SchedulingContext,
  appointmentId: string,
  input: { startsAt: string; durationMinutes: number; reason?: string; overbookReason?: string },
  options?: { allowOverbook?: boolean },
  restrictToOwner?: string,
) {
  const fin = endsAt(input.startsAt, input.durationMinutes);
  try {
    return await withTenantTx(context, async (tx) => {
      const { rows } = await tx.query(
        `SELECT branch_id, patient_id, service_id, professional_id, resource_id, price_minor,
                series_id, series_index
         FROM scheduling.appointment WHERE id = $1`,
        [appointmentId],
      );
      const original = rows[0];
      if (!original) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });
      await assertPatientInCartera(context, original.patient_id, restrictToOwner);

      // los recursos del turno original son los que figuran en `appointment_resource`, no solo
      // el primero que quedó en `appointment.resource_id` (AGE-04): reprogramar debe arrastrarlos
      // a todos, igual que agendar uno nuevo los reserva a todos
      const { rows: recursosOriginales } = await tx.query(
        "SELECT resource_id FROM scheduling.appointment_resource WHERE appointment_id = $1",
        [appointmentId],
      );
      const resourceIds = resolveResourceIds({
        resourceId: original.resource_id ?? undefined,
        resourceIds: recursosOriginales.map((row: { resource_id: string }) => row.resource_id),
      });

      const conflictos = await conflictContext(tx, {
        branchId: original.branch_id,
        professionalId: original.professional_id,
        resourceIds,
        startsAt: input.startsAt,
        endsAt: fin,
      });
      assertBookable({ startsAt: input.startsAt, endsAt: fin }, conflictos, {
        allowOverbook: options?.allowOverbook ?? false,
        ...(input.overbookReason ? { overbookReason: input.overbookReason } : {}),
      });
      await assertResourcesAvailable(tx, { resourceIds, startsAt: input.startsAt, endsAt: fin });

      await tx.query(
        "UPDATE scheduling.appointment SET status = 'rescheduled', updated_at = now(), version = version + 1 WHERE id = $1",
        [appointmentId],
      );

      const nuevoId = uuidv7();
      await tx.query(
        `INSERT INTO scheduling.appointment
         (tenant_id, id, branch_id, patient_id, service_id, professional_id, resource_id,
          starts_at, ends_at, price_minor, series_id, series_index, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          context.tenantId,
          nuevoId,
          original.branch_id,
          original.patient_id,
          original.service_id,
          original.professional_id,
          resourceIds[0] ?? null,
          input.startsAt,
          fin,
          original.price_minor,
          original.series_id,
          original.series_index,
          context.userId ?? null,
        ],
      );

      await insertAppointmentResources(tx, {
        tenantId: context.tenantId,
        appointmentId: nuevoId,
        resourceIds,
        startsAt: input.startsAt,
        endsAt: fin,
      });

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
  } catch (error) {
    // bug real, encontrado al cerrar HU-021/AGE-17: a diferencia de `createAppointment`, esta
    // función nunca atrapaba la superposición de horario — un 500 crudo de Postgres en vez de un
    // 409 entendible al reprogramar a un horario ya ocupado.
    if (esSuperposicion(error)) {
      throw new DomainError(
        "CONFLICT",
        "el horario ya está ocupado para ese recurso o profesional",
        { startsAt: input.startsAt, endsAt: fin },
      );
    }
    throw error;
  }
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

// ---------------------------------------------------------------- horarios, bloqueos, feriados

/**
 * Horario de atención: de la sucursal, o propio de un profesional si se manda `professionalId`
 * (RRH-03) — la plantilla propia pisa la general, pero son filas distintas (índices parciales
 * separados), no la misma fila reutilizada.
 */
export async function setBusinessHours(
  context: SchedulingContext,
  input: {
    branchId: string;
    weekday: number;
    opensAt: string;
    closesAt: string;
    professionalId?: string;
  },
): Promise<{ id: string }> {
  if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6) {
    throw new DomainError("VALIDATION_FAILED", "weekday debe ser 0 (domingo) a 6 (sábado)");
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    const conflictTarget = input.professionalId
      ? "(tenant_id, professional_id, weekday) WHERE professional_id IS NOT NULL"
      : "(tenant_id, branch_id, weekday) WHERE professional_id IS NULL";
    const { rows } = await tx.query(
      `INSERT INTO scheduling.business_hours
         (tenant_id, id, branch_id, weekday, opens_at, closes_at, professional_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT ${conflictTarget}
       DO UPDATE SET opens_at = $5, closes_at = $6, updated_by = $8, updated_at = now()
       RETURNING id`,
      [
        context.tenantId,
        id,
        input.branchId,
        input.weekday,
        input.opensAt,
        input.closesAt,
        input.professionalId ?? null,
        context.userId ?? null,
      ],
    );
    return { id: rows[0].id as string };
  });
}

export async function listBusinessHours(
  context: SchedulingContext,
  branchId: string,
  professionalId?: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = professionalId
      ? await tx.query(
          `SELECT id, weekday, opens_at::text AS opens_at, closes_at::text AS closes_at
             FROM scheduling.business_hours WHERE professional_id = $1
            ORDER BY weekday`,
          [professionalId],
        )
      : await tx.query(
          `SELECT id, weekday, opens_at::text AS opens_at, closes_at::text AS closes_at
             FROM scheduling.business_hours WHERE branch_id = $1 AND professional_id IS NULL
            ORDER BY weekday`,
          [branchId],
        );
    return rows;
  });
}

export async function createHoliday(
  context: SchedulingContext,
  input: { branchId: string; date: string; name: string },
): Promise<{ id: string }> {
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el feriado necesita un nombre");
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.holiday (tenant_id, id, branch_id, on_date, name, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (tenant_id, branch_id, on_date) DO UPDATE SET name = $5`,
      [context.tenantId, id, input.branchId, input.date, input.name.trim(), context.userId ?? null],
    );
    return { id };
  });
}

export async function listHolidays(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, on_date::text AS on_date, name
         FROM scheduling.holiday WHERE branch_id = $1 ORDER BY on_date`,
      [branchId],
    );
    return rows;
  });
}

/**
 * Turnos (no cancelados) que quedan en conflicto con una ventana de bloqueo, para el profesional
 * o el recurso indicado (RRH-04). No cancela ni reasigna nada — es información para decidir.
 */
async function blockConflicts(
  tx: Tx,
  input: { professionalId?: string; resourceId?: string; startsAt: string; endsAt: string },
): Promise<
  { appointmentId: string; startsAt: string; patientName: string; serviceName: string }[]
> {
  if (!input.professionalId && !input.resourceId) return [];
  const { rows } = await tx.query(
    `SELECT a.id AS appointment_id, a.starts_at, p.full_name AS patient_name, s.name AS service_name
       FROM scheduling.appointment a
       JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
       JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
      WHERE a.status <> 'cancelled'
        AND a.starts_at < $2 AND a.ends_at > $1
        AND ($3::uuid IS NULL OR a.professional_id = $3)
        AND ($4::uuid IS NULL OR a.resource_id = $4)
      ORDER BY a.starts_at`,
    [input.startsAt, input.endsAt, input.professionalId ?? null, input.resourceId ?? null],
  );
  return rows.map(
    (row: {
      appointment_id: string;
      starts_at: string;
      patient_name: string;
      service_name: string;
    }) => ({
      appointmentId: row.appointment_id,
      startsAt: new Date(row.starts_at).toISOString(),
      patientName: row.patient_name,
      serviceName: row.service_name,
    }),
  );
}

export async function createBlock(
  context: SchedulingContext,
  input: {
    branchId: string;
    professionalId?: string;
    resourceId?: string;
    startsAt: string;
    endsAt: string;
    reason: string;
  },
): Promise<{
  id: string;
  conflicts: {
    appointmentId: string;
    startsAt: string;
    patientName: string;
    serviceName: string;
  }[];
}> {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el bloqueo necesita un motivo");
  }
  if (new Date(input.endsAt).getTime() <= new Date(input.startsAt).getTime()) {
    throw new DomainError("VALIDATION_FAILED", "el fin del bloqueo debe ser posterior al inicio");
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.block
         (tenant_id, id, branch_id, professional_id, resource_id, starts_at, ends_at, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        id,
        input.branchId,
        input.professionalId ?? null,
        input.resourceId ?? null,
        input.startsAt,
        input.endsAt,
        input.reason.trim(),
        context.userId ?? null,
      ],
    );
    const conflicts = await blockConflicts(tx, {
      ...(input.professionalId ? { professionalId: input.professionalId } : {}),
      ...(input.resourceId ? { resourceId: input.resourceId } : {}),
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
    return { id, conflicts };
  });
}

export async function listBlocks(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, professional_id, resource_id, starts_at::text AS starts_at,
              ends_at::text AS ends_at, reason
         FROM scheduling.block WHERE branch_id = $1 ORDER BY starts_at DESC`,
      [branchId],
    );
    return rows;
  });
}

// ---------------------------------------------------------------- servicios habilitados (HU-030)

/** Habilita un servicio para un profesional. Declarar el primero activa la restricción. */
export async function enableService(
  context: SchedulingContext,
  professionalId: string,
  serviceId: string,
): Promise<{ professionalId: string; serviceId: string }> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO scheduling.professional_service (tenant_id, professional_id, service_id, created_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, professional_id, service_id) DO NOTHING`,
      [context.tenantId, professionalId, serviceId, context.userId ?? null],
    );
  });
  return { professionalId, serviceId };
}

/** Quita un servicio habilitado. Si era el único, el profesional vuelve a quedar sin restricción. */
export async function disableService(
  context: SchedulingContext,
  professionalId: string,
  serviceId: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "DELETE FROM scheduling.professional_service WHERE professional_id = $1 AND service_id = $2",
      [professionalId, serviceId],
    );
  });
}

export async function listEnabledServices(context: SchedulingContext, professionalId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT ps.service_id, s.name
         FROM scheduling.professional_service ps
         JOIN catalog.service s ON s.tenant_id = ps.tenant_id AND s.id = ps.service_id
        WHERE ps.professional_id = $1
        ORDER BY s.name`,
      [professionalId],
    );
    return rows;
  });
}

/** Turnos futuros y abiertos que quedaron sin profesional al dar de baja a alguien (RRH-08). */
export async function listUnassignedAppointments(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, p.full_name AS patient_name, s.name AS service_name
         FROM scheduling.appointment a
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
        WHERE a.branch_id = $1
          AND a.professional_id IS NULL
          AND a.status NOT IN ('cancelled', 'attended', 'no_show', 'rescheduled')
        ORDER BY a.starts_at`,
      [branchId],
    );
    return rows;
  });
}

/**
 * ORG-02 (HU-124): `org` necesita saber si una sucursal tiene turnos futuros antes de
 * desactivarla, sin leer `scheduling.appointment` directo (una sola puerta por módulo).
 */
export async function hasFutureAppointments(
  context: SchedulingContext,
  branchId: string,
): Promise<boolean> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT 1
         FROM scheduling.appointment
        WHERE branch_id = $1
          AND starts_at > now()
          AND status IN ('scheduled', 'confirmed', 'in_room')
        LIMIT 1`,
      [branchId],
    );
    return rows.length > 0;
  });
}

// --------------------------------------------- horario propio y excepciones (HU-032), RRH-08

/** Excepción puntual al horario habitual de un profesional: otro horario, o el día cerrado. */
export async function createScheduleException(
  context: SchedulingContext,
  input: {
    professionalId: string;
    date: string;
    opensAt?: string;
    closesAt?: string;
    closed?: boolean;
  },
): Promise<{ id: string }> {
  const closed = input.closed ?? false;
  if (!closed && (!input.opensAt || !input.closesAt)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "opensAt y closesAt son obligatorios salvo que closed sea true",
    );
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.schedule_exception
         (tenant_id, id, professional_id, on_date, opens_at, closes_at, closed, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (tenant_id, professional_id, on_date)
       DO UPDATE SET opens_at = $5, closes_at = $6, closed = $7`,
      [
        context.tenantId,
        id,
        input.professionalId,
        input.date,
        closed ? null : input.opensAt,
        closed ? null : input.closesAt,
        closed,
        context.userId ?? null,
      ],
    );
    return { id };
  });
}

export async function listScheduleExceptions(context: SchedulingContext, professionalId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, on_date::text AS on_date, opens_at::text AS opens_at,
              closes_at::text AS closes_at, closed
         FROM scheduling.schedule_exception
        WHERE professional_id = $1 ORDER BY on_date`,
      [professionalId],
    );
    return rows;
  });
}

// ---------------------------------------------------------------- series de turnos (AGE-12, HU-041)

export interface CreateAppointmentSeriesInput {
  branchId: string;
  patientId: string;
  serviceId: string;
  professionalId: string;
  resourceId?: string;
  startsAt: string;
  durationMinutes: number;
  intervalWeeks: number;
  occurrences: number;
}

/**
 * Genera varias ocurrencias con un patrón semanal (AGE-12). No es todo-o-nada: una fecha en
 * conflicto se omite y las demás se crean igual — ver el supuesto en HU-041.
 */
export async function createAppointmentSeries(
  context: SchedulingContext,
  input: CreateAppointmentSeriesInput,
  restrictToOwner?: string,
): Promise<{
  seriesId: string;
  created: { appointmentId: string; startsAt: string }[];
  skipped: { startsAt: string; reason: string }[];
}> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  if (!Number.isInteger(input.intervalWeeks) || input.intervalWeeks <= 0) {
    throw new DomainError("VALIDATION_FAILED", "intervalWeeks debe ser un entero positivo");
  }
  if (!Number.isInteger(input.occurrences) || input.occurrences <= 0 || input.occurrences > 52) {
    throw new DomainError("VALIDATION_FAILED", "occurrences debe ser un entero entre 1 y 52");
  }

  const seriesId = uuidv7();
  await withTenantTx(context, (tx) =>
    tx.query(
      `INSERT INTO scheduling.appointment_series
         (tenant_id, id, branch_id, patient_id, service_id, professional_id, resource_id,
          interval_weeks, occurrences, duration_minutes, first_starts_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        context.tenantId,
        seriesId,
        input.branchId,
        input.patientId,
        input.serviceId,
        input.professionalId,
        input.resourceId ?? null,
        input.intervalWeeks,
        input.occurrences,
        input.durationMinutes,
        input.startsAt,
        context.userId ?? null,
      ],
    ),
  );

  const created: { appointmentId: string; startsAt: string }[] = [];
  const skipped: { startsAt: string; reason: string }[] = [];
  const inicio = new Date(input.startsAt).getTime();
  const pasoMs = input.intervalWeeks * 7 * 24 * 60 * 60 * 1000;

  for (let indice = 0; indice < input.occurrences; indice += 1) {
    const startsAt = new Date(inicio + indice * pasoMs).toISOString();
    try {
      const resultado = await createAppointment(
        context,
        {
          branchId: input.branchId,
          patientId: input.patientId,
          serviceId: input.serviceId,
          professionalId: input.professionalId,
          ...(input.resourceId ? { resourceId: input.resourceId } : {}),
          startsAt,
          durationMinutes: input.durationMinutes,
          seriesId,
          seriesIndex: indice,
        },
        undefined,
        restrictToOwner,
      );
      created.push({ appointmentId: resultado.appointmentId, startsAt });
    } catch (error) {
      if (error instanceof DomainError) {
        skipped.push({ startsAt, reason: error.message });
      } else {
        throw error;
      }
    }
  }

  return { seriesId, created, skipped };
}

export async function listSeriesAppointments(context: SchedulingContext, seriesId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, starts_at, ends_at, status, series_index
         FROM scheduling.appointment
        WHERE series_id = $1
        ORDER BY series_index ASC`,
      [seriesId],
    );
    return rows;
  });
}

/** Cancela las ocurrencias futuras y no canceladas de una serie; no toca las pasadas ni las ya cerradas. */
export async function cancelSeries(
  context: SchedulingContext,
  seriesId: string,
  reason?: string,
  restrictToOwner?: string,
): Promise<{ cancelled: number }> {
  const ocurrencias = await withTenantTx(context, (tx) =>
    tx.query(
      `SELECT id FROM scheduling.appointment
        WHERE series_id = $1 AND starts_at > now() AND status IN ('scheduled', 'confirmed')`,
      [seriesId],
    ),
  );
  if (ocurrencias.rows.length === 0) {
    throw new DomainError("NOT_FOUND", "la serie no existe o no tiene ocurrencias para cancelar", {
      seriesId,
    });
  }

  let cancelled = 0;
  for (const fila of ocurrencias.rows as { id: string }[]) {
    await changeAppointmentStatus(context, fila.id, "cancelled", reason, restrictToOwner);
    cancelled += 1;
  }
  return { cancelled };
}

// ---------------------------------------------------------------- lista de espera (AGE-13, HU-042)

export interface JoinWaitlistInput {
  branchId: string;
  patientId: string;
  serviceId: string;
  professionalId?: string;
  preferredWeekdays: number[];
  preferredFrom: string;
  preferredTo: string;
}

function assertWaitlistInput(input: JoinWaitlistInput): void {
  if (input.preferredWeekdays.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "elegí al menos un día de la semana");
  }
  if (input.preferredWeekdays.some((dia) => !Number.isInteger(dia) || dia < 0 || dia > 6)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "preferredWeekdays debe ser 0 (domingo) a 6 (sábado)",
    );
  }
  if (input.preferredFrom >= input.preferredTo) {
    throw new DomainError("VALIDATION_FAILED", "preferredTo debe ser posterior a preferredFrom");
  }
}

export async function joinWaitlist(
  context: SchedulingContext,
  input: JoinWaitlistInput,
  restrictToOwner?: string,
): Promise<{ id: string }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  assertWaitlistInput(input);
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.waitlist_entry
         (tenant_id, id, branch_id, patient_id, service_id, professional_id,
          preferred_weekdays, preferred_from, preferred_to, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        context.tenantId,
        id,
        input.branchId,
        input.patientId,
        input.serviceId,
        input.professionalId ?? null,
        input.preferredWeekdays,
        input.preferredFrom,
        input.preferredTo,
        context.userId ?? null,
      ],
    );
    return { id };
  });
}

export async function listWaitlist(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT w.id, w.patient_id, p.full_name AS patient_name, w.service_id, w.professional_id,
              w.preferred_weekdays, w.preferred_from::text AS preferred_from,
              w.preferred_to::text AS preferred_to, w.created_at
         FROM scheduling.waitlist_entry w
         JOIN crm.patient p ON p.tenant_id = w.tenant_id AND p.id = w.patient_id
        WHERE w.branch_id = $1 AND w.status = 'open'
        ORDER BY w.created_at ASC`,
      [branchId],
    );
    return rows;
  });
}

export async function cancelWaitlistEntry(
  context: SchedulingContext,
  entryId: string,
  restrictToOwner?: string,
): Promise<{ id: string; status: "cancelled" }> {
  return withTenantTx(context, async (tx) => {
    const previa = await tx.query(
      "SELECT patient_id FROM scheduling.waitlist_entry WHERE id = $1 AND status = 'open'",
      [entryId],
    );
    if (!previa.rows[0]) throw new DomainError("NOT_FOUND", "la anotación no existe", { entryId });
    await assertPatientInCartera(context, previa.rows[0].patient_id, restrictToOwner);

    const { rowCount } = await tx.query(
      `UPDATE scheduling.waitlist_entry SET status = 'cancelled', updated_at = now(), version = version + 1
        WHERE id = $1 AND status = 'open'`,
      [entryId],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "la anotación no existe", { entryId });
    return { id: entryId, status: "cancelled" as const };
  });
}

/**
 * Anotados compatibles con un hueco puntual (AGE-13): mismo día de semana entre sus
 * preferencias, el hueco cae dentro de su franja, y el profesional coincide si lo pidieron
 * puntual. Es la consulta que usa tanto la pantalla manual (sin `serviceId`: el consultorio
 * revisa y decide) como la oferta automática (`AGE-14`, `HU-057`, con `serviceId` para no
 * ofrecer un tratamiento que nadie pidió sin que nadie lo revise antes).
 */
export async function waitlistMatches(
  context: SchedulingContext,
  input: {
    branchId: string;
    professionalId?: string;
    serviceId?: string;
    startsAt: string;
    endsAt: string;
  },
) {
  const weekday = new Date(input.startsAt).getUTCDay();
  const horaDesde = input.startsAt.slice(11, 16);
  const horaHasta = input.endsAt.slice(11, 16);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT w.id, w.patient_id, p.full_name AS patient_name, w.professional_id, w.created_at
         FROM scheduling.waitlist_entry w
         JOIN crm.patient p ON p.tenant_id = w.tenant_id AND p.id = w.patient_id
        WHERE w.branch_id = $1
          AND w.status = 'open'
          AND $2 = ANY (w.preferred_weekdays)
          AND w.preferred_from::text <= $3 AND w.preferred_to::text >= $4
          AND (w.professional_id IS NULL OR w.professional_id = $5)
          AND ($6::uuid IS NULL OR w.service_id = $6)
        ORDER BY w.created_at ASC`,
      [
        input.branchId,
        weekday,
        horaDesde,
        horaHasta,
        input.professionalId ?? null,
        input.serviceId ?? null,
      ],
    );
    return rows;
  });
}

/** Datos del turno que necesita la oferta automática a la lista de espera (`HU-057`). */
export async function getAppointmentSlot(
  context: SchedulingContext,
  appointmentId: string,
): Promise<{
  id: string;
  branchId: string;
  professionalId: string;
  professionalName: string;
  serviceId: string;
  serviceName: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
} | null> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.branch_id, a.professional_id, pr.full_name AS professional_name,
              a.service_id, s.name AS service_name, a.patient_id, a.starts_at, a.ends_at
         FROM scheduling.appointment a
         JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
        WHERE a.id = $1`,
      [appointmentId],
    );
    const fila = rows[0];
    if (!fila) return null;
    return {
      id: fila.id,
      branchId: fila.branch_id,
      professionalId: fila.professional_id,
      professionalName: fila.professional_name,
      serviceId: fila.service_id,
      serviceName: fila.service_name,
      patientId: fila.patient_id,
      startsAt: new Date(fila.starts_at).toISOString(),
      endsAt: new Date(fila.ends_at).toISOString(),
    };
  });
}
