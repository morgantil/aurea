/**
 * Bandeja de conversaciones: mensajes entrantes de WhatsApp/SMS (`COM-08`, `HU-061`).
 */
import { withPlatformTx, withTenantTx } from "@aurea/db";
import type { TenantId } from "@aurea/kernel";
import { normalizePhone } from "@aurea/module-crm";
import type { Channel } from "../domain/message.ts";
import type { CommsContext } from "./message.ts";

/**
 * Procesa un mensaje entrante de Twilio. Igual que el webhook de estado (`HU-056`), resuelve el
 * negocio buscando en todos los negocios: una sola cuenta de Twilio es compartida por toda la
 * plataforma, así que el número al que escribió el paciente no identifica un negocio por sí
 * solo. Si el teléfono no es de ningún paciente conocido, se descarta sin error — no hay
 * bandeja para números no identificados (ver supuestos de `HU-061`).
 */
export async function handleTwilioInboundMessage(payload: {
  MessageSid?: string;
  From?: string;
  Body?: string;
}): Promise<void> {
  const { MessageSid: providerMessageId, From: from, Body: body } = payload;
  if (!providerMessageId || !from || body === undefined) return;

  const telefono = normalizePhone(from);
  if (!telefono) return;

  const canal: Channel = from.startsWith("whatsapp:") ? "whatsapp" : "sms";

  const coincidencia = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT tenant_id, id FROM crm.patient WHERE phone = $1 LIMIT 1",
      [telefono],
    );
    return rows[0] ?? null;
  });
  if (!coincidencia) return;

  const tenantId = coincidencia.tenant_id as TenantId;
  await withTenantTx({ tenantId }, async (tx) => {
    await tx.query(
      `INSERT INTO comms.inbound_message
         (tenant_id, id, channel, patient_id, from_address, body, provider_message_id)
       VALUES ($1, gen_random_uuid(), $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, provider_message_id) DO NOTHING`,
      [tenantId, canal, coincidencia.id, from, body, providerMessageId],
    );
  });
}

/** Hilo de una conversación: entrantes y salientes de un paciente por canal, en orden. */
export async function conversationThread(
  context: CommsContext,
  input: { patientId: string; channel: Channel; limit?: number },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, 'inbound' AS direction, body, from_address AS address, NULL AS status,
              received_at AS "createdAt"
         FROM comms.inbound_message
        WHERE patient_id = $1 AND channel = $2
       UNION ALL
       SELECT id, 'outbound' AS direction, body, to_address AS address, status,
              created_at AS "createdAt"
         FROM comms.message
        WHERE patient_id = $1 AND channel = $2
       ORDER BY "createdAt" ASC
       LIMIT $3`,
      [input.patientId, input.channel, input.limit ?? 50],
    );
    return rows;
  });
}
