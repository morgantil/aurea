/**
 * Manejadores de eventos del trabajador, separados de `index.ts` para poder probar la lógica de
 * enganche (qué se llama según el estado) sin depender de que el despachador esté corriendo.
 */

import { isDomainError, type TenantId } from "@aurea/kernel";
import { recordAccess } from "@aurea/module-audit";
import { cancelAppointmentReminders, enqueueMessage, getMessagePort } from "@aurea/module-comms";
import { sendSatisfactionSurvey } from "@aurea/module-engagement";
import { chargePenalty } from "@aurea/module-finance";
import { consumeForAppointment } from "@aurea/module-inventory";
import { resolveSettingsAnonimo } from "@aurea/module-org";
import {
  getAppointmentSlot,
  resolveCancellationPolicy,
  waitlistMatches,
} from "@aurea/module-scheduling";
import { accrueForAppointment } from "@aurea/module-staff";

/**
 * Moneda del negocio (HU-149, `AGENTS.md`): este trabajador corre sin `request.headers` — no hay
 * `monedaDelTenant` que resolver — así que se consulta `app.setting` directo, igual mecanismo que
 * el resto, sin usuario autenticado (mismo criterio que el webhook de pagos).
 */
async function monedaDelNegocio(tenantId: TenantId): Promise<string> {
  const [resuelto] = await resolveSettingsAnonimo(tenantId, ["finance.currency"]);
  return typeof resuelto?.value === "string" ? resuelto.value : "ARS";
}

/**
 * Base de los enlaces de invitación y recuperación (IAM-08/09, HU-081). Sin pantalla propia
 * todavía (ver "Fuera de alcance" de `HU-081`): el enlace apunta a donde esa pantalla viva el
 * día que se construya.
 */
const APP_BASE_URL = process.env.APP_BASE_URL ?? "https://aurea.app";

/** Invitación nueva (IAM-08): le llega un enlace de un solo uso para definir su contraseña. */
export async function handleUserInvited(payload: unknown, eventId: string): Promise<void> {
  const { email, fullName, token } = payload as {
    email: string;
    fullName: string;
    token: string;
  };
  const enlace = `${APP_BASE_URL}/invite?token=${encodeURIComponent(token)}`;

  await getMessagePort().send({
    channel: "email",
    to: email,
    subject: "Te invitaron a AUREA",
    body: `Hola ${fullName}, te invitaron a usar AUREA. Entrá a ${enlace} para definir tu contraseña. El enlace vale una sola vez y vence en 7 días.`,
  });

  console.log(JSON.stringify({ nivel: "info", evento: "iam.user.invited", id: eventId, email }));
}

/** Recuperación de contraseña (IAM-09): enlace de un solo uso, con vencimiento corto. */
export async function handlePasswordResetRequested(
  payload: unknown,
  eventId: string,
): Promise<void> {
  const { email, fullName, token } = payload as {
    email: string;
    fullName: string;
    token: string;
  };
  const enlace = `${APP_BASE_URL}/reset-password?token=${encodeURIComponent(token)}`;

  await getMessagePort().send({
    channel: "email",
    to: email,
    subject: "Recuperar tu contraseña en AUREA",
    body: `Hola ${fullName}, pediste recuperar tu contraseña. Entrá a ${enlace} para definir una nueva. El enlace vale una sola vez y vence en 1 hora. Si no fuiste vos, ignorá este correo.`,
  });

  console.log(
    JSON.stringify({
      nivel: "info",
      evento: "iam.password_reset.requested",
      id: eventId,
      email,
    }),
  );
}

/**
 * Oferta automática del turno liberado al primero de la lista de espera que coincide (`AGE-14`,
 * `HU-057`). Si no hay nadie, o el negocio nunca creó la plantilla "oferta-hueco-liberado", no
 * pasa nada — no es un error: el resto del manejo del turno cancelado ya corrió antes de llegar
 * aquí y no hay que repetirlo.
 */
