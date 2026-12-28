/**
 * Casos de uso de auditoría, soporte y cuotas.
 *
 * Toda lectura sensible debe dejar rastro. La bitácora no se edita: se agrega.
 */

import { type Tx, withTenantTx } from "@aurea/db";
import {
  DomainError,
  decodeCursor,
  encodeCursor,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { toCsv } from "../domain/export.ts";
import {
  type ChainedRow,
  computeLogHash,
  type IntegrityBreak,
  verifyChain,
} from "../domain/integrity.ts";

export interface AuditContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface AuditEntry {
  action: string;
  entityType?: string;
  entityId?: string;
  outcome?: "success" | "denied" | "failed";
  detail?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  impersonatedBy?: string;
}

/**
 * Escribe una línea de bitácora dentro de la transacción del hecho que la origina.
 *
 * Encadena la huella de esta fila con la de la última fila de este negocio (AUD-06): el
 * `SELECT ... FOR UPDATE` bloquea esa última fila hasta que termine la transacción completa del
 * hecho que originó este registro, no solo el INSERT — toda escritura de bitácora del mismo
 * negocio se serializa por diseño, porque sin eso dos inserciones concurrentes podrían
 * encadenarse sobre la misma huella previa y bifurcar la cadena. El costo es aceptable: escribir
 * la bitácora es una inserción liviana, y la propiedad que se gana (una cadena, no un árbol) es
 * la que pide `AUD-06`.
 */
export async function record(tx: Tx, context: AuditContext, entry: AuditEntry): Promise<void> {
  const { rows: anterior } = await tx.query(
    "SELECT hash FROM audit.log ORDER BY id DESC LIMIT 1 FOR UPDATE",
  );
  const prevHash: string | null = anterior[0]?.hash ?? null;

  const id = uuidv7();
  const createdAt = new Date().toISOString();
  const chainable: ChainedRow = {
    tenantId: context.tenantId,
    id,
    actorUserId: context.userId ?? null,
    impersonatedBy: entry.impersonatedBy ?? null,
    action: entry.action,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId ?? null,
    outcome: entry.outcome ?? "success",
    detail: entry.detail ?? null,
    createdAt,
    hash: null,
    prevHash,
  };
  const hash = computeLogHash(prevHash, chainable);

  await tx.query(
    `INSERT INTO audit.log
       (tenant_id, id, actor_user_id, impersonated_by, action, entity_type, entity_id, outcome,
        detail, ip, user_agent, created_at, prev_hash, hash, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $3)`,
    [
      context.tenantId,
      id,
      context.userId ?? null,
      entry.impersonatedBy ?? null,
      entry.action,
      entry.entityType ?? null,
      entry.entityId ?? null,
      entry.outcome ?? "success",
      entry.detail ? JSON.stringify(entry.detail) : null,
      entry.ip ?? null,
      entry.userAgent ?? null,
      createdAt,
      prevHash,
      hash,
    ],
  );
}

/**
 * Verifica la integridad de la cadena de este negocio (AUD-06): recorre la bitácora en orden y
 * reporta cada fila alterada después de escrita o cada hueco (fila faltante) que encuentra.
 */
export async function verifyLogIntegrity(context: AuditContext): Promise<{
  rows: number;
  breaks: IntegrityBreak[];
}> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, actor_user_id, impersonated_by, action, entity_type, entity_id, outcome,
              detail, created_at, prev_hash, hash
         FROM audit.log
        ORDER BY id ASC`,
    );
    const encadenables: ChainedRow[] = rows.map(
      (row: {
        id: string;
        actor_user_id: string | null;
        impersonated_by: string | null;
        action: string;
        entity_type: string | null;
        entity_id: string | null;
        outcome: string;
        detail: unknown;
        created_at: string;
        prev_hash: string | null;
        hash: string | null;
      }) => ({
        tenantId: context.tenantId,
        id: row.id,
        actorUserId: row.actor_user_id,
        impersonatedBy: row.impersonated_by,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        outcome: row.outcome,
        detail: row.detail,
        createdAt: new Date(row.created_at).toISOString(),
        prevHash: row.prev_hash,
        hash: row.hash,
      }),
    );
    return { rows: encadenables.length, breaks: verifyChain(encadenables) };
  });
}

/**
 * Purga filas de la bitácora anteriores a `cutoff` (AUD-07).
 *
 * Antes de borrar nada, deja una fila nueva en la propia cadena (AUD-06) con la constancia de qué
 * se va a purgar: por eso el hueco que deja la purga no es silencioso, queda la prueba encadenada
 * de que existió y por qué. Solo entonces marca la sesión con `app.audit_purge` para habilitar,
 * nada más que para el DELETE que sigue en esta misma transacción, lo que el trigger de audit.log
 * bloquea en cualquier otro caso. La purga alcanza siempre un prefijo contiguo desde el principio
 * de la cadena (lo más viejo), nunca filas sueltas del medio: así la fila sobreviviente más
 * vieja queda como el nuevo comienzo de la cadena y `verifyChain` no la confunde con una
 * alteración.
 */
export async function purgeAuditLogBefore(
  context: AuditContext,
  cutoff: string,
): Promise<{ purged: number; cutoff: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows: aPurgar } = await tx.query(
      "SELECT count(*)::int AS n FROM audit.log WHERE created_at < $1::timestamptz",
      [cutoff],
    );
    const count = aPurgar[0].n;
    if (count === 0) return { purged: 0, cutoff };

    await record(tx, context, {
      action: "audit.retention.purge",
      detail: { cutoff, count },
    });

    await tx.query("SET LOCAL app.audit_purge = 'on'");
    await tx.query("DELETE FROM audit.log WHERE created_at < $1::timestamptz", [cutoff]);

    return { purged: count, cutoff };
  });
}

/** Registra un acceso fuera de una transacción mayor. */
export async function recordAccess(context: AuditContext, entry: AuditEntry): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await record(tx, context, entry);
  });
}

export interface AuditRow {
  id: string;
  actor_user_id: string | null;
  impersonated_by: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  outcome: string;
  detail: unknown;
  created_at: string;
}

export interface LogFilters {
  entityType?: string;
  entityId?: string;
  actorUserId?: string;
  action?: string;
  from?: string;
  to?: string;
}

/** Arma el `WHERE` de `searchLog`/`exportLog` — un solo lugar para que las dos compartan filtro. */
function buildLogWhere(filters: LogFilters): { clause: string; values: unknown[] } {
  const condiciones: string[] = [];
  const valores: unknown[] = [];
  if (filters.entityType) {
    valores.push(filters.entityType);
    condiciones.push(`entity_type = $${valores.length}`);
  }
  if (filters.entityId) {
    valores.push(filters.entityId);
    condiciones.push(`entity_id = $${valores.length}`);
  }
  if (filters.actorUserId) {
    valores.push(filters.actorUserId);
    condiciones.push(`actor_user_id = $${valores.length}`);
  }
  if (filters.action) {
    valores.push(filters.action);
    condiciones.push(`action = $${valores.length}`);
  }
  if (filters.from) {
    valores.push(filters.from);
    condiciones.push(`created_at >= $${valores.length}::timestamptz`);
  }
  if (filters.to) {
    valores.push(filters.to);
    condiciones.push(`created_at <= $${valores.length}::timestamptz`);
  }
  return {
    clause: condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "",
    values: valores,
  };
}

interface LogCursor {
  [key: string]: string;
  t: string; // created_at de la última fila de la página anterior
  i: string; // id, desempate de `created_at` repetido
}

/**
 * Búsqueda combinada de la bitácora (AUD-02): por entidad, actor, acción y fecha, con paginación
 * por cursor (RT-10, HU-148) — no por `offset`: un `count(*)` exacto sobre una tabla que crece una
 * fila por cada acción auditable del sistema es exactamente el costo que `RT-10` pide evitar, por
 * eso no hay `total`. No filtra por sucursal: `audit.log` no guarda esa columna hoy — es un hueco
 * de `AUD-02` que esta historia no reabre, ver `pendientes.md`.
 */
export async function searchLog(
  context: AuditContext,
  filters: LogFilters = {},
  page: { limit?: number; cursor?: string } = {},
): Promise<{ rows: AuditRow[]; nextCursor: string | null }> {
  return withTenantTx(context, async (tx) => {
    const { clause, values } = buildLogWhere(filters);
    const limit = Math.min(Math.max(page.limit ?? 100, 1), 500);
    const desde = page.cursor ? decodeCursor<LogCursor>(page.cursor) : null;

    const condiciones = clause ? [clause.slice("WHERE ".length)] : [];
    if (desde) {
      values.push(desde.t, desde.i);
      condiciones.push(
        `(created_at, id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
      );
    }
    const whereFinal = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    const { rows } = await tx.query(
      `SELECT id, actor_user_id, impersonated_by, action, entity_type, entity_id, outcome, detail,
              created_at, created_at::text AS created_at_cursor
         FROM audit.log ${whereFinal}
        ORDER BY created_at DESC, id DESC
        LIMIT $${values.length + 1}`,
      [...values, limit],
    );

    const ultima = rows.at(-1) as { created_at_cursor: string; id: string } | undefined;
    const nextCursor =
      rows.length === limit && ultima
        ? encodeCursor({ t: ultima.created_at_cursor, i: ultima.id })
        : null;
    for (const row of rows as unknown as Record<string, unknown>[]) delete row.created_at_cursor;
    return { rows, nextCursor };
  });
}

