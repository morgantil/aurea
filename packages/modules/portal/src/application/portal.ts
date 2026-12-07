/**
 * Casos de uso del portal.
 *
 * El token resuelve negocio y paciente: el portal no usa cabecera de tenant, porque el paciente no
 * sabe qué negocio es. Esa resolución ocurre acá, en un solo lugar.
 */
import { createHash, randomBytes } from "node:crypto";
import { publishEvent, withPlatformTx, withTenantTx } from "@aurea/db";
import type { TenantId, UserId } from "@aurea/kernel";
import { createEvent, DomainError } from "@aurea/kernel";
import type { ConsentKind } from "@aurea/module-crm";
import {
  activeConsentDocument,
  activeConsentDocuments,
  assertPatientInCartera,
  setConsent,
  signConsentDocument,
} from "@aurea/module-crm";
import { getDocument, listDocuments, sharedPhotoGallery } from "@aurea/module-documents";
import { createDepositPayment, resolveDepositAmount } from "@aurea/module-payments";
import { assertAppointmentBookable, createAppointment } from "@aurea/module-scheduling";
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
  restrictToOwner?: string,
): Promise<{ token: string; expiresAt: string }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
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
         LEFT JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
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

/**
 * Reserva un turno desde el portal (AGE-17: "respetando reglas del negocio").
 *
 * Hasta esta historia, el portal insertaba el turno directo, pasando por alto todo lo que
 * `scheduling.createAppointment` ya validaba para el alta del lado del negocio: horario de
 * atención, bloqueos, feriados y qué servicios tiene habilitados el profesional. Un paciente
 * podía reservar fuera de horario, sobre un bloqueo o un servicio que ese profesional no hace —
 * ninguna de las reglas de `HU-027`/`HU-030`/`HU-032` lo frenaba. Ahora el portal delega la
 * creación en `createAppointment`, sin `allowOverbook` ni `allowServiceOverride`: un paciente
 * nunca tiene ese permiso, así que cualquier conflicto se rechaza siempre, sin excepción.
 *
 * No corre en una sola transacción con las validaciones previas (estado del paciente, cupo de
 * turnos activos): `createAppointment` abre la suya propia, y anidar transacciones sobre
 * conexiones distintas no es seguro. El cupo de turnos activos queda con una ventana de carrera
 * muy chica entre el chequeo y el alta — aceptado a propósito, documentado en `pendientes.md`: es
 * un riesgo menor comparado con no validar nada de lo anterior, que es lo que había antes.
 */
