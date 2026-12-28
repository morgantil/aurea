/**
 * Casos de uso de webhooks salientes (INT-02).
 *
 * El reparto (`enqueueWebhookDeliveries`) lo llama el despachador del trabajador para
 * **cualquier** evento del outbox, con su propia clave de idempotencia — no depende de que ese
 * tipo de evento tenga ya un manejador de negocio registrado.
 */
import { createHmac, randomBytes } from "node:crypto";
import { type Tx, withTenantTx } from "@aurea/db";
import { DomainError, decodeCursor, encodeCursor, uuidv7 } from "@aurea/kernel";
import { assertEventTypes, assertWebhookUrl, nextDeliveryState } from "../domain/webhook.ts";
import type { IntegrationContext } from "./integration.ts";

export interface CreateWebhookSubscriptionInput {
  url: string;
  eventTypes: string[];
}

export async function createWebhookSubscription(
  context: IntegrationContext,
  input: CreateWebhookSubscriptionInput,
): Promise<{ subscriptionId: string; secret: string }> {
  assertWebhookUrl(input.url);
  assertEventTypes(input.eventTypes);

  const secret = randomBytes(32).toString("base64url");
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO integration.webhook_subscription (tenant_id, id, url, secret, event_types, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        context.tenantId,
        id,
        input.url,
        secret,
        JSON.stringify(input.eventTypes),
        context.userId ?? null,
      ],
    );
    return { subscriptionId: id, secret };
  });
}

export interface WebhookSubscriptionSummary {
  id: string;
  url: string;
  secret: string;
  eventTypes: string[];
  active: boolean;
  createdAt: string;
}

export async function listWebhookSubscriptions(
  context: IntegrationContext,
): Promise<WebhookSubscriptionSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, url, secret, event_types, active, created_at
         FROM integration.webhook_subscription ORDER BY created_at DESC`,
    );
    return rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      url: r.url as string,
      secret: r.secret as string,
      eventTypes: r.event_types as string[],
      active: r.active as boolean,
      createdAt: new Date(r.created_at as string).toISOString(),
    }));
  });
}

export async function deactivateWebhookSubscription(
  context: IntegrationContext,
  id: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      "UPDATE integration.webhook_subscription SET active = false, updated_at = now(), updated_by = $2, version = version + 1 WHERE id = $1",
      [id, context.userId ?? null],
    );
    if (!rowCount) {
      throw new DomainError("NOT_FOUND", "la suscripción no existe", { subscriptionId: id });
    }
  });
}

/**
 * Reparto universal: para cualquier evento, busca las suscripciones activas de ese negocio que
 * pidieron ese tipo y genera una fila de entrega por cada una. Es quien llama a esto (el
 * despachador) el que garantiza que no se repita para el mismo evento.
 */
export async function enqueueWebhookDeliveries(
  context: IntegrationContext,
  event: { type: string; id: string; payload: unknown },
): Promise<{ enqueued: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows: suscripciones } = await tx.query(
      `SELECT id FROM integration.webhook_subscription
        WHERE active AND event_types @> $1::jsonb`,
      [JSON.stringify([event.type])],
    );

    let enqueued = 0;
    for (const suscripcion of suscripciones) {
      const { rowCount } = await tx.query(
        `INSERT INTO integration.webhook_delivery
           (tenant_id, id, subscription_id, event_type, event_id, payload)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (tenant_id, subscription_id, event_id) DO NOTHING`,
        [
          context.tenantId,
          uuidv7(),
          suscripcion.id,
          event.type,
          event.id,
          JSON.stringify(event.payload ?? {}),
        ],
      );
      enqueued += rowCount ?? 0;
    }
    return { enqueued };
  });
}

function signPayload(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

async function enviar(url: string, body: string, signature: string): Promise<void> {
  const respuesta = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-aurea-signature": signature },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (!respuesta.ok) {
    throw new Error(`el suscriptor respondió ${respuesta.status}`);
  }
}

/**
 * Despacha las entregas pendientes cuyo momento llegó. Mismo patrón que `comms.dispatchDue`
 * (`HU-055`): toma un lote, intenta cada una, y reprograma o marca fallida según corresponda.
 */
export async function dispatchDueWebhooks(
  context: IntegrationContext,
  limit = 20,
): Promise<{ taken: number; delivered: number; failed: number }> {
  return withTenantTx(context, async (tx: Tx) => {
    const { rows } = await tx.query(
      `SELECT d.id, d.payload, d.attempts, s.url, s.secret
         FROM integration.webhook_delivery d
         JOIN integration.webhook_subscription s ON s.id = d.subscription_id
        WHERE d.status = 'pending' AND d.next_attempt_at <= now()
        ORDER BY d.next_attempt_at
        LIMIT $1
        FOR UPDATE OF d SKIP LOCKED`,
      [limit],
    );

    let delivered = 0;
    let failed = 0;

    for (const fila of rows) {
      const cuerpo = JSON.stringify(fila.payload);
      const firma = signPayload(fila.secret, cuerpo);
      const intentos = Number(fila.attempts) + 1;

      try {
        await enviar(fila.url, cuerpo, firma);
        await tx.query(
          `UPDATE integration.webhook_delivery
              SET status = 'delivered', attempts = $2, delivered_at = now(), version = version + 1
            WHERE id = $1`,
          [fila.id, intentos],
        );
        delivered += 1;
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : String(error);
        const estado = nextDeliveryState(intentos);
        await tx.query(
          `UPDATE integration.webhook_delivery
              SET status = $2, attempts = $3, next_attempt_at = $4, last_error = $5,
                  version = version + 1
            WHERE id = $1`,
          [fila.id, estado.status, intentos, estado.nextAttemptAt, mensaje],
        );
        // "fallido" cuenta recién cuando se agotan los intentos, no en cada reintento programado
        if (estado.status === "failed") failed += 1;
      }
    }

    return { taken: rows.length, delivered, failed };
  });
}

export interface WebhookDeliverySummary {
  id: string;
  eventType: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  deliveredAt: string | null;
}

interface DeliveryCursor {
  [key: string]: string;
  t: string; // created_at de la última fila de la página anterior
  i: string; // id, desempate de `created_at` repetido
}

/** Intentos de entrega de una suscripción, paginados por cursor (RT-10, HU-148). */
export async function listWebhookDeliveries(
  context: IntegrationContext,
  subscriptionId: string,
  page: { limit?: number; cursor?: string } = {},
): Promise<{ deliveries: WebhookDeliverySummary[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
  const desde = page.cursor ? decodeCursor<DeliveryCursor>(page.cursor) : null;
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, event_type, status, attempts, last_error, created_at, delivered_at,
              created_at::text AS created_at_cursor
         FROM integration.webhook_delivery
        WHERE subscription_id = $1
          AND ($3::text IS NULL OR (created_at, id) < ($3::timestamptz, $4::uuid))
        ORDER BY created_at DESC, id DESC
        LIMIT $2`,
      [subscriptionId, limit, desde?.t ?? null, desde?.i ?? null],
    );
    const deliveries = rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      eventType: r.event_type as string,
      status: r.status as string,
      attempts: r.attempts as number,
      lastError: r.last_error as string | null,
      createdAt: new Date(r.created_at as string).toISOString(),
      deliveredAt: r.delivered_at ? new Date(r.delivered_at as string).toISOString() : null,
    }));
    const ultima = rows.at(-1) as { created_at_cursor: string; id: string } | undefined;
    const nextCursor =
      rows.length === limit && ultima
        ? encodeCursor({ t: ultima.created_at_cursor, i: ultima.id })
        : null;
    return { deliveries, nextCursor };
  });
}
