/**
 * Casos de uso del copiloto.
 *
 * Toda respuesta sale de una consulta a la base. El modelo, si está, solo redacta.
 */

import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  assertAllowedQuestion,
  assertGrounded,
  classify,
  type Intent,
  refusal,
  renderFacts,
} from "../domain/copilot.ts";
import { getModel } from "./port.ts";

export interface CopilotContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface Answer {
  conversationId: string;
  intent: Intent | null;
  answer: string;
  facts: Record<string, string | number>;
  suggestions?: string[];
}

async function factsFor(
  context: CopilotContext,
  intent: Intent,
  question: string,
  restrictToOwner?: string,
): Promise<{ facts: Record<string, string | number>; refs: string[] }> {
  return withTenantTx(context, async (tx) => {
    switch (intent) {
      case "agenda_hoy": {
        const { rows } = await tx.query(
          `SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE status = 'confirmed')::int AS confirmados
             FROM scheduling.appointment
            WHERE starts_at >= current_date AND starts_at < current_date + interval '1 day'
              AND status <> 'cancelled'`,
        );
        return {
          facts: { turnos: rows[0].total, confirmados: rows[0].confirmados },
          refs: ["scheduling.appointment"],
        };
      }

      case "turnos_paciente":
      case "saldo_paciente": {
        const nombre = question
          .replace(/.*(paciente|cliente)\s+/i, "")
          .replace(/[?¿.]/g, "")
          .trim();
        const { rows } = await tx.query(
          `SELECT id, full_name FROM crm.patient
            WHERE full_name ILIKE '%' || $1 || '%'
              AND ($2::uuid IS NULL OR owner_user_id = $2)
            ORDER BY created_at DESC LIMIT 1`,
          [nombre || "%", restrictToOwner ?? null],
        );
        const paciente = rows[0];
        if (!paciente) {
          return { facts: { encontrado: "no", nombre: nombre || "sin nombre" }, refs: [] };
        }

        if (intent === "turnos_paciente") {
          const turnos = await tx.query(
            `SELECT count(*)::int AS n FROM scheduling.appointment
              WHERE patient_id = $1 AND starts_at > now() - interval '90 days'`,
            [paciente.id],
          );
          return {
            facts: { nombre: paciente.full_name, turnos: turnos.rows[0].n },
            refs: ["crm.patient", "scheduling.appointment"],
          };
        }

        const saldo = await tx.query(
          `SELECT COALESCE(sum(l.debit_minor) - sum(l.credit_minor), 0) AS balance
             FROM finance.account a JOIN finance.journal_line l ON l.account_id = a.id
            WHERE a.kind = 'patient' AND a.patient_id = $1`,
          [paciente.id],
        );
        const centavos = BigInt(saldo.rows[0].balance);
        return {
          facts: { nombre: paciente.full_name, saldo: (centavos / 100n).toString() },
          refs: ["crm.patient", "finance.journal_line"],
        };
      }

      case "ingresos_periodo": {
        const { rows } = await tx.query(
          `SELECT COALESCE(sum(total_minor), 0) AS total, count(*)::int AS ventas
             FROM sales.sale
            WHERE status = 'open' AND converted_at >= date_trunc('month', now())`,
        );
        return {
          facts: { total: (BigInt(rows[0].total) / 100n).toString(), ventas: rows[0].ventas },
          refs: ["sales.sale"],
        };
      }

      case "servicios_top": {
        const { rows } = await tx.query(
          `SELECT l.description, sum(l.total_minor) AS total
             FROM sales.sale_line l JOIN sales.sale s ON s.id = l.sale_id
            WHERE s.status = 'open' AND s.converted_at >= date_trunc('month', now())
            GROUP BY l.description ORDER BY total DESC LIMIT 1`,
        );
        return {
          facts: { primero: rows[0]?.description ?? "sin ventas este mes" },
          refs: ["sales.sale_line"],
        };
      }

      case "pacientes_inactivos": {
        const { rows } = await tx.query(
          `SELECT count(*)::int AS n FROM crm.patient p
            WHERE NOT EXISTS (
              SELECT 1 FROM scheduling.appointment a
               WHERE a.patient_id = p.id AND a.starts_at > now() - interval '90 days'
            )`,
        );
        return { facts: { inactivos: rows[0].n }, refs: ["crm.patient"] };
      }

      case "turnos_manana": {
        const { rows } = await tx.query(
          `SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE status = 'confirmed')::int AS confirmados
             FROM scheduling.appointment
            WHERE starts_at >= current_date + interval '1 day'
              AND starts_at < current_date + interval '2 days'
              AND status <> 'cancelled'`,
        );
        return {
          facts: { turnos: rows[0].total, confirmados: rows[0].confirmados },
          refs: ["scheduling.appointment"],
        };
      }

      case "inasistencias_mes": {
        const { rows } = await tx.query(
          `SELECT count(*)::int AS n FROM scheduling.appointment
            WHERE status = 'no_show' AND starts_at >= date_trunc('month', now())`,
        );
        return { facts: { inasistencias: rows[0].n }, refs: ["scheduling.appointment"] };
      }

      case "stock_bajo": {
        const { rows } = await tx.query(
          `SELECT count(*)::int AS n
             FROM inventory.stock s
             JOIN inventory.product p ON p.tenant_id = s.tenant_id AND p.id = s.product_id
            WHERE p.track_stock AND p.active AND s.quantity < p.min_stock`,
        );
        return { facts: { productos: rows[0].n }, refs: ["inventory.stock", "inventory.product"] };
      }

      case "comisiones_pendientes": {
        const { rows } = await tx.query(
          `SELECT count(*)::int AS entradas, COALESCE(sum(amount_minor), 0) AS total
             FROM staff.commission_entry WHERE status = 'accrued'`,
        );
        return {
          facts: {
            entradas: rows[0].entradas,
            total: (BigInt(rows[0].total) / 100n).toString(),
          },
          refs: ["staff.commission_entry"],
        };
      }

      default:
        return { facts: {}, refs: [] };
    }
  });
}