export async function book(
  session: PortalSession,
  input: { branchId: string; serviceId: string; professionalId: string; startsAt: string },
) {
  assertBookable({ startsAt: input.startsAt });

  const { duracion, precioMinor } = await withTenantTx(session, async (tx) => {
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

    // precio vigente para la sucursal
    const precio = await tx.query(
      `SELECT amount_minor FROM catalog.service_price
        WHERE service_id = $1 AND (branch_id = $2 OR branch_id = '00000000-0000-0000-0000-000000000000')
          AND (valid_to IS NULL OR valid_to >= current_date) AND valid_from <= current_date
        ORDER BY (branch_id = $2) DESC, valid_from DESC LIMIT 1`,
      [input.serviceId, input.branchId],
    );

    return {
      duracion: Number(servicio.rows[0].duration_minutes),
      precioMinor: BigInt(precio.rows[0]?.amount_minor ?? 0n),
    };
  });

  const creado = await createAppointment(
    { tenantId: session.tenantId },
    {
      branchId: input.branchId,
      patientId: session.patientId,
      serviceId: input.serviceId,
      professionalId: input.professionalId,
      startsAt: input.startsAt,
      durationMinutes: duracion,
      priceMinor: precioMinor,
    },
  );

  await withTenantTx(session, async (tx) => {
    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail)
       VALUES ($1,$2,'book',$3)`,
      [session.tenantId, session.patientId, creado.appointmentId],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "portal.appointment.booked",
        tenantId: session.tenantId,
        payload: {
          appointmentId: creado.appointmentId,
          patientId: session.patientId,
          startsAt: input.startsAt,
        },
      }),
    );
  });

  // seña (COB-03): si el servicio la requiere, se inicia ya mismo — el turno ocupa el horario
  // desde que se crea, y se libera solo si la seña vence sin pagarse (ver `expirePendingDeposits`).
  const montoSeña = await resolveDepositAmount({ tenantId: session.tenantId }, input.serviceId);
  if (montoSeña) {
    const seña = await createDepositPayment(
      { tenantId: session.tenantId },
      {
        patientId: session.patientId,
        appointmentId: creado.appointmentId,
        branchId: input.branchId,
        amountMinor: montoSeña,
      },
    );
    return {
      appointmentId: creado.appointmentId,
      startsAt: input.startsAt,
      endsAt: creado.endsAt,
      deposit: seña,
    };
  }

  return { appointmentId: creado.appointmentId, startsAt: input.startsAt, endsAt: creado.endsAt };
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

    // Mismo evento que publica `changeAppointmentStatus` cuando cancela el personal — sin esto,
    // el trabajador no se entera de las cancelaciones hechas desde el portal (HU-055).
    await publishEvent(
      tx,
      createEvent({
        type: "scheduling.appointment.status_changed",
        tenantId: session.tenantId,
        payload: {
          appointmentId,
          from: turno.status,
          to: "cancelled",
          reason: reason || "cancelado por el paciente",
        },
      }),
    );

    return { appointmentId, status: "cancelled" };
  });
}

/**
 * Reprograma un turno propio: mismo turno, horario nuevo. No se cancela uno y se crea otro, para
 * que la traza del historial cuente qué pasó.
 */
/**
 * Reprograma un turno propio, conservando su `id` (decisión de `HU-021`: no se trata como
 * cancelar y crear uno nuevo). Antes de esta historia no verificaba horario, bloqueos ni
 * feriados — se agrega aquí, vía `assertAppointmentBookable`, sin tocar esa decisión de diseño
 * (si usara `scheduling.rescheduleAppointment` en cambio, el turno cambiaría de `id`).
 */
export async function reschedule(
  session: PortalSession,
  appointmentId: string,
  newStartsAt: string,
) {
  assertBookable({ startsAt: newStartsAt });

  const turno = await withTenantTx(session, async (tx) => {
    const { rows } = await tx.query(
      `SELECT patient_id, branch_id, professional_id, resource_id, starts_at, ends_at, status
         FROM scheduling.appointment WHERE id = $1`,
      [appointmentId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });
    if (fila.patient_id !== session.patientId) {
      throw new DomainError("FORBIDDEN", "ese turno no es tuyo");
    }
    if (!["scheduled", "confirmed"].includes(fila.status as string)) {
      throw new DomainError("PRECONDITION_FAILED", "ese turno ya no se puede reprogramar", {
        status: fila.status,
      });
    }

    const decision = canCancelFromPortal(new Date(fila.starts_at).toISOString());
    if (!decision.allowed) {
      throw new DomainError("PRECONDITION_FAILED", decision.reason ?? "no se puede reprogramar", {
        appointmentId,
      });
    }

    return fila;
  });

  const duracionMs = new Date(turno.ends_at).getTime() - new Date(turno.starts_at).getTime();
  const nuevoFin = new Date(new Date(newStartsAt).getTime() + duracionMs).toISOString();

  await assertAppointmentBookable(
    { tenantId: session.tenantId },
    {
      branchId: turno.branch_id,
      professionalId: turno.professional_id,
      ...(turno.resource_id ? { resourceId: turno.resource_id } : {}),
      startsAt: newStartsAt,
      endsAt: nuevoFin,
    },
  );

  return withTenantTx(session, async (tx) => {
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
  restrictToOwner?: string,
) {
  return withTenantTx(context, async (tx) => {
    const previo = await tx.query("SELECT patient_id FROM portal.access_token WHERE id = $1", [
      tokenId,
    ]);
    if (!previo.rows[0]) throw new DomainError("NOT_FOUND", "el enlace no existe", { tokenId });
    await assertPatientInCartera(context, previo.rows[0].patient_id, restrictToOwner);

    const { rows } = await tx.query(
      "UPDATE portal.access_token SET revoked_at = now(), updated_at = now(), version = version + 1 WHERE id = $1 RETURNING id",
      [tokenId],
    );
    if (!rows[0]) throw new DomainError("NOT_FOUND", "el enlace no existe", { tokenId });
    return { tokenId, revoked: true };
  });
}

// ---------------------------------------------------------------- POR-05: consentimientos con firma

/** Versión vigente del consentimiento y si este paciente ya la firmó. */
export async function consentDocument(session: PortalSession, kind: string) {
  return activeConsentDocument({ tenantId: session.tenantId }, kind, session.patientId);
}

/** Todos los consentimientos vigentes, con si este paciente ya firmó cada uno. */
export async function consentDocuments(session: PortalSession) {
  return activeConsentDocuments({ tenantId: session.tenantId }, session.patientId);
}

/** Firma la versión vigente — queda vinculada a esa fila exacta, de solo inserción. */
export async function signConsent(session: PortalSession, kind: string, ip?: string) {
  const firma = await signConsentDocument(
    { tenantId: session.tenantId },
    { kind, patientId: session.patientId, ...(ip ? { ip } : {}) },
  );
  await withTenantTx(session, async (tx) => {
    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail)
       VALUES ($1,$2,'sign_consent',$3)`,
      [session.tenantId, session.patientId, kind],
    );
  });
  return firma;
}