/**
 * Exportación filtrada de la bitácora (AUD-08): arma el `WHERE` con la misma `buildLogWhere` que
 * usa `searchLog` — coincide con la consulta en pantalla para el mismo filtro por construcción,
 * no por casualidad. A diferencia de `searchLog`, no pagina: una auditoría externa necesita todo
 * lo que cumple el filtro, no una página (con un tope duro para no agotar memoria de un tirón).
 */
export async function exportLog(
  context: AuditContext,
  filters: LogFilters = {},
): Promise<AuditRow[]> {
  return withTenantTx(context, async (tx) => {
    const { clause, values } = buildLogWhere(filters);
    const { rows } = await tx.query(
      `SELECT id, actor_user_id, impersonated_by, action, entity_type, entity_id, outcome, detail, created_at
         FROM audit.log ${clause}
        ORDER BY created_at DESC
        LIMIT 10000`,
      values,
    );
    return rows;
  });
}

/** `exportLog` en CSV, listo para descargar — el `detail` jsonb se aplana a texto. */
export async function exportLogCsv(
  context: AuditContext,
  filters: LogFilters = {},
): Promise<string> {
  const rows = await exportLog(context, filters);
  return toCsv(
    rows.map((row) => ({
      ...row,
      detail: row.detail === null || row.detail === undefined ? "" : JSON.stringify(row.detail),
    })),
  );
}

