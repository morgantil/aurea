/**
 * Casos de uso de integraciones.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  assertConnectable,
  assertSignature,
  canDisconnect,
  isRetryable,
  providerSpec,
  toCalendarEvent,
} from "../domain/integration.ts";
import { getPorts } from "./ports.ts";

export interface IntegrationContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function connect(
  context: IntegrationContext,
  input: {
    provider: string;
    config: Record<string, string>;
    credentialsRef: string;
  },
) {
  assertConnectable(input.provider, input.config, input.credentialsRef);
  const spec = providerSpec(input.provider);

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO integration.connection
         (tenant_id, id, provider, kind, status, config, credentials_ref, connected_at, created_by)
       VALUES ($1,$2,$3,$4,'connected',$5,$6,now(),$7)
       ON CONFLICT (tenant_id, provider)
       DO UPDATE SET status = 'connected', config = EXCLUDED.config,
                     credentials_ref = EXCLUDED.credentials_ref, connected_at = now(),
                     disconnected_at = NULL, last_error = NULL, updated_at = now(),
                     version = integration.connection.version + 1`,
      [
        context.tenantId,
        id,
        input.provider,
        spec.kind,
        JSON.stringify(input.config),
        input.credentialsRef,
        context.userId ?? null,
      ],
    );
    return { provider: input.provider, status: "connected" };
  });
}

export async function disconnect(context: IntegrationContext, provider: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT status FROM integration.connection WHERE provider = $1",
      [provider],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la conexión no existe", { provider });
    if (!canDisconnect(fila.status)) return { provider, status: "disconnected" };

    await tx.query(
      `UPDATE integration.connection
          SET status = 'disconnected', disconnected_at = now(), updated_at = now(), version = version + 1
        WHERE provider = $1`,
      [provider],
    );
    return { provider, status: "disconnected" };
  });
}

export async function listConnections(context: IntegrationContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT provider, kind, status, config, last_sync_at, last_error, connected_at
         FROM integration.connection ORDER BY provider`,
    );
    return rows;
  });
}

async function log(
  context: IntegrationContext,
  input: {
    provider: string;
    direction: "outbound" | "inbound";
    operation: string;
    ok: boolean;
    reference?: string;
    detail?: string;
  },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO integration.sync_log
         (tenant_id, provider, direction, operation, reference, ok, detail, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        input.provider,
        input.direction,
        input.operation,
        input.reference ?? null,
        input.ok,
        input.detail ?? null,
        context.userId ?? null,
      ],
    );
  });
}

/** Publica un turno en el calendario del profesional. */
export async function syncAppointment(context: IntegrationContext, appointmentId: string) {
  const datos = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, a.ends_at,
              p.full_name AS patient_name, s.name AS service_name,
              pr.full_name AS professional_name, b.name AS branch_name
         FROM scheduling.appointment a
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         LEFT JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         JOIN app.branch b ON b.tenant_id = a.tenant_id AND b.id = a.branch_id
        WHERE a.id = $1`,
      [appointmentId],
    );
    return rows[0];
  });

  if (!datos) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });

  const evento = toCalendarEvent({
    patientName: datos.patient_name,
    serviceName: datos.service_name,
    professionalName: datos.professional_name,
    branchName: datos.branch_name,
    startsAt: new Date(datos.starts_at).toISOString(),
    endsAt: new Date(datos.ends_at).toISOString(),
  });

  try {
    const resultado = await getPorts().calendar.upsertEvent(evento);
    await log(context, {
      provider: "calendar",
      direction: "outbound",
      operation: "appointment.upsert",
      ok: true,
      reference: resultado.externalId,
    });
    return { appointmentId, externalId: resultado.externalId };
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    await log(context, {
      provider: "calendar",
      direction: "outbound",
      operation: "appointment.upsert",
      ok: false,
      reference: appointmentId,
      detail: mensaje,
    });
    throw new DomainError("INTERNAL", "no se pudo publicar el turno en el calendario", {
      retryable: isRetryable(mensaje),
    });
  }
}

/** Cobra con tarjeta una venta. */
export async function chargeSale(context: IntegrationContext, saleId: string) {
  const venta = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, total_minor, currency, patient_id, status FROM sales.sale WHERE id = $1",
      [saleId],
    );
    return rows[0];
  });
  if (!venta) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });
  if (venta.status !== "open") {
    throw new DomainError("PRECONDITION_FAILED", "la venta no está abierta", { saleId });
  }

  const resultado = await getPorts().payments.createCharge({
    amountMinor: BigInt(venta.total_minor),
    currency: venta.currency,
    description: `Venta ${saleId}`,
    reference: saleId,
  });

  await log(context, {
    provider: "payments",
    direction: "outbound",
    operation: "charge.create",
    ok: resultado.status !== "rejected",
    reference: resultado.providerId,
    detail: resultado.status,
  });

  return { saleId, providerId: resultado.providerId, status: resultado.status };
}

/** Envía un mensaje por WhatsApp Business. */
export async function sendWhatsApp(
  context: IntegrationContext,
  input: { to: string; template: string; variables: Record<string, string> },
) {
  const resultado = await getPorts().messaging.sendTemplate(input);
  await log(context, {
    provider: "whatsapp_business",
    direction: "outbound",
    operation: "message.send",
    ok: true,
    reference: resultado.providerId,
  });
  return { providerId: resultado.providerId };
}

/** Emite la factura fiscal de una venta. */
export async function issueFiscal(context: IntegrationContext, saleId: string) {
  const venta = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.total_minor, s.currency, p.document AS tax_id
         FROM sales.sale s JOIN crm.patient p ON p.tenant_id = s.tenant_id AND p.id = s.patient_id
        WHERE s.id = $1`,
      [saleId],
    );
    return rows[0];
  });
  if (!venta) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });

  const resultado = await getPorts().fiscal.issueInvoice({
    totalMinor: BigInt(venta.total_minor),
    currency: venta.currency,
    customerTaxId: venta.tax_id ?? "0",
    concept: `Venta ${saleId}`,
    reference: saleId,
  });

  await log(context, {
    provider: "afip",
    direction: "outbound",
    operation: "invoice.issue",
    ok: true,
    reference: resultado.number,
  });

  return { saleId, number: resultado.number, cae: resultado.cae };
}