// ---------------------------------------------------------------- POR-06: documentos y recetas

/** Documentos propios del paciente (POR-06): nunca los de otro. */
export async function myDocuments(session: PortalSession) {
  return listDocuments(
    { tenantId: session.tenantId },
    { ownerType: "patient", ownerId: session.patientId },
  );
}

/** Enlace firmado de un documento propio — se verifica el dueño antes de entregarlo. */
export async function myDocumentLink(session: PortalSession, documentId: string) {
  const documento = await getDocument({ tenantId: session.tenantId }, documentId, {
    expiresSeconds: 300,
  });
  if (documento.owner_type !== "patient" || documento.owner_id !== session.patientId) {
    throw new DomainError("FORBIDDEN", "ese documento no es tuyo");
  }
  return { url: documento.url, filename: documento.filename };
}

// ---------------------------------------------------------------- POR-07: fotos compartidas

/** Fotos de evolución que el negocio decidió compartir — nunca todas, solo las marcadas. */
export async function myPhotos(session: PortalSession) {
  return sharedPhotoGallery({ tenantId: session.tenantId }, session.patientId);
}

// ---------------------------------------------------------------- POR-08: preferencias de contacto

export async function myConsents(session: PortalSession) {
  return withTenantTx(session, async (tx) => {
    const { rows } = await tx.query(
      "SELECT kind, granted, source FROM crm.consent WHERE patient_id = $1",
      [session.patientId],
    );
    return rows;
  });
}

export async function updateMyConsent(session: PortalSession, kind: ConsentKind, granted: boolean) {
  const resultado = await setConsent(
    { tenantId: session.tenantId },
    session.patientId,
    kind,
    granted,
    "portal",
  );
  await withTenantTx(session, async (tx) => {
    await tx.query(
      `INSERT INTO portal.activity (tenant_id, patient_id, action, detail)
       VALUES ($1,$2,'update_consent',$3)`,
      [session.tenantId, session.patientId, `${kind}=${granted}`],
    );
  });
  return resultado;
}
