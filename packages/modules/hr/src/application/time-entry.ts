/**
 * Casos de uso de fichaje (RRH-05, HU-044).
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertCorrectionReason, type TimeEntryKind } from "../domain/time-entry.ts";

export interface HrContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function recordTimeEntry(
  context: HrContext,
  input: { professionalId: string; kind: TimeEntryKind; recordedAt?: string },
): Promise<{ id: string }> {
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO hr.time_entry (tenant_id, id, professional_id, kind, recorded_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        context.tenantId,
        id,
        input.professionalId,
        input.kind,
        input.recordedAt ?? new Date().toISOString(),
        context.userId ?? null,
      ],
    );
    return { id };
  });
}

export async function listTimeEntries(
  context: HrContext,
  input: { professionalId: string; from?: string; to?: string },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, kind, recorded_at, status, corrects_id, correction_reason, created_at
         FROM hr.time_entry
        WHERE professional_id = $1
          AND ($2::timestamptz IS NULL OR recorded_at >= $2)
          AND ($3::timestamptz IS NULL OR recorded_at <= $3)
        ORDER BY recorded_at DESC`,
      [input.professionalId, input.from ?? null, input.to ?? null],
    );
    return rows;
  });
}

/**
 * Corrige un fichaje: el original queda (marcado "superseded", con su hora tal cual se cargó) y
 * la corrección es una fila nueva enlazada por `corrects_id`. Nunca se borra ni se pisa un valor.
 */
export async function correctTimeEntry(
  context: HrContext,
  entryId: string,
  input: { recordedAt: string; reason: string },
): Promise<{ id: string }> {
  assertCorrectionReason(input.reason);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT professional_id, kind, status FROM hr.time_entry WHERE id = $1",
      [entryId],
    );
    const original = rows[0];
    if (!original) throw new DomainError("NOT_FOUND", "el fichaje no existe", { entryId });
    if (original.status === "superseded") {
      throw new DomainError("CONFLICT", "ese fichaje ya fue corregido antes", { entryId });
    }

    await tx.query("UPDATE hr.time_entry SET status = 'superseded' WHERE id = $1", [entryId]);

    const id = uuidv7();
    await tx.query(
      `INSERT INTO hr.time_entry
         (tenant_id, id, professional_id, kind, recorded_at, corrects_id, correction_reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        original.professional_id,
        original.kind,
        input.recordedAt,
        entryId,
        input.reason.trim(),
        context.userId ?? null,
      ],
    );
    return { id };
  });
}
