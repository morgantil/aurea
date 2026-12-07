/**
 * Casos de uso de segmentos.
 *
 * La pertenencia nunca se guarda: se calcula contra `crm`/`finance`/`scheduling`/`comms` en el
 * momento de pedirla. Un alta o una baja de cliente se refleja sola — no hay nada que
 * recalcular ni ningún proceso en cola (RET-01).
 */
import { type Tx, withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  assertCriteria,
  assertEditable,
  PREDEFINED_SEGMENTS,
  type SegmentCriterion,
} from "../domain/segment.ts";

export interface EngagementContext {
  tenantId: TenantId;
  userId?: UserId;
}

/**
 * Cada criterio conocido se traduce a una condición SQL fija, con el valor siempre como
 * parámetro — el campo y el operador ya fueron validados contra un catálogo cerrado
 * (`assertCriteria`), nunca llegan como texto libre a la consulta.
 */
function criterionSql(
  criterio: SegmentCriterion,
  next: () => number,
): { sql: string; params: unknown[] } {
  switch (criterio.field) {
    case "balance": {
      const n = next();
      return {
        sql: `COALESCE((
          SELECT sum(l.debit_minor) - sum(l.credit_minor)
            FROM finance.account a JOIN finance.journal_line l ON l.account_id = a.id
           WHERE a.kind = 'patient' AND a.patient_id = p.id
        ), 0) ${criterio.op} $${n}`,
        params: [criterio.value],
      };
    }
    case "tag": {
      const n = next();
      return {
        sql: `EXISTS (
          SELECT 1 FROM crm.patient_tag pt JOIN crm.tag t ON t.id = pt.tag_id
           WHERE pt.patient_id = p.id AND lower(t.name) = lower($${n})
        )`,
        params: [criterio.value],
      };
    }
    case "status": {
      const n = next();
      return { sql: `p.status = $${n}`, params: [criterio.value] };
    }
    case "birthday_this_month": {
      const esperado = criterio.value ? "=" : "<>";
      return {
        sql: `(p.birth_date IS NOT NULL AND extract(month from p.birth_date) ${esperado} extract(month from now()))`,
        params: [],
      };
    }
    case "last_attended_days_ago": {
      const n = next();
      return {
        sql: `COALESCE(
          extract(day from now() - (
            SELECT max(starts_at) FROM scheduling.appointment
             WHERE patient_id = p.id AND status = 'attended'
          )), 999999
        ) ${criterio.op} $${n}`,
        params: [criterio.value],
      };
    }
    case "first_attended_days_ago": {
      const n = next();
      return {
        sql: `COALESCE(
          extract(day from now() - (
            SELECT min(starts_at) FROM scheduling.appointment
             WHERE patient_id = p.id AND status = 'attended'
          )), 999999
        ) ${criterio.op} $${n}`,
        params: [criterio.value],
      };
    }
    case "has_upcoming_appointment": {
      const existe = `EXISTS (
        SELECT 1 FROM scheduling.appointment
         WHERE patient_id = p.id AND status IN ('scheduled', 'confirmed') AND starts_at > now()
      )`;
      return { sql: criterio.value ? existe : `NOT ${existe}`, params: [] };
    }
    case "no_outbound_message_days": {
      const n = next();
      return {
        sql: `COALESCE(
          extract(day from now() - (
            SELECT max(sent_at) FROM comms.message WHERE patient_id = p.id AND status = 'sent'
          )), 999999
        ) ${criterio.op} $${n}`,
        params: [criterio.value],
      };
    }
  }
}

/** Arma el `WHERE` completo (AND de todos los criterios) y la lista de parámetros, en orden. */
function buildWhere(criteria: SegmentCriterion[]): { where: string; params: unknown[] } {
  const params: unknown[] = [];
  let contador = 0;
  const next = () => {
    contador += 1;
    return contador;
  };
  const partes = criteria.map((criterio) => {
    const { sql, params: p } = criterionSql(criterio, next);
    params.push(...p);
    return `(${sql})`;
  });
  return { where: partes.join(" AND "), params };
}

