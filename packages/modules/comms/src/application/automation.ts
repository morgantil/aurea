/**
 * Automatizaciones por evento (COM-03, HU-092): regla compuesta por evento, condición y acción.
 *
 * La condición es un solo campo del payload del evento que debe igualar un valor — no una
 * expresión arbitraria. No hay hoy un segundo caso de uso que pida más que eso (regla de
 * `AGENTS.md`, "no abstraer sin un segundo caso de uso").
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId } from "@aurea/kernel";
import type { Channel } from "../domain/message.ts";
import { enqueueMessage } from "./message.ts";

interface AutomationContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface AutomationRuleSummary {
  id: string;
  name: string;
  eventType: string;
  conditionField: string | null;
  conditionEquals: string | null;
  channel: Channel;
  templateCode: string;
  active: boolean;
  createdAt: string;
}

export async function createAutomationRule(
  context: AutomationContext,
  input: {
    name: string;
    eventType: string;
    channel: Channel;
    templateCode: string;
    conditionField?: string;
    conditionEquals?: string;
  },
): Promise<{ id: string }> {
  if (!input.name.trim()) throw new DomainError("VALIDATION_FAILED", "name es obligatorio");
  if (!input.eventType.trim()) {
    throw new DomainError("VALIDATION_FAILED", "eventType es obligatorio");
  }
  if (Boolean(input.conditionField) !== Boolean(input.conditionEquals)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "conditionField y conditionEquals van juntos, o ninguno",
    );
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `INSERT INTO comms.automation_rule
         (tenant_id, name, event_type, condition_field, condition_equals, channel, template_code, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id`,
      [
        context.tenantId,
        input.name,
        input.eventType,
        input.conditionField ?? null,
        input.conditionEquals ?? null,
        input.channel,
        input.templateCode,
        context.userId ?? null,
      ],
    );
    return { id: rows[0].id };
  });
}

export async function listAutomationRules(
  context: AutomationContext,
): Promise<AutomationRuleSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, name, event_type, condition_field, condition_equals, channel, template_code,
              active, created_at
         FROM comms.automation_rule
        ORDER BY created_at DESC`,
    );
    return rows.map((fila: Record<string, unknown>) => ({
      id: fila.id as string,
      name: fila.name as string,
      eventType: fila.event_type as string,
      conditionField: (fila.condition_field as string | null) ?? null,
      conditionEquals: (fila.condition_equals as string | null) ?? null,
      channel: fila.channel as Channel,
      templateCode: fila.template_code as string,
      active: fila.active as boolean,
      createdAt: (fila.created_at as Date).toISOString(),
    }));
  });
}

export async function setAutomationRuleActive(
  context: AutomationContext,
  id: string,
  active: boolean,
): Promise<{ id: string; active: boolean }> {
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      "UPDATE comms.automation_rule SET active = $2, updated_at = now(), version = version + 1 WHERE id = $1",
      [id, active],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "la automatización no existe", { id });
    return { id, active };
  });
}

/**
 * Evalúa las automatizaciones activas para un tipo de evento contra su payload, y encola el
 * mensaje de las que coincidan. Sin `patientId` en el payload no hay a quién mandarle nada: se
 * omite sin error, mismo criterio defensivo que el resto del trabajador.
 */
export async function runAutomations(
  context: AutomationContext,
  eventType: string,
  payload: Record<string, unknown>,
): Promise<{ triggered: number }> {
  const reglas = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT condition_field, condition_equals, channel, template_code
         FROM comms.automation_rule
        WHERE active AND event_type = $1`,
      [eventType],
    );
    return rows as {
      condition_field: string | null;
      condition_equals: string | null;
      channel: Channel;
      template_code: string;
    }[];
  });

  const patientId = payload.patientId;
  if (typeof patientId !== "string") return { triggered: 0 };

  let triggered = 0;
  for (const regla of reglas) {
    if (regla.condition_field && payload[regla.condition_field] !== regla.condition_equals) {
      continue;
    }
    await enqueueMessage(context, {
      patientId,
      channel: regla.channel,
      templateCode: regla.template_code,
    });
    triggered += 1;
  }
  return { triggered };
}
