/**
 * Casos de uso del portal.
 *
 * El token resuelve negocio y paciente: el portal no usa cabecera de tenant, porque el paciente no
 * sabe qué negocio es. Esa resolución ocurre acá, en un solo lugar.
 */
import { createHash, randomBytes } from "node:crypto";
import { publishEvent, withPlatformTx, withTenantTx } from "@aurea/db";
import type { TenantId, UserId } from "@aurea/kernel";
import { createEvent, DomainError, uuidv7 } from "@aurea/kernel";
import {
  assertActiveLimit,
  assertBookable,
  assertTokenUsable,
  canCancelFromPortal,
  canPatientBook,
  expiryFor,
  projectForPatient,
  type TokenRecord,
} from "../domain/portal.ts";

export interface PortalSession {
  tenantId: TenantId;
  patientId: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Emite un token para un paciente. Devuelve el valor en claro **una sola vez**. */
export async function issueToken(
  context: { tenantId: TenantId; userId?: UserId },
  input: { patientId: string; purpose?: "session" | "booking" | "payment" },
): Promise<{ token: string; expiresAt: string }> {
  const purpose = input.purpose ?? "session";
  const token = randomBytes(32).toString("base64url");
  const expira = expiryFor(purpose);

  return withTenantTx(context, async (tx) => {
    const paciente = await tx.query("SELECT status FROM crm.patient WHERE id = $1", [
      input.patientId,
    ]);
    if (!paciente.rows[0]) {
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId: input.patientId });
    }

    await tx.query(
      `INSERT INTO portal.access_token (tenant_id, patient_id, token_hash, purpose, expires_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        context.tenantId,
        input.patientId,
        hashToken(token),
        purpose,
        expira,
        context.userId ?? null,
      ],
    );

    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail, created_by)
       VALUES ($1,$2,'login',$3,$4)`,
      [context.tenantId, input.patientId, `enlace ${purpose} emitido`, context.userId ?? null],
    );

    return { token, expiresAt: expira };
  });
}

/**
 * Resuelve una sesión a partir del token.
 * Se busca en todas las filas (el token no trae negocio): por eso el hash es único y se indexa.
 */
export async function authenticate(token: string): Promise<PortalSession> {
  const hash = hashToken(token);

  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT tenant_id, patient_id, expires_at, revoked_at, purpose, id
         FROM portal.access_token WHERE token_hash = $1`,
      [hash],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("UNAUTHENTICATED", "enlace inválido");

    assertTokenUsable({
      expiresAt: new Date(fila.expires_at).toISOString(),
      revokedAt: fila.revoked_at,
      purpose: fila.purpose,
    } as TokenRecord);

    await tx.query(
      "UPDATE portal.access_token SET last_used_at = now(), used_count = used_count + 1 WHERE id = $1",
      [fila.id],
    );

    return { tenantId: fila.tenant_id as TenantId, patientId: fila.patient_id as string };
  });
}

/** Perfil y saldo: lo mínimo que el paciente necesita ver al entrar. */
export async function profile(session: PortalSession) {
  return withTenantTx(session, async (tx) => {
    const paciente = await tx.query(
      `SELECT id, full_name, email, phone, birth_date::text AS birth_date, status
         FROM crm.patient WHERE id = $1`,
      [session.patientId],
    );
    if (!paciente.rows[0]) throw new DomainError("NOT_FOUND", "el cliente no existe");

    const saldo = await tx.query(
      `SELECT COALESCE(sum(l.debit_minor) - sum(l.credit_minor), 0) AS balance
         FROM finance.account a
         JOIN finance.journal_line l ON l.account_id = a.id
        WHERE a.kind = 'patient' AND a.patient_id = $1`,
      [session.patientId],
    );

    return {
      patient: projectForPatient(paciente.rows[0] as Record<string, unknown>),
      balanceMinor: String(saldo.rows[0].balance),
    };
  });
}

/** Turnos del paciente: próximos y pasados. */
export async function appointments(session: PortalSession) {
  return withTenantTx(session, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status, s.name AS service,
              pr.full_name AS professional, b.name AS branch
         FROM scheduling.appointment a
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         JOIN app.branch b ON b.tenant_id = a.tenant_id AND b.id = a.branch_id
        WHERE a.patient_id = $1
        ORDER BY a.starts_at DESC LIMIT 50`,
      [session.patientId],
    );

    const ahora = Date.now();
    return {
      upcoming: rows.filter(
        (row: { starts_at: string }) => new Date(row.starts_at).getTime() >= ahora,
      ),
      past: rows.filter((row: { starts_at: string }) => new Date(row.starts_at).getTime() < ahora),
    };
  });
}

