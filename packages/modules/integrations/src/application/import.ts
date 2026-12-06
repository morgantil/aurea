/**
 * Casos de uso de importación de clientes (INT-04).
 *
 * `applyPatientImport` valida el archivo **completo** antes de escribir una sola fila: si una
 * sola fila tiene un error, no se crea ningún cliente. Las filas válidas se insertan todas
 * dentro de una sola transacción — si algo inesperado fallara a mitad de camino, la base
 * revierte todo, no deja datos parciales.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import { assertCanAdd } from "@aurea/module-billing";
import {
  normalizeDocument,
  normalizeEmail,
  normalizePhone,
  type PatientInput,
} from "@aurea/module-crm";
import { buildImportPreview, type ImportPreview } from "../domain/import.ts";
import type { IntegrationContext } from "./integration.ts";

export function previewPatientImport(csvText: string): ImportPreview {
  return buildImportPreview(csvText);
}

export interface ApplyImportResult {
  imported: number;
  patientIds: string[];
}

export async function applyPatientImport(
  context: IntegrationContext,
  csvText: string,
): Promise<ApplyImportResult> {
  const preview = buildImportPreview(csvText);
  if (preview.invalidRows > 0) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "la importación tiene errores, no se creó ningún cliente",
      {
        invalidRows: preview.invalidRows,
        errors: preview.rows.filter((fila) => fila.errors.length > 0),
      },
    );
  }
  if (preview.validRows === 0) {
    return { imported: 0, patientIds: [] };
  }

  await assertCanAdd(context, "patients", preview.validRows);

  return withTenantTx(context, async (tx) => {
    const patientIds: string[] = [];
    for (const fila of preview.rows) {
      const input = fila.data as PatientInput;
      const id = uuidv7();
      await tx.query(
        `INSERT INTO crm.patient
           (tenant_id, id, full_name, document, email, phone, birth_date, origin, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'import',$8)`,
        [
          context.tenantId,
          id,
          input.fullName,
          normalizeDocument(input.document) ?? null,
          normalizeEmail(input.email) ?? null,
          normalizePhone(input.phone) ?? null,
          input.birthDate ?? null,
          context.userId ?? null,
        ],
      );
      patientIds.push(id);
    }
    return { imported: patientIds.length, patientIds };
  });
}