export async function ask(
  context: CopilotContext,
  input: { question: string; conversationId?: string },
  restrictToOwner?: string,
): Promise<Answer> {
  assertAllowedQuestion(input.question);

  const match = classify(input.question);
  if (!match) {
    const negativa = refusal();
    return {
      conversationId: input.conversationId ?? "",
      intent: null,
      answer: negativa.answer,
      facts: {},
      suggestions: negativa.suggestions,
    };
  }

  const { facts, refs } = await factsFor(context, match.intent, input.question, restrictToOwner);
  const base = renderFacts(match.intent, facts);

  // el modelo redacta a partir de los hechos; si agregara cifras que no existen, se descarta
  let texto = base;
  try {
    const redactado = await getModel().phrase({ question: input.question, facts, tone: "brief" });
    if (redactado.trim()) {
      assertGrounded(redactado, facts);
      texto = redactado;
    }
  } catch {
    texto = base;
  }

  return withTenantTx(context, async (tx) => {
    let conversationId = input.conversationId;
    if (!conversationId) {
      conversationId = uuidv7();
      await tx.query(
        `INSERT INTO copilot.conversation (tenant_id, id, user_id, title, created_by)
         VALUES ($1,$2,$3,$4,$3)`,
        [context.tenantId, conversationId, context.userId ?? null, input.question.slice(0, 80)],
      );
    }

    await tx.query(
      `INSERT INTO copilot.message
         (tenant_id, conversation_id, role, content, created_by)
       VALUES ($1,$2,'user',$3,$4)`,
      [context.tenantId, conversationId, input.question, context.userId ?? null],
    );

    await tx.query(
      `INSERT INTO copilot.message
         (tenant_id, conversation_id, role, content, intent, data_refs, model, created_by)
       VALUES ($1,$2,'assistant',$3,$4,$5,'deterministic',$6)`,
      [
        context.tenantId,
        conversationId,
        texto,
        match.intent,
        JSON.stringify(refs),
        context.userId ?? null,
      ],
    );

    return {
      conversationId,
      intent: match.intent,
      answer: texto,
      facts,
    };
  });
}

/** Preguntas hechas al copiloto en un período (PLT-09, HU-090). */
export async function countQueries(
  context: CopilotContext,
  from: string,
  to: string,
): Promise<number> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT count(*)::int AS n FROM copilot.message
        WHERE role = 'user' AND created_at >= $1::timestamptz AND created_at < ($2::date + 1)`,
      [from, to],
    );
    return rows[0].n;
  });
}

/** Historial de una conversación. */
export async function conversation(context: CopilotContext, conversationId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT role, content, intent, data_refs, created_at
         FROM copilot.message WHERE conversation_id = $1 ORDER BY created_at`,
      [conversationId],
    );
    if (rows.length === 0) {
      throw new DomainError("NOT_FOUND", "la conversación no existe", { conversationId });
    }
    return rows;
  });
}
