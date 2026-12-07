/**
 * Casos de uso de encuestas de satisfacción (RET-08).
 *
 * El envío es automático (lo dispara el trabajador al atender un turno, ver
 * `apps/worker/src/handlers.ts`) — esta capa no expone ningún "crear encuesta" manual.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, isDomainError, uuidv7 } from "@aurea/kernel";
import { enqueueMessage } from "@aurea/module-comms";
import { assertPatientInCartera } from "@aurea/module-crm";
import { assertNotResponded, assertScore } from "../domain/survey.ts";
import type { EngagementContext } from "./segment.ts";

/**
 * Genera la fila de la encuesta para un turno atendido (idempotente: un segundo intento sobre el
 * mismo turno no duplica nada) y, si existe la plantilla `encuesta-satisfaccion`, encola el
 * mensaje — igual criterio que la oferta de hueco liberado (`HU-057`) cuando no hay plantilla.
 */
export async function sendSatisfactionSurvey(
  context: EngagementContext,
  appointmentId: string,
): Promise<{ surveyId: string | null; messageSent: boolean }> {
  const patientId = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT patient_id FROM scheduling.appointment WHERE id = $1", [
      appointmentId,
    ]);
    return (rows[0]?.patient_id as string | undefined) ?? null;
  });
  if (!patientId) return { surveyId: null, messageSent: false };

  const surveyId = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `INSERT INTO engagement.survey_response (tenant_id, id, patient_id, appointment_id)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, appointment_id) DO NOTHING
       RETURNING id`,
      [context.tenantId, uuidv7(), patientId, appointmentId],
    );
    return (rows[0]?.id as string | undefined) ?? null;
  });
  if (!surveyId) return { surveyId: null, messageSent: false };

  try {
    await enqueueMessage(context, {
      patientId,
      channel: "whatsapp",
      templateCode: "encuesta-satisfaccion",
      kind: "transactional",
    });
    return { surveyId, messageSent: true };
  } catch (error) {
    if (isDomainError(error) && error.code === "NOT_FOUND") {
      return { surveyId, messageSent: false };
    }
    throw error;
  }
}

export async function surveyByAppointment(
  context: EngagementContext,
  appointmentId: string,
  restrictToOwner?: string,
): Promise<{
  id: string;
  patientId: string;
  score: number | null;
  comment: string | null;
  sentAt: string;
  respondedAt: string | null;
}> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, patient_id, score, comment, sent_at, responded_at
         FROM engagement.survey_response WHERE appointment_id = $1`,
      [appointmentId],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("NOT_FOUND", "ese turno no generó ninguna encuesta", {
        appointmentId,
      });
    }
    await assertPatientInCartera(context, fila.patient_id, restrictToOwner);
    return {
      id: fila.id,
      patientId: fila.patient_id,
      score: fila.score,
      comment: fila.comment,
      sentAt: new Date(fila.sent_at).toISOString(),
      respondedAt: fila.responded_at ? new Date(fila.responded_at).toISOString() : null,
    };
  });
}

export async function respondSurvey(
  context: EngagementContext,
  surveyId: string,
  input: { score: number; comment?: string },
  restrictToOwner?: string,
): Promise<{ surveyId: string }> {
  assertScore(input.score);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT responded_at, patient_id FROM engagement.survey_response WHERE id = $1 FOR UPDATE",
      [surveyId],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("NOT_FOUND", "la encuesta no existe", { surveyId });
    }
    await assertPatientInCartera(context, fila.patient_id, restrictToOwner);
    assertNotResponded(fila.responded_at ? new Date(fila.responded_at).toISOString() : null);

    await tx.query(
      `UPDATE engagement.survey_response
          SET score = $2, comment = $3, responded_at = now(), version = version + 1
        WHERE id = $1`,
      [surveyId, input.score, input.comment ?? null],
    );
    return { surveyId };
  });
}

export interface SurveyResults {
  sent: number;
  responded: number;
  responseRate: number;
  averageScore: number | null;
}

/** Siempre una consulta contra las respuestas reales, nunca un número guardado aparte. */
export async function surveyResults(context: EngagementContext): Promise<SurveyResults> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT count(*)::int AS sent,
              count(responded_at)::int AS responded,
              avg(score)::float AS average
         FROM engagement.survey_response`,
    );
    const fila = rows[0];
    const sent = fila.sent as number;
    const responded = fila.responded as number;
    return {
      sent,
      responded,
      responseRate: sent === 0 ? 0 : responded / sent,
      averageScore: fila.average === null ? null : Number(fila.average),
    };
  });
}
