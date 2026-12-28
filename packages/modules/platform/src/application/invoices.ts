/**
 * Facturas de la plataforma hacia cada centro.
 *
 * El importe sale del plan del negocio, nunca de un valor escrito a mano. El número se toma de una
 * secuencia de PostgreSQL para que dos emisiones simultáneas no se pisen, y la tabla rechaza una
 * segunda factura del mismo centro y período.
 */
import { withPlatformTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";

export interface FacturaSaaS {
  id: string;
  tenantId: string;
  tenantName: string;
  number: string;
  periodStart: string;
  periodEnd: string;
  amountMinor: string;
  currency: string;
  status: string;
  issuedAt: string;
  paidAt: string | null;
}

/** Primer y último día del mes de una fecha `YYYY-MM-DD` (o del mes actual). */
export function periodoDe(mes?: string): { inicio: string; fin: string } {
  const base = mes ? new Date(`${mes}-01T00:00:00Z`) : new Date();
  const anio = base.getUTCFullYear();
  const numeroMes = base.getUTCMonth();
  const inicio = new Date(Date.UTC(anio, numeroMes, 1));
  const fin = new Date(Date.UTC(anio, numeroMes + 1, 0));
  return { inicio: inicio.toISOString().slice(0, 10), fin: fin.toISOString().slice(0, 10) };
}

export async function listarFacturas(): Promise<{ facturas: FacturaSaaS[] }> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT f.id, f.tenant_id, t.name AS tenant_name, f.number,
              f.period_start, f.period_end, f.amount_minor::text AS amount_minor, f.currency,
              f.status, f.issued_at, f.paid_at
         FROM platform.invoice f
         JOIN platform.tenant t ON t.id = f.tenant_id
        ORDER BY f.period_start DESC, f.number DESC
        LIMIT 200`,
    );
    return {
      facturas: rows.map((fila) => ({
        id: fila.id,
        tenantId: fila.tenant_id,
        tenantName: fila.tenant_name,
        number: fila.number,
        // la columna es `date`: el driver la devuelve como Date y hay que serializarla en ISO
        periodStart: new Date(fila.period_start).toISOString().slice(0, 10),
        periodEnd: new Date(fila.period_end).toISOString().slice(0, 10),
        amountMinor: String(fila.amount_minor),
        currency: fila.currency,
        status: fila.status,
        issuedAt: fila.issued_at,
        paidAt: fila.paid_at,
      })),
    };
  });
}

/**
 * Emite las facturas del período para todos los centros activos con plan.
 *
 * Omite los que ya tienen factura de ese período y devuelve cuántas emitió. Un centro sin plan se
 * saltea y se informa: no se puede facturar lo que no tiene precio.
 */
export async function emitirFacturasDelPeriodo(
  mes?: string,
): Promise<{ emitidas: number; omitidas: number; sinPlan: number; totalMinor: string }> {
  const { inicio, fin } = periodoDe(mes);

  return withPlatformTx(async (tx) => {
    // la secuencia vive en la migración 0032: el rol de plataforma no puede crear objetos

    const { rows } = await tx.query(
      `SELECT t.id, p.price_minor::bigint AS precio, p.currency
         FROM platform.tenant t
         LEFT JOIN platform.plan p ON p.id = t.plan_id AND p.active
        WHERE t.status = 'active'`,
    );

    let emitidas = 0;
    let omitidas = 0;
    let sinPlan = 0;
    let total = 0n;

    for (const fila of rows) {
      if (fila.precio === null || fila.precio === undefined) {
        sinPlan += 1;
        continue;
      }
      const precio = BigInt(fila.precio);
      if (precio <= 0n) {
        sinPlan += 1;
        continue;
      }

      const yaExiste = await tx.query(
        "SELECT 1 FROM platform.invoice WHERE tenant_id = $1 AND period_start = $2",
        [fila.id, inicio],
      );
      if ((yaExiste.rowCount ?? 0) > 0) {
        omitidas += 1;
        continue;
      }

      const numero = await tx.query("SELECT nextval('platform.invoice_number_seq')::text AS n");
      const correlativo = String(numero.rows[0].n).padStart(6, "0");

      await tx.query(
        `INSERT INTO platform.invoice
           (id, tenant_id, number, period_start, period_end, amount_minor, currency, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'issued')`,
        [
          uuidv7(),
          fila.id,
          `A-${correlativo}`,
          inicio,
          fin,
          precio.toString(),
          // `fila.currency` viene de `platform.plan` (NOT NULL): si llegamos acá, `fila.precio`
          // ya descartó el caso sin plan (LEFT JOIN), así que la moneda siempre está (HU-149: sin
          // fallback a un literal).
          fila.currency,
        ],
      );
      emitidas += 1;
      total += precio;
    }

    return { emitidas, omitidas, sinPlan, totalMinor: total.toString() };
  });
}

/** Marca una factura como pagada o la anula con motivo. */
export async function cambiarEstadoFactura(
  facturaId: string,
  accion: "pagar" | "anular",
  motivo?: string,
): Promise<{ id: string; status: string }> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query("SELECT status FROM platform.invoice WHERE id = $1", [
      facturaId,
    ]);
    const estado = rows[0]?.status as string | undefined;
    if (!estado) throw new DomainError("NOT_FOUND", "la factura no existe", { facturaId });
    if (estado !== "issued") {
      throw new DomainError(
        "PRECONDITION_FAILED",
        `la factura está ${estado === "paid" ? "pagada" : "anulada"}: no se puede volver a cambiar`,
      );
    }

    if (accion === "pagar") {
      await tx.query("UPDATE platform.invoice SET status = 'paid', paid_at = now() WHERE id = $1", [
        facturaId,
      ]);
      return { id: facturaId, status: "paid" };
    }

    const razon = motivo?.trim() ?? "";
    if (razon.length < 5) {
      throw new DomainError("VALIDATION_FAILED", "anular una factura necesita un motivo");
    }
    await tx.query(
      "UPDATE platform.invoice SET status = 'void', voided_at = now(), void_reason = $2 WHERE id = $1",
      [facturaId, razon],
    );
    return { id: facturaId, status: "void" };
  });
}