/** Historial de una entidad: responde "qué pasó con esta ficha y quién lo hizo". */
export async function historyForEntity(
  context: AuditContext,
  entityType: string,
  entityId: string,
  limit = 100,
): Promise<AuditRow[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, actor_user_id, impersonated_by, action, entity_type, entity_id, outcome, detail, created_at
         FROM audit.log
        WHERE entity_type = $1 AND entity_id = $2
        ORDER BY created_at DESC
        LIMIT $3`,
      [entityType, entityId, Math.min(limit, 500)],
    );
    return rows;
  });
}

/** Cuántos usuarios distintos dispararon una acción en un rango (PLT-09, HU-090). */
export async function countDistinctActors(
  context: AuditContext,
  action: string,
  from: string,
  to: string,
): Promise<number> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT count(DISTINCT actor_user_id)::int AS n
         FROM audit.log
        WHERE action = $1 AND created_at >= $2::timestamptz AND created_at < ($3::date + 1)`,
      [action, from, to],
    );
    return rows[0].n;
  });
}

/** Actividad de un usuario: responde "qué hizo esta persona en este rango". */
export async function activityForUser(
  context: AuditContext,
  userId: string,
  options: { from?: string; to?: string; limit?: number } = {},
): Promise<AuditRow[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, actor_user_id, impersonated_by, action, entity_type, entity_id, outcome, detail, created_at
         FROM audit.log
        WHERE actor_user_id = $1
          AND ($2::timestamptz IS NULL OR created_at >= $2)
          AND ($3::timestamptz IS NULL OR created_at <= $3)
        ORDER BY created_at DESC
        LIMIT $4`,
      [userId, options.from ?? null, options.to ?? null, Math.min(options.limit ?? 200, 1000)],
    );
    return rows;
  });
}

// ---------------------------------------------------------------- soporte

/**
 * Abre una sesión de soporte.
 *
 * Requiere consentimiento, motivo y duración: impersonar sin dejar constancia es exactamente lo
 * que después nadie puede auditar.
 */
export async function openSupportSession(
  context: AuditContext,
  input: { operatorId: string; userId: string; reason: string; consent: boolean; minutes?: number },
): Promise<{ supportSessionId: string; expiresAt: string }> {
  if (!input.reason.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la sesión de soporte necesita un motivo");
  }
  if (!input.consent) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "la sesión de soporte requiere consentimiento del usuario",
    );
  }
  const minutes = Math.min(Math.max(input.minutes ?? 30, 5), 120);

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    const { rows } = await tx.query(
      `INSERT INTO audit.support_session (tenant_id, id, operator_id, user_id, reason, consent, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, true, now() + ($6 || ' minutes')::interval, $3)
       RETURNING expires_at`,
      [context.tenantId, id, input.operatorId, input.userId, input.reason, String(minutes)],
    );
    await record(
      tx,
      { ...context, userId: input.operatorId as UserId },
      {
        action: "support.session.opened",
        entityType: "user",
        entityId: input.userId,
        detail: { reason: input.reason, minutes },
      },
    );
    return { supportSessionId: id, expiresAt: rows[0].expires_at };
  });
}

export async function closeSupportSession(
  context: AuditContext,
  supportSessionId: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "UPDATE audit.support_session SET revoked_at = now(), updated_at = now() WHERE id = $1 AND revoked_at IS NULL",
      [supportSessionId],
    );
    await record(tx, context, {
      action: "support.session.closed",
      entityType: "support_session",
      entityId: supportSessionId,
    });
  });
}

/**
 * ¿Hay una sesión de soporte vigente para este usuario? Si se indica `operatorId`, se acota a
 * ese operador puntual; si no, cualquiera — es la pregunta que el propio administrador
 * impersonado necesita hacer para ver el aviso de `HU-005.4`, sin saber de antemano quién lo
 * está ayudando.
 */
export async function activeSupportSession(
  context: AuditContext,
  userId: string,
  operatorId?: string,
): Promise<{ id: string; expiresAt: string } | undefined> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, expires_at FROM audit.support_session
        WHERE user_id = $1 AND ($2::uuid IS NULL OR operator_id = $2)
          AND revoked_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1`,
      [userId, operatorId ?? null],
    );
    const row = rows[0];
    return row ? { id: row.id, expiresAt: row.expires_at } : undefined;
  });
}