async function offerReleasedSlotToWaitlist(
  context: { tenantId: TenantId },
  appointmentId: string,
): Promise<{ offeredTo: string } | null> {
  const turno = await getAppointmentSlot(context, appointmentId);
  if (!turno) return null;
  if (new Date(turno.startsAt).getTime() <= Date.now()) return null;

  const coincidencias = await waitlistMatches(context, {
    branchId: turno.branchId,
    professionalId: turno.professionalId,
    serviceId: turno.serviceId,
    startsAt: turno.startsAt,
    endsAt: turno.endsAt,
  });
  const primero = coincidencias[0] as { patient_id: string } | undefined;
  if (!primero) return null;

  const fecha = new Date(turno.startsAt).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
  });

  try {
    await enqueueMessage(context, {
      patientId: primero.patient_id,
      channel: "whatsapp",
      templateCode: "oferta-hueco-liberado",
      vars: { fecha, tratamiento: turno.serviceName, profesional: turno.professionalName },
      kind: "transactional",
    });
    return { offeredTo: primero.patient_id };
  } catch (error) {
    if (isDomainError(error) && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/**
 * Penalidad por cancelar fuera del plazo mínimo (AGE-15, HU-091). Sin política activa para el
 * servicio, nunca penaliza. El aviso real es `startsAt - ahora`: si quedó por debajo del plazo
 * mínimo configurado, se carga la penalidad a la cuenta del cliente.
 */
async function applyCancellationPenalty(
  context: { tenantId: TenantId },
  appointmentId: string,
): Promise<{ charged: boolean; amountMinor?: string } | null> {
  const turno = await getAppointmentSlot(context, appointmentId);
  if (!turno) return null;

  const politica = await resolveCancellationPolicy(context, turno.serviceId);
  if (!politica) return { charged: false };

  const avisoHoras = (new Date(turno.startsAt).getTime() - Date.now()) / 3_600_000;
  if (avisoHoras >= politica.minimumNoticeHours) return { charged: false };

  await chargePenalty(context, {
    sourceType: "cancellation_penalty",
    sourceId: appointmentId,
    patientId: turno.patientId,
    amountMinor: politica.penaltyMinor,
    currency: await monedaDelNegocio(context.tenantId),
    memo: `Penalidad por cancelación fuera de plazo: ${turno.serviceName}`,
  });
  return { charged: true, amountMinor: politica.penaltyMinor.toString() };
}

/**
 * Un turno cambia de estado: según a qué estado llega, se dispara lo que corresponde.
 * - `attended`: se devenga la comisión del profesional (HU-013), se descuenta el stock del
 *   tratamiento (HU-012) y se genera la encuesta de satisfacción de esa atención, encolando el
 *   mensaje si existe la plantilla (RET-08, HU-074). Las tres son idempotentes por turno, así
 *   que no hay riesgo si el evento llegara más de una vez.
 * - `cancelled`: se cancelan los recordatorios que todavía estuvieran en cola para ese turno
 *   (HU-055), sin importar si lo canceló el personal o el paciente desde el portal — los dos
 *   caminos publican este mismo evento — y se ofrece el hueco liberado al primero de la lista de
 *   espera que coincide (`AGE-14`, `HU-057`).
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
    const encuesta = await sendSatisfactionSurvey(context, appointmentId);
    console.log(
      JSON.stringify({
        nivel: "info",
        evento: "scheduling.appointment.status_changed",
        id: eventId,
        appointmentId,
        to,
        comision,
        consumo,
        encuesta,
      }),
    );
    return;
  }

  if (to === "cancelled") {
    const recordatorios = await cancelAppointmentReminders(context, appointmentId);
    const oferta = await offerReleasedSlotToWaitlist(context, appointmentId);
    const penalidad = await applyCancellationPenalty(context, appointmentId);
    console.log(
      JSON.stringify({
        nivel: "info",
        evento: "scheduling.appointment.status_changed",
        id: eventId,
        appointmentId,
        to,
        recordatorios,
        oferta,
        penalidad,
      }),
    );
  }
}

/**
 * Un turno se reprograma: el viejo queda `rescheduled` y uno nuevo ocupa su lugar
 * (`scheduling.rescheduleAppointment`). Los recordatorios que todavía estuvieran en cola para el
 * turno viejo apuntarían a un horario que el paciente ya no tiene — se cancelan con el mismo
 * mecanismo que ya usa la cancelación (`HU-055`). No se agenda un recordatorio nuevo para el
 * turno reprogramado: sigue siendo una llamada manual, igual que para cualquier turno nuevo.
 */
export async function handleAppointmentRescheduled(
  payload: unknown,
  eventId: string,
  tenantId: string,
): Promise<void> {
  const { from: appointmentIdViejo } = payload as { from: string; to: string };
  const context = { tenantId: tenantId as TenantId };

  const recordatorios = await cancelAppointmentReminders(context, appointmentIdViejo);
  console.log(
    JSON.stringify({
      nivel: "info",
      evento: "scheduling.appointment.rescheduled",
      id: eventId,
      appointmentId: appointmentIdViejo,
      recordatorios,
    }),
  );
}

/**
 * Auditoría de eventos de IAM (IAM-14, AUD-01, HU-085): `iam` no puede depender de `audit`
 * (dependencia circular, `audit` ya depende de `iam` para `requirePermission`), así que estos
 * tres eventos que `iam` ya publicaba desde antes se consumen acá, igual que ya se hace con
 * `iam.user.invited`/`iam.password_reset.requested` por el mismo motivo con `comms`.
 */
export async function handleUserLoggedIn(
  payload: unknown,
  eventId: string,
  tenantId: string,
): Promise<void> {
  const { userId, mfa } = payload as { userId: string; mfa: boolean };
  await recordAccess(
    { tenantId: tenantId as TenantId },
    { action: "iam.user.logged_in", entityType: "iam.user", entityId: userId, detail: { mfa } },
  );
  console.log(JSON.stringify({ nivel: "info", evento: "iam.user.logged_in", id: eventId }));
}

export async function handleLoginFailed(
  payload: unknown,
  eventId: string,
  tenantId: string,
): Promise<void> {
  const { userId, attempts, lockedUntil } = payload as {
    userId: string;
    attempts: number;
    lockedUntil: string | null;
  };
  await recordAccess(
    { tenantId: tenantId as TenantId },
    {
      action: "iam.login.failed",
      entityType: "iam.user",
      entityId: userId,
      detail: { attempts, lockedUntil },
    },
  );
  console.log(JSON.stringify({ nivel: "info", evento: "iam.login.failed", id: eventId }));
}

export async function handleRoleAssigned(
  payload: unknown,
  eventId: string,
  tenantId: string,
): Promise<void> {
  const { userId, roleId, branchId } = payload as {
    userId: string;
    roleId: string;
    branchId: string | null;
  };
  await recordAccess(
    { tenantId: tenantId as TenantId },
    {
      action: "iam.role.assigned",
      entityType: "iam.user",
      entityId: userId,
      detail: { roleId, branchId },
    },
  );
  console.log(JSON.stringify({ nivel: "info", evento: "iam.role.assigned", id: eventId }));
}