export async function createSegment(
  context: EngagementContext,
  input: { name: string; description?: string; criteria: unknown },
): Promise<{ segmentId: string }> {
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el segmento necesita un nombre");
  }
  assertCriteria(input.criteria);

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO engagement.segment (tenant_id, id, name, description, criteria, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        context.tenantId,
        id,
        input.name.trim(),
        input.description ?? null,
        JSON.stringify(input.criteria),
        context.userId ?? null,
      ],
    );
    return { segmentId: id };
  });
}

async function segmentRow(tx: Tx, id: string): Promise<Record<string, unknown>> {
  const { rows } = await tx.query("SELECT * FROM engagement.segment WHERE id = $1", [id]);
  const fila = rows[0];
  if (!fila) throw new DomainError("NOT_FOUND", "el segmento no existe", { segmentId: id });
  return fila;
}

export async function updateSegment(
  context: EngagementContext,
  id: string,
  input: { name?: string; description?: string; criteria?: unknown },
): Promise<{ segmentId: string }> {
  return withTenantTx(context, async (tx) => {
    const fila = await segmentRow(tx, id);
    assertEditable(fila as { is_predefined: boolean });

    if (input.criteria !== undefined) assertCriteria(input.criteria);

    await tx.query(
      `UPDATE engagement.segment
          SET name = COALESCE($2, name),
              description = COALESCE($3, description),
              criteria = COALESCE($4, criteria),
              updated_at = now(), updated_by = $5, version = version + 1
        WHERE id = $1`,
      [
        id,
        input.name?.trim() ?? null,
        input.description ?? null,
        input.criteria !== undefined ? JSON.stringify(input.criteria) : null,
        context.userId ?? null,
      ],
    );
    return { segmentId: id };
  });
}

/** Copia un segmento (propio o predefinido) en uno nuevo, editable, sin tocar el original. */
export async function copySegment(
  context: EngagementContext,
  id: string,
  newName?: string,
): Promise<{ segmentId: string }> {
  return withTenantTx(context, async (tx) => {
    const original = await segmentRow(tx, id);
    const copiaId = uuidv7();
    await tx.query(
      `INSERT INTO engagement.segment
         (tenant_id, id, name, description, criteria, is_predefined, source_segment_id, created_by)
       VALUES ($1, $2, $3, $4, $5, false, $6, $7)`,
      [
        context.tenantId,
        copiaId,
        newName?.trim() || `${original.name} (copia)`,
        original.description,
        JSON.stringify(original.criteria),
        id,
        context.userId ?? null,
      ],
    );
    return { segmentId: copiaId };
  });
}

export async function deactivateSegment(context: EngagementContext, id: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await segmentRow(tx, id);
    await tx.query(
      "UPDATE engagement.segment SET active = false, updated_at = now(), updated_by = $2, version = version + 1 WHERE id = $1",
      [id, context.userId ?? null],
    );
  });
}

export interface SegmentSummary {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  criteria: SegmentCriterion[];
  isPredefined: boolean;
  sourceSegmentId: string | null;
  active: boolean;
  count: number;
  updatedAt: string;
}

