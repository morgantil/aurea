/**
 * Tablero de retención (RET-09).
 *
 * Ninguna cifra inventa una segunda definición de "cliente activo": la recurrencia es,
 * literalmente, el resultado de `reports.retention` para el mismo período, y todo lo demás usa
 * el mismo `status = 'attended'` que ya usan los reportes de `reports`. Los clientes en riesgo
 * son los de la alerta de inactividad de `RET-04` — no una lista nueva.
 */
import { withTenantTx } from "@aurea/db";
import { assertPeriod, type Period, retention } from "@aurea/module-reports";
import { listAlerts } from "./follow-up.ts";
import type { EngagementContext } from "./segment.ts";

export interface VisitFrequency {
  patientsWithVisits: number;
  totalVisits: number;
  averageVisitsPerPatient: number;
}

export interface Cohort {
  cohortMonth: string;
  cohortSize: number;
  returned: number;
}

export interface AtRiskPatient {
  patientId: string;
  patientName: string;
  since: string;
}

export interface RetentionDashboard {
  period: Period;
  recurrence: Awaited<ReturnType<typeof retention>>;
  visitFrequency: VisitFrequency;
  cohorts: Cohort[];
  atRisk: { count: number; patients: AtRiskPatient[] };
}

async function visitFrequency(context: EngagementContext, period: Period): Promise<VisitFrequency> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT count(*)::int AS total_visits, count(DISTINCT patient_id)::int AS patients
         FROM scheduling.appointment
        WHERE status = 'attended'
          AND starts_at >= $1::date AND starts_at < ($2::date + interval '1 day')`,
      [period.from, period.to],
    );
    const totalVisits = rows[0].total_visits as number;
    const patients = rows[0].patients as number;
    return {
      patientsWithVisits: patients,
      totalVisits,
      averageVisitsPerPatient: patients === 0 ? 0 : Math.round((totalVisits / patients) * 10) / 10,
    };
  });
}

async function cohorts(context: EngagementContext, period: Period): Promise<Cohort[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH primeras AS (
         SELECT patient_id, min(starts_at) AS first_visit
           FROM scheduling.appointment WHERE status = 'attended'
          GROUP BY patient_id
       ),
       cohortes AS (
         SELECT patient_id, first_visit, to_char(first_visit, 'YYYY-MM') AS cohort_month
           FROM primeras
          WHERE first_visit >= $1::date AND first_visit < ($2::date + interval '1 day')
       ),
       retorno AS (
         SELECT c.patient_id, c.cohort_month,
                EXISTS (
                  SELECT 1 FROM scheduling.appointment a
                   WHERE a.patient_id = c.patient_id AND a.status = 'attended'
                     AND a.starts_at > c.first_visit
                ) AS volvio
           FROM cohortes c
       )
       SELECT cohort_month, count(*)::int AS cohort_size,
              count(*) FILTER (WHERE volvio)::int AS returned
         FROM retorno GROUP BY cohort_month ORDER BY cohort_month`,
      [period.from, period.to],
    );
    return rows.map((r: Record<string, unknown>) => ({
      cohortMonth: r.cohort_month as string,
      cohortSize: r.cohort_size as number,
      returned: r.returned as number,
    }));
  });
}

async function atRiskPatients(
  context: EngagementContext,
  restrictToOwner?: string,
): Promise<AtRiskPatient[]> {
  const alertas = await listAlerts(context, restrictToOwner);
  return alertas
    .filter((alerta) => alerta.kind === "inactividad")
    .map((alerta) => ({
      patientId: alerta.patientId,
      patientName: alerta.patientName,
      since: alerta.since,
    }));
}

export async function retentionDashboard(
  context: EngagementContext,
  period: Period,
  restrictToOwner?: string,
): Promise<RetentionDashboard> {
  assertPeriod(period);

  const [recurrence, frecuencia, cohortesDelPeriodo, enRiesgo] = await Promise.all([
    retention(context, period),
    visitFrequency(context, period),
    cohorts(context, period),
    atRiskPatients(context, restrictToOwner),
  ]);

  return {
    period,
    recurrence,
    visitFrequency: frecuencia,
    cohorts: cohortesDelPeriodo,
    atRisk: { count: enRiesgo.length, patients: enRiesgo },
  };
}
