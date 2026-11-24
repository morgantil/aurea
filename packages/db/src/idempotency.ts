/**
 * Idempotencia en la base.
 *
 * Guarda clave, huella y respuesta. Un reintento con la misma clave y el mismo contenido
 * devuelve la respuesta guardada sin repetir efectos; con distinto contenido es un error
 * del cliente (422), porque significa que reutilizó la clave para otra operación.
 */
import { decide, fingerprint, type IdempotencyKey } from "@aurea/kernel";
import type { Tx } from "./pool.ts";

export interface StoredResponse {
  status: number;
  body: unknown;
}

export type IdempotencyLookup =
  | { kind: "new" }
  | { kind: "replay"; response: StoredResponse }
  | { kind: "conflict" };

/** Busca la clave y decide qué hacer antes de ejecutar el caso de uso. */
export async function lookupIdempotency(
  tx: Tx,
  tenantId: string,
  key: IdempotencyKey,
  requestPayload: unknown,
): Promise<IdempotencyLookup> {
  const incoming = { fingerprint: fingerprint(requestPayload) };
  const { rows } = await tx.query(
    `SELECT request_fingerprint, response_status, response_body
       FROM events.idempotency_key
      WHERE tenant_id = $1 AND key = $2`,
    [tenantId, key],
  );

  const existing = rows[0];
  if (!existing) return { kind: "new" };

  const decision = decide({ fingerprint: existing.request_fingerprint }, incoming);
  if (decision.kind === "replay") {
    return {
      kind: "replay",
      response: { status: existing.response_status, body: existing.response_body },
    };
  }
  return { kind: "conflict" };
}

/** Guarda el resultado para que un reintento lo recupere. */
export async function saveIdempotency(
  tx: Tx,
  tenantId: string,
  key: IdempotencyKey,
  requestPayload: unknown,
  response: StoredResponse,
): Promise<void> {
  await tx.query(
    `INSERT INTO events.idempotency_key
       (tenant_id, id, key, request_fingerprint, response_status, response_body)
     VALUES ($1, gen_random_uuid(), $2, $3, $4, $5)
     ON CONFLICT (tenant_id, key) DO NOTHING`,
    [tenantId, key, fingerprint(requestPayload), response.status, JSON.stringify(response.body)],
  );
}

/**
 * Lógica del middleware, independiente de HTTP.
 *
 * `run` solo se ejecuta si la clave es nueva. Devuelve además el estado para que la capa
 * HTTP decida el código: 201/200 en ejecución, 200 en repetición, 422 en conflicto.
 */
export async function withIdempotency<T>(
  tx: Tx,
  tenantId: string,
  key: IdempotencyKey,
  requestPayload: unknown,
  run: () => Promise<StoredResponse>,
): Promise<{ kind: "executed" | "replayed"; response: StoredResponse } | { kind: "conflict" }> {
  const lookup = await lookupIdempotency(tx, tenantId, key, requestPayload);
  if (lookup.kind === "conflict") return { kind: "conflict" };
  if (lookup.kind === "replay") return { kind: "replayed", response: lookup.response };

  const response = await run();
  await saveIdempotency(tx, tenantId, key, requestPayload, response);
  return { kind: "executed", response };
}
