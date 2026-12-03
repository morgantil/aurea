/**
 * Consentimientos con firma versionada (POR-05, HU-052).
 *
 * Publicar una versión nueva no edita la anterior: la marca inactiva y crea una fila nueva, mismo
 * patrón que `documents.document`/`records.record`. La firma siempre queda vinculada a la versión
 * exacta que existía al momento de firmar.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import type { CrmContext } from "./patient.ts";

export async function publishConsentDocument(
  context: CrmContext,
  input: { kind: string; title: string; body: string },
): Promise<{ id: string; versionNumber: number }> {
  if (!input.kind?.trim() || !input.title?.trim() || !input.body?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "kind, title y body son obligatorios");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, version_number FROM crm.consent_document WHERE kind = $1 AND active",
      [input.kind],
    );
    const anterior = rows[0];

    if (anterior) {
      await tx.query("UPDATE crm.consent_document SET active = false WHERE id = $1", [anterior.id]);
    }

    const id = uuidv7();
    const versionNumber = anterior ? Number(anterior.version_number) + 1 : 1;
    await tx.query(
      `INSERT INTO crm.consent_document
         (tenant_id, id, kind, version_number, title, body, supersedes_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        input.kind,
        versionNumber,
        input.title,
        input.body,
        anterior?.id ?? null,
        context.userId ?? null,
      ],
    );
    return { id, versionNumber };
  });
}

export async function listConsentDocuments(context: CrmContext, kind: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, version_number, title, active, created_at
         FROM crm.consent_document WHERE kind = $1 ORDER BY version_number DESC`,
      [kind],
    );
    return rows;
  });
}

/** Todas las versiones vigentes (un `kind` cada una), y si este paciente ya firmó cada una. */
export async function activeConsentDocuments(context: CrmContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT cd.id, cd.kind, cd.version_number, cd.title,
              EXISTS (
                SELECT 1 FROM crm.consent_signature cs
                 WHERE cs.consent_document_id = cd.id AND cs.patient_id = $1
              ) AS signed_by_me
         FROM crm.consent_document cd
        WHERE cd.active
        ORDER BY cd.kind`,
      [patientId],
    );
    return rows;
  });
}

/** Versión vigente de un tipo de consentimiento, y si este paciente ya la firmó. */
export async function activeConsentDocument(context: CrmContext, kind: string, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, version_number, title, body FROM crm.consent_document
        WHERE kind = $1 AND active`,
      [kind],
    );
    const vigente = rows[0];
    if (!vigente) {
      throw new DomainError("NOT_FOUND", "no hay un consentimiento publicado para ese tipo", {
        kind,
      });
    }

    const firma = await tx.query(
      "SELECT id FROM crm.consent_signature WHERE consent_document_id = $1 AND patient_id = $2",
      [vigente.id, patientId],
    );

    return {
      id: vigente.id,
      versionNumber: vigente.version_number,
      title: vigente.title,
      body: vigente.body,
      signedByMe: firma.rows.length > 0,
    };
  });
}

/** Firma la versión vigente de un tipo de consentimiento. Queda como registro de solo inserción. */
export async function signConsentDocument(
  context: CrmContext,
  input: { kind: string; patientId: string; ip?: string },
): Promise<{ signatureId: string; consentDocumentId: string; signedAt: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id FROM crm.consent_document WHERE kind = $1 AND active",
      [input.kind],
    );
    const vigente = rows[0];
    if (!vigente) {
      throw new DomainError("NOT_FOUND", "no hay un consentimiento publicado para ese tipo", {
        kind: input.kind,
      });
    }

    const id = uuidv7();
    const { rows: firmado } = await tx.query(
      `INSERT INTO crm.consent_signature
         (tenant_id, id, patient_id, consent_document_id, source, ip, created_by)
       VALUES ($1,$2,$3,$4,'portal',$5,$6)
       RETURNING signed_at`,
      [context.tenantId, id, input.patientId, vigente.id, input.ip ?? null, context.userId ?? null],
    );

    return {
      signatureId: id,
      consentDocumentId: vigente.id,
      signedAt: new Date(firmado[0].signed_at).toISOString(),
    };
  });
}
