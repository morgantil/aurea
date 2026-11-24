/**
 * Outbox.
 *
 * El evento se escribe **en la misma transacción** que el hecho que lo origina. Si la
 * transacción se revierte, el evento no existe; si se confirma, existe exactamente una vez.
 * Eso elimina la clase de error más común de los sistemas con colas: el hecho ocurrió y el
 * mensaje se perdió (o al revés).
 */
import type { DomainEvent, EventId } from "@aurea/kernel";
import type { Tx } from "./pool.ts";

export interface OutboxRow {
  tenantId: string;
  id: string;
  type: string;
  payload: unknown;
  occurredAt: Date;
  processedAt: Date | null;
  attempts: number;
}

/** Inserta el evento en el outbox dentro de la transacción en curso. */
export async function publishEvent(tx: Tx, event: DomainEvent): Promise<void> {
  await tx.query(
    `INSERT INTO events.outbox_event
       (tenant_id, id, type, payload, occurred_at, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      event.tenantId,
      event.id,
      event.type,
      JSON.stringify(event.payload),
      event.occurredAt,
      event.idempotencyKey ?? null,
    ],
  );
  // despierta al despachador sin bloquear la transacción
  await tx.query("SELECT pg_notify('aurea_outbox', $1)", [event.tenantId]);
}

/**
 * Toma un lote de eventos pendientes.
 *
 * `FOR UPDATE SKIP LOCKED` permite que varios despachadores trabajen en paralelo sin
 * entregar el mismo evento dos veces.
 */
export async function claimBatch(tx: Tx, limit = 20): Promise<OutboxRow[]> {
  const { rows } = await tx.query(
    `UPDATE events.outbox_event
        SET attempts = attempts + 1
      WHERE (tenant_id, id) IN (
        SELECT tenant_id, id
          FROM events.outbox_event
         WHERE processed_at IS NULL
         ORDER BY occurred_at
         FOR UPDATE SKIP LOCKED
         LIMIT $1
      )
      RETURNING tenant_id, id, type, payload, occurred_at, processed_at, attempts`,
    [limit],
  );
  return rows.map((row) => ({
    tenantId: row.tenant_id,
    id: row.id,
    type: row.type,
    payload: row.payload,
    occurredAt: row.occurred_at,
    processedAt: row.processed_at,
    attempts: row.attempts,
  }));
}

export async function markProcessed(tx: Tx, eventId: EventId | string): Promise<void> {
  await tx.query("UPDATE events.outbox_event SET processed_at = now() WHERE id = $1", [eventId]);
}

export async function markFailed(tx: Tx, eventId: EventId | string, error: string): Promise<void> {
  await tx.query("UPDATE events.outbox_event SET last_error = $2 WHERE id = $1", [eventId, error]);
}

/**
 * Marca el evento como recibido por un consumidor.
 * La clave única (consumer, event_id) hace que un reintento no procese dos veces.
 * Devuelve `false` si ya estaba procesado.
 */
export async function claimInbox(
  tx: Tx,
  tenantId: string,
  consumer: string,
  eventId: string,
): Promise<boolean> {
  const { rowCount } = await tx.query(
    `INSERT INTO events.inbox_event (tenant_id, id, consumer, event_id)
     VALUES ($1, gen_random_uuid(), $2, $3)
     ON CONFLICT (tenant_id, consumer, event_id) DO NOTHING`,
    [tenantId, consumer, eventId],
  );
  return (rowCount ?? 0) > 0;
}
