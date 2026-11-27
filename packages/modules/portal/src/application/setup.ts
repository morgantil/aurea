/**
 * Datos para reservar desde el portal.
 *
 * El portal es público: no puede consultar sucursales, servicios y profesionales por las rutas
 * internas. Esta vista arma solo lo imprescindible en una llamada.
 */
import { withTenantTx } from "@aurea/db";
import type { PortalSession } from "./portal.ts";

export async function setup(session: PortalSession) {
  return withTenantTx(session, async (tx) => {
    const paciente = await tx.query(
      "SELECT id, full_name, email, phone FROM crm.patient WHERE id = $1",
      [session.patientId],
    );

    const sucursales = await tx.query("SELECT id, name FROM app.branch WHERE active ORDER BY name");

    const servicios = await tx.query(
      `SELECT s.id, s.name, s.duration_minutes, p.amount_minor, p.currency
         FROM catalog.service s
         JOIN catalog.service_price p ON p.service_id = s.id
        WHERE s.active
          AND (p.valid_to IS NULL OR p.valid_to >= current_date)
          AND p.valid_from <= current_date
        ORDER BY s.name`,
    );

    const profesionales = await tx.query(
      "SELECT id, branch_id, full_name FROM scheduling.professional WHERE active ORDER BY full_name",
    );

    return {
      patient: paciente.rows[0] ?? null,
      branches: sucursales.rows,
      services: servicios.rows.map((row: { amount_minor: string }) => ({
        ...row,
        amountMinor: String(row.amount_minor),
      })),
      professionals: profesionales.rows.map(
        (row: { id: string; branch_id: string; full_name: string }) => ({
          id: row.id,
          name: row.full_name,
          branchId: row.branch_id,
        }),
      ),
    };
  });
}
