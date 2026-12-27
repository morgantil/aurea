/**
 * Comprobante fiscal por venta (COB-08/COB-09, HU-120).
 *
 * Puerto propio de `finance`, no el scaffold genérico de `integrations` (`issueFiscal`) — mismo
 * criterio que ya separó a `payments` para Mercado Pago: nunca se extiende el scaffold genérico
 * para una integración real, se le construye su propio módulo. `FakeFiscalProvider` hoy; el
 * adaptador real de AFIP cuando haya CUIT y certificado reales (bloqueado, ver `pendientes.md`).
 */
import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { patientTaxId } from "@aurea/module-crm";
import { canIssueInvoice, fiscalConfigForBranch } from "@aurea/module-org";

export interface FiscalPort {
  issueInvoice(input: {
    totalMinor: bigint;
    currency: string;
    customerTaxId: string;
    concept: string;
    reference: string;
  }): Promise<{ number: string; cae: string }>;
}

/** Adaptador simulado: devuelve número y CAE ficticios, nunca llama a nada real. */
export class FakeFiscalProvider implements FiscalPort {
  public readonly issued: { reference: string; totalMinor: bigint; number: string }[] = [];
  private seq = 0;

  async issueInvoice(input: {
    totalMinor: bigint;
    currency: string;
    customerTaxId: string;
    concept: string;
    reference: string;
  }): Promise<{ number: string; cae: string }> {
    const numero = String(++this.seq).padStart(8, "0");
    this.issued.push({ reference: input.reference, totalMinor: input.totalMinor, number: numero });
    return { number: numero, cae: `CAE-${numero}` };
  }
}

let fiscalPort: FiscalPort = new FakeFiscalProvider();

/** Reemplaza el adaptador (pruebas, o el real de AFIP el día que exista). */
export function setFiscalPort(port: FiscalPort): void {
  fiscalPort = port;
}

export interface FiscalInvoiceContext {
  tenantId: TenantId;
  userId?: UserId;
}

/**
 * Emite el comprobante de una venta (COB-09). Acción explícita, no automática: decidir cuándo
 * facturar (¿al cobrar? ¿al convertir?) es una decisión de producto que nadie pidió todavía.
 */
export async function issueFiscalInvoice(context: FiscalInvoiceContext, saleId: string) {
  const venta = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT patient_id, branch_id, total_minor, currency FROM sales.sale WHERE id = $1",
      [saleId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });

    const existente = await tx.query(
      "SELECT id, provider_number, cae FROM finance.fiscal_invoice WHERE sale_id = $1",
      [saleId],
    );
    return { ...fila, yaEmitido: existente.rows[0] };
  });

  if (venta.yaEmitido) {
    throw new DomainError("CONFLICT", "la venta ya tiene un comprobante emitido", {
      saleId,
      number: venta.yaEmitido.provider_number,
    });
  }

  const config = await fiscalConfigForBranch(context, venta.branch_id);
  if (!canIssueInvoice(config.certificateStatus)) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "sin certificado fiscal vigente no se puede emitir el comprobante",
      { legalEntityId: config.legalEntityId, certificateStatus: config.certificateStatus },
    );
  }

  const taxId = await patientTaxId(context, venta.patient_id);
  const totalMinor = BigInt(venta.total_minor);

  let emitido: { number: string; cae: string };
  try {
    emitido = await fiscalPort.issueInvoice({
      totalMinor,
      currency: venta.currency,
      customerTaxId: taxId ?? "",
      concept: `Venta ${saleId}`,
      reference: saleId,
    });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    await withTenantTx(context, async (tx) => {
      await tx.query(
        `INSERT INTO finance.fiscal_invoice_attempt
           (tenant_id, id, sale_id, branch_id, legal_entity_id, attempts, last_error, created_by)
         VALUES ($1,$2,$3,$4,$5,1,$6,$7)
         ON CONFLICT (tenant_id, sale_id) DO UPDATE SET
           attempts = finance.fiscal_invoice_attempt.attempts + 1,
           last_error = EXCLUDED.last_error,
           updated_at = now()`,
        [
          context.tenantId,
          uuidv7(),
          saleId,
          venta.branch_id,
          config.legalEntityId,
          lastError,
          context.userId ?? null,
        ],
      );
      await publishEvent(
        tx,
        createEvent({
          type: "finance.fiscal_invoice.rejected",
          tenantId: context.tenantId,
          payload: { saleId, lastError },
        }),
      );
    });
    throw new DomainError("PROVIDER_REJECTED", "el proveedor fiscal rechazó la emisión", {
      saleId,
      lastError,
    });
  }

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO finance.fiscal_invoice
         (tenant_id, id, sale_id, branch_id, legal_entity_id, provider_number, cae, total_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        id,
        saleId,
        venta.branch_id,
        config.legalEntityId,
        emitido.number,
        emitido.cae,
        totalMinor,
        context.userId ?? null,
      ],
    );

    await tx.query(
      "DELETE FROM finance.fiscal_invoice_attempt WHERE tenant_id = $1 AND sale_id = $2",
      [context.tenantId, saleId],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "finance.fiscal_invoice.issued",
        tenantId: context.tenantId,
        payload: { saleId, fiscalInvoiceId: id, number: emitido.number },
      }),
    );

    return {
      fiscalInvoiceId: id,
      saleId,
      number: emitido.number,
      cae: emitido.cae,
      totalMinor: totalMinor.toString(),
    };
  });
}

/**
 * Estado visible del comprobante fiscal de una venta (COB-10): `issued` si ya se emitió,
 * `rejected` si hay un intento pendiente de reintentar, `none` si nunca se intentó.
 */
export async function fiscalInvoiceStatus(context: FiscalInvoiceContext, saleId: string) {
  return withTenantTx(context, async (tx) => {
    const emitido = await tx.query(
      `SELECT id AS fiscal_invoice_id, provider_number AS number, cae,
              total_minor::text AS total_minor, issued_at
         FROM finance.fiscal_invoice WHERE sale_id = $1`,
      [saleId],
    );
    if (emitido.rows[0]) {
      return { status: "issued" as const, ...emitido.rows[0] };
    }

    const rechazado = await tx.query(
      "SELECT attempts, last_error, updated_at FROM finance.fiscal_invoice_attempt WHERE sale_id = $1",
      [saleId],
    );
    if (rechazado.rows[0]) {
      return {
        status: "rejected" as const,
        attempts: rechazado.rows[0].attempts as number,
        lastError: rechazado.rows[0].last_error as string,
        updatedAt: rechazado.rows[0].updated_at,
      };
    }

    return { status: "none" as const };
  });
}

export async function getFiscalInvoiceForSale(context: FiscalInvoiceContext, saleId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, sale_id, branch_id, legal_entity_id, provider_number, cae,
              total_minor::text AS total_minor, issued_at
         FROM finance.fiscal_invoice WHERE sale_id = $1`,
      [saleId],
    );
    return rows[0] ?? null;
  });
}

/** Comprobantes del cliente (COB-09: "consultable desde su cuenta"). */
export async function listFiscalInvoicesForPatient(
  context: FiscalInvoiceContext,
  patientId: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT fi.id, fi.sale_id, fi.provider_number, fi.cae,
              fi.total_minor::text AS total_minor, fi.issued_at
         FROM finance.fiscal_invoice fi
         JOIN sales.sale s ON s.tenant_id = fi.tenant_id AND s.id = fi.sale_id
        WHERE s.patient_id = $1
        ORDER BY fi.issued_at DESC`,
      [patientId],
    );
    return rows;
  });
}