/**
 * Procesa un webhook entrante.
 * Es idempotente: el mismo `event_id` del mismo proveedor no se procesa dos veces.
 */
export async function handleWebhook(
  context: IntegrationContext,
  input: { provider: string; eventId: string; payload: Record<string, unknown>; signature: string },
) {
  const secreto = process.env.WEBHOOK_SECRET ?? "secreto-de-desarrollo";
  const esperada = createHmac("sha256", secreto)
    .update(JSON.stringify(input.payload))
    .digest("hex");

  let firmaOk = false;
  try {
    firmaOk =
      input.signature.length === esperada.length &&
      timingSafeEqual(Buffer.from(input.signature, "utf8"), Buffer.from(esperada, "utf8"));
  } catch {
    firmaOk = false;
  }

  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO integration.webhook_event
         (tenant_id, provider, event_id, payload, signature_ok, processed_at, created_by)
       VALUES ($1,$2,$3,$4,$5,now(),$6)
       ON CONFLICT (tenant_id, provider, event_id) DO NOTHING`,
      [
        context.tenantId,
        input.provider,
        input.eventId,
        JSON.stringify(input.payload),
        firmaOk,
        context.userId ?? null,
      ],
    );
  });

  assertSignature(firmaOk, input.provider);

  await log(context, {
    provider: input.provider,
    direction: "inbound",
    operation: "webhook",
    ok: true,
    reference: input.eventId,
  });

  return { provider: input.provider, eventId: input.eventId, processed: true };
}

export async function syncHistory(context: IntegrationContext, limit = 50) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT provider, direction, operation, reference, ok, detail, created_at
         FROM integration.sync_log ORDER BY created_at DESC LIMIT $1`,
      [Math.min(limit, 200)],
    );
    return rows;
  });
}