/** Catálogo con el conteo en vivo de cada uno — nunca uno guardado de una corrida anterior. */
export async function listSegments(context: EngagementContext): Promise<SegmentSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, code, name, description, criteria, is_predefined, source_segment_id, active,
              updated_at
         FROM engagement.segment ORDER BY is_predefined DESC, created_at`,
    );

    const resultados: SegmentSummary[] = [];
    for (const fila of rows) {
      const criteria = fila.criteria as SegmentCriterion[];
      const { where, params } = buildWhere(criteria);
      const { rows: conteo } = await tx.query(
        `SELECT count(*)::int AS n FROM crm.patient p WHERE ${where}`,
        params,
      );
      resultados.push({
        id: fila.id,
        code: fila.code,
        name: fila.name,
        description: fila.description,
        criteria,
        isPredefined: fila.is_predefined,
        sourceSegmentId: fila.source_segment_id,
        active: fila.active,
        count: conteo[0].n,
        updatedAt: new Date(fila.updated_at).toISOString(),
      });
    }
    return resultados;
  });
}

export interface SegmentMember {
  patientId: string;
  fullName: string;
  document: string | null;
  phone: string | null;
  email: string | null;
}

/** Los clientes que de verdad caen en el segmento ahora mismo, paginados. */
export async function segmentMembers(
  context: EngagementContext,
  id: string,
  options: { limit?: number; offset?: number } = {},
  restrictToOwner?: string,
): Promise<{ members: SegmentMember[]; total: number }> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const offset = Math.max(options.offset ?? 0, 0);

  return withTenantTx(context, async (tx) => {
    const fila = await segmentRow(tx, id);
    const { where, params } = buildWhere(fila.criteria as SegmentCriterion[]);
    const dueñoParam = params.length + 1;
    const whereConDueño = `${where} AND ($${dueñoParam}::uuid IS NULL OR p.owner_user_id = $${dueñoParam})`;
    const paramsConDueño = [...params, restrictToOwner ?? null];

    const { rows: total } = await tx.query(
      `SELECT count(*)::int AS n FROM crm.patient p WHERE ${whereConDueño}`,
      paramsConDueño,
    );
    const { rows } = await tx.query(
      `SELECT p.id, p.full_name, p.document, p.phone, p.email
         FROM crm.patient p WHERE ${whereConDueño}
        ORDER BY p.full_name
        LIMIT $${paramsConDueño.length + 1} OFFSET $${paramsConDueño.length + 2}`,
      [...paramsConDueño, limit, offset],
    );

    return {
      total: total[0].n,
      members: rows.map((r: Record<string, unknown>) => ({
        patientId: r.id as string,
        fullName: r.full_name as string,
        document: r.document as string | null,
        phone: r.phone as string | null,
        email: r.email as string | null,
      })),
    };
  });
}

/**
 * Todos los clientes que caen en el segmento ahora mismo, sin paginar — a diferencia de
 * `segmentMembers` (pensada para una pantalla), esta es para quien necesita la lista completa
 * una sola vez, como una campaña al lanzarse (`RET-05`).
 */
export async function segmentPatientIds(
  context: EngagementContext,
  id: string,
): Promise<{ patientId: string; fullName: string }[]> {
  return withTenantTx(context, async (tx) => {
    const fila = await segmentRow(tx, id);
    const { where, params } = buildWhere(fila.criteria as SegmentCriterion[]);
    const { rows } = await tx.query(
      `SELECT p.id, p.full_name FROM crm.patient p WHERE ${where} ORDER BY p.full_name`,
      params,
    );
    return rows.map((r: Record<string, unknown>) => ({
      patientId: r.id as string,
      fullName: r.full_name as string,
    }));
  });
}

/**
 * Siembra los seis segmentos predefinidos (RET-02) si todavía no existen. Idempotente por
 * `code`: una segunda corrida no duplica nada.
 */
export async function seedPredefinedSegments(context: EngagementContext): Promise<void> {
  await withTenantTx(context, async (tx) => {
    for (const predefinido of PREDEFINED_SEGMENTS) {
      await tx.query(
        `INSERT INTO engagement.segment (tenant_id, id, code, name, description, criteria, is_predefined, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, true, $7)
         ON CONFLICT (tenant_id, code) WHERE code IS NOT NULL DO NOTHING`,
        [
          context.tenantId,
          uuidv7(),
          predefinido.code,
          predefinido.name,
          predefinido.description,
          JSON.stringify(predefinido.criteria),
          context.userId ?? null,
        ],
      );
    }
  });
}