/** Servicios disponibles para reservar en una sucursal. */
export async function bookableServices(session: PortalSession, branchId: string) {
  return withTenantTx(session, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.id, s.name, s.duration_minutes, p.amount_minor, p.currency
         FROM catalog.service s
         JOIN catalog.service_price p ON p.service_id = s.id
        WHERE s.active AND (p.valid_to IS NULL OR p.valid_to >= current_date)
          AND p.valid_from <= current_date
          AND (p.branch_id = $1 OR p.branch_id = '00000000-0000-0000-0000-000000000000')
        ORDER BY s.name`,
      [branchId],
    );
    return rows.map((row: { amount_minor: string }) => ({
      ...row,
      amountMinor: String(row.amount_minor),
    }));
  });
}

/** Reserva un turno desde el portal. */
export async function book(
  session: PortalSession,
  input: { branchId: string; serviceId: string; professionalId: string; startsAt: string },
) {
  assertBookable({ startsAt: input.startsAt });

  return withTenantTx(session, async (tx) => {
    const paciente = await tx.query("SELECT status FROM crm.patient WHERE id = $1", [
      session.patientId,
    ]);
    const estado = canPatientBook(paciente.rows[0]?.status ?? "active");
    if (!estado.allowed) {
      throw new DomainError("PRECONDITION_FAILED", estado.reason ?? "no puede reservar");
    }

    const activos = await tx.query(
      `SELECT count(*)::int AS n FROM scheduling.appointment
        WHERE patient_id = $1 AND starts_at > now() AND status IN ('scheduled','confirmed')`,
      [session.patientId],
    );
    assertActiveLimit(activos.rows[0].n as number);

    const servicio = await tx.query(
      `SELECT duration_minutes FROM catalog.service WHERE id = $1 AND active`,
      [input.serviceId],
    );
    if (!servicio.rows[0]) throw new DomainError("NOT_FOUND", "el servicio no existe");

    const duracion = Number(servicio.rows[0].duration_minutes);
    const fin = new Date(new Date(input.startsAt).getTime() + duracion * 60_000).toISOString();

    // precio vigente para la sucursal
    const precio = await tx.query(
      `SELECT amount_minor FROM catalog.service_price
        WHERE service_id = $1 AND (branch_id = $2 OR branch_id = '00000000-0000-0000-0000-000000000000')
          AND (valid_to IS NULL OR valid_to >= current_date) AND valid_from <= current_date
        ORDER BY (branch_id = $2) DESC, valid_from DESC LIMIT 1`,
      [input.serviceId, input.branchId],
    );

    const appointmentId = uuidv7();
    try {
      await tx.query(
        `INSERT INTO scheduling.appointment
           (tenant_id, id, branch_id, patient_id, service_id, professional_id, starts_at, ends_at, price_minor, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          session.tenantId,
          appointmentId,
          input.branchId,
          session.patientId,
          input.serviceId,
          input.professionalId,
          input.startsAt,
          fin,
          precio.rows[0]?.amount_minor ?? 0n,
          null,
        ],
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: string }).code === "23P01"
      ) {
        throw new DomainError("CONFLICT", "ese horario ya está tomado", {
          startsAt: input.startsAt,
        });
      }
      throw error;
    }

    await tx.query(
      `INSERT INTO scheduling.appointment_status_history
         (tenant_id, appointment_id, from_status, to_status, reason)
       VALUES ($1,$2,NULL,'scheduled','reservado desde el portal')`,
      [session.tenantId, appointmentId],
    );

    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail)
       VALUES ($1,$2,'book',$3)`,
      [session.tenantId, session.patientId, appointmentId],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "portal.appointment.booked",
        tenantId: session.tenantId,
        payload: { appointmentId, patientId: session.patientId, startsAt: input.startsAt },
      }),
    );

    return { appointmentId, startsAt: input.startsAt, endsAt: fin };
  });
}

/** Cancela un turno propio, con la anticipación mínima. */
export async function cancel(session: PortalSession, appointmentId: string, reason: string) {
  return withTenantTx(session, async (tx) => {
    const { rows } = await tx.query(
      "SELECT patient_id, starts_at, status FROM scheduling.appointment WHERE id = $1",
      [appointmentId],
    );
    const turno = rows[0];
    if (!turno) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });
    if (turno.patient_id !== session.patientId) {
      throw new DomainError("FORBIDDEN", "ese turno no es tuyo");
    }

    const decision = canCancelFromPortal(new Date(turno.starts_at).toISOString());
    if (!decision.allowed) {
      throw new DomainError("PRECONDITION_FAILED", decision.reason ?? "no se puede cancelar", {
        appointmentId,
      });
    }

    await tx.query(
      `UPDATE scheduling.appointment
          SET status = 'cancelled', updated_at = now(), version = version + 1
        WHERE id = $1`,
      [appointmentId],
    );
    await tx.query(
      `INSERT INTO scheduling.appointment_status_history
         (tenant_id, appointment_id, from_status, to_status, reason)
       VALUES ($1,$2,$3,'cancelled',$4)`,
      [session.tenantId, appointmentId, turno.status, reason || "cancelado por el paciente"],
    );
    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail)
       VALUES ($1,$2,'cancel',$3)`,
      [session.tenantId, session.patientId, appointmentId],
    );

    return { appointmentId, status: "cancelled" };
  });
}