// ---------------------------------------------------------------- cuotas

export interface QuotaStatus {
  key: string;
  limit: number;
  used: number;
  remaining: number;
  exceeded: boolean;
}

export async function setQuota(
  context: AuditContext,
  input: { key: string; limit: number; period?: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO audit.quota (tenant_id, key, limit_value, period, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, key, period)
       DO UPDATE SET limit_value = EXCLUDED.limit_value, updated_at = now(), version = audit.quota.version + 1`,
      [context.tenantId, input.key, input.limit, input.period ?? "month", context.userId ?? null],
    );
  });
}

export async function quotaStatus(context: AuditContext, key: string): Promise<QuotaStatus> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT limit_value, used_value FROM audit.quota WHERE key = $1 ORDER BY period LIMIT 1",
      [key],
    );
    const row = rows[0];
    if (!row) {
      return { key, limit: 0, used: 0, remaining: 0, exceeded: false };
    }
    const limit = Number(row.limit_value);
    const used = Number(row.used_value);
    return { key, limit, used, remaining: Math.max(0, limit - used), exceeded: used >= limit };
  });
}

/** Consume cuota. Si se pasa del límite, no consume y avisa. */
export async function consumeQuota(
  context: AuditContext,
  key: string,
  amount = 1,
): Promise<{ ok: boolean; status: QuotaStatus }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE audit.quota
          SET used_value = used_value + $2, updated_at = now()
        WHERE key = $1 AND used_value + $2 <= limit_value
        RETURNING limit_value, used_value`,
      [key, amount],
    );
    if (!rows[0]) {
      const current = await tx.query(
        "SELECT limit_value, used_value FROM audit.quota WHERE key = $1 LIMIT 1",
        [key],
      );
      const row = current.rows[0];
      const limit = Number(row?.limit_value ?? 0);
      const used = Number(row?.used_value ?? 0);
      return {
        ok: false,
        status: { key, limit, used, remaining: Math.max(0, limit - used), exceeded: true },
      };
    }
    const limit = Number(rows[0].limit_value);
    const used = Number(rows[0].used_value);
    return {
      ok: true,
      status: { key, limit, used, remaining: Math.max(0, limit - used), exceeded: false },
    };
  });
}