/**
 * Reprograma un turno propio: mismo turno, horario nuevo. No se cancela uno y se crea otro, para
 * que la traza del historial cuente qué pasó.
 */
export async function reschedule(
  session: PortalSession,
  appointmentId: string,
  newStartsAt: string,
) {
  assertBookable({ startsAt: newStartsAt });

  return withTenantTx(session, async (tx) => {
    const { rows } = await tx.query(
      "SELECT patient_id, starts_at, ends_at, status FROM scheduling.appointment WHERE id = $1",
      [appointmentId],
    );
    const turno = rows[0];
    if (!turno) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });
    if (turno.patient_id !== session.patientId) {
      throw new DomainError("FORBIDDEN", "ese turno no es tuyo");
    }
    if (!["scheduled", "confirmed"].includes(turno.status as string)) {
      throw new DomainError("PRECONDITION_FAILED", "ese turno ya no se puede reprogramar", {
        status: turno.status,
      });
    }

    const decision = canCancelFromPortal(new Date(turno.starts_at).toISOString());
    if (!decision.allowed) {
      throw new DomainError("PRECONDITION_FAILED", decision.reason ?? "no se puede reprogramar", {
        appointmentId,
      });
    }

    const duracionMs = new Date(turno.ends_at).getTime() - new Date(turno.starts_at).getTime();
    const nuevoFin = new Date(new Date(newStartsAt).getTime() + duracionMs).toISOString();

    try {
      await tx.query(
        `UPDATE scheduling.appointment
            SET starts_at = $2, ends_at = $3, updated_at = now(), version = version + 1
          WHERE id = $1`,
        [appointmentId, newStartsAt, nuevoFin],
      );
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: string }).code === "23P01"
      ) {
        throw new DomainError("CONFLICT", "ese horario ya está tomado", {
          startsAt: newStartsAt,
        });
      }
      throw error;
    }

    await tx.query(
      `INSERT INTO scheduling.appointment_status_history
         (tenant_id, appointment_id, from_status, to_status, reason)
       VALUES ($1,$2,$3,$3,$4)`,
      [
        session.tenantId,
        appointmentId,
        turno.status,
        `reprogramado desde el portal: antes ${turno.starts_at}`,
      ],
    );
    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail)
       VALUES ($1,$2,'reschedule',$3)`,
      [session.tenantId, session.patientId, appointmentId],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "portal.appointment.rescheduled",
        tenantId: session.tenantId,
        payload: { appointmentId, patientId: session.patientId, startsAt: newStartsAt },
      }),
    );

    return { appointmentId, startsAt: newStartsAt, endsAt: nuevoFin };
  });
}

/** Anula un token (por ejemplo, si el enlace se filtró). */
export async function revokeToken(
  context: { tenantId: TenantId; userId?: UserId },
  tokenId: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "UPDATE portal.access_token SET revoked_at = now(), updated_at = now(), version = version + 1 WHERE id = $1 RETURNING id",
      [tokenId],
    );
    if (!rows[0]) throw new DomainError("NOT_FOUND", "el enlace no existe", { tokenId });
    return { tokenId, revoked: true };
  });
}
