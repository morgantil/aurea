/**
 * Casos de uso de catálogo.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { record } from "@aurea/module-audit";
import {
  assertCategoryInput,
  assertPackageInput,
  assertServiceInput,
  type CategoryInput,
  closingDateFor,
  isAvailableInBranch,
  type PackageInput,
  type PriceRow,
  resolvePrice,
  type ServiceInput,
} from "../domain/catalog.ts";

const WHOLE_TENANT = "00000000-0000-0000-0000-000000000000";

export interface CatalogContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createService(
  context: CatalogContext,
  input: ServiceInput & { priceMinor?: bigint; currency?: string; branchId?: string },
): Promise<{ serviceId: string }> {
  assertServiceInput(input);

  return withTenantTx(context, async (tx) => {
    const serviceId = uuidv7();
    await tx.query(
      `INSERT INTO catalog.service (tenant_id, id, code, name, category_id, duration_minutes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        context.tenantId,
        serviceId,
        input.code,
        input.name.trim(),
        input.categoryId ?? null,
        input.durationMinutes,
        context.userId ?? null,
      ],
    );

    if (input.priceMinor !== undefined) {
      await tx.query(
        `INSERT INTO catalog.service_price
           (tenant_id, service_id, branch_id, amount_minor, currency, valid_from, created_by)
         VALUES ($1, $2, $3, $4, $5, current_date, $6)`,
        [
          context.tenantId,
          serviceId,
          input.branchId ?? WHOLE_TENANT,
          input.priceMinor,
          input.currency ?? "ARS",
          context.userId ?? null,
        ],
      );
    }

    await publishEvent(
      tx,
      createEvent({
        type: "catalog.service.created",
        tenantId: context.tenantId,
        payload: { serviceId, code: input.code, name: input.name },
      }),
    );

    return { serviceId };
  });
}

/**
 * Define un precio nuevo y cierra la versión vigente.
 *
 * Nunca se actualiza el importe de una fila existente: se cierra y se agrega. Si se editara, una
 * venta de ayer dejaría de poder explicarse.
 */
export async function setPrice(
  context: CatalogContext,
  input: {
    serviceId: string;
    amountMinor: bigint;
    currency?: string;
    branchId?: string;
    validFrom?: string;
  },
): Promise<{ priceId: string; closedPrevious: number }> {
  if (input.amountMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el precio no puede ser negativo");
  }
  const desde = input.validFrom ?? new Date().toISOString().slice(0, 10);
  const branchId = input.branchId ?? WHOLE_TENANT;

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, valid_from::text AS valid_from, amount_minor, currency
         FROM catalog.service_price
        WHERE service_id = $1 AND branch_id = $2 AND valid_to IS NULL`,
      [input.serviceId, branchId],
    );

    let cerradas = 0;
    let anterior: { amountMinor: string; currency: string; validFrom: string } | null = null;
    for (const fila of rows) {
      if (fila.valid_from >= desde) {
        throw new DomainError(
          "CONFLICT",
          "ya existe una versión de precio con vigencia desde esa fecha o posterior",
          { validFrom: fila.valid_from },
        );
      }
      await tx.query("UPDATE catalog.service_price SET valid_to = $2 WHERE id = $1", [
        fila.id,
        closingDateFor(desde),
      ]);
      anterior = {
        amountMinor: String(fila.amount_minor),
        currency: fila.currency,
        validFrom: fila.valid_from,
      };
      cerradas += 1;
    }

    const priceId = uuidv7();
    await tx.query(
      `INSERT INTO catalog.service_price
         (tenant_id, id, service_id, branch_id, amount_minor, currency, valid_from, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        context.tenantId,
        priceId,
        input.serviceId,
        branchId,
        input.amountMinor,
        input.currency ?? "ARS",
        desde,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "catalog.price.changed",
        tenantId: context.tenantId,
        payload: {
          serviceId: input.serviceId,
          branchId,
          amountMinor: input.amountMinor.toString(),
          validFrom: desde,
        },
      }),
    );

    await record(tx, context, {
      action: "catalog.price.changed",
      entityType: "catalog.service",
      entityId: input.serviceId,
      detail: {
        branchId,
        before: anterior,
        after: {
          amountMinor: input.amountMinor.toString(),
          currency: input.currency ?? "ARS",
          validFrom: desde,
        },
      },
    });

    return { priceId, closedPrevious: cerradas };
  });
}

/**
 * Lista de servicios con el precio vigente para la sucursal indicada.
 *
 * Con `branchId` real (no el comodín de negocio), además filtra disponibilidad (CAT-09): un
 * servicio con sucursales declaradas en `catalog.service_branch` que no incluyen esta sucursal
 * no aparece. Sin `branchId` (catálogo general, no el de una sucursal puntual) no se filtra nada.
 */
export async function listServices(
  context: CatalogContext,
  options: { branchId?: string; onDate?: string; includeInactive?: boolean } = {},
) {
  const branchId = options.branchId ?? WHOLE_TENANT;
  const onDate = options.onDate ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(context, async (tx) => {
    const { rows: servicios } = await tx.query(
      `SELECT id, code, name, category_id, duration_minutes, active
         FROM catalog.service
        WHERE ($1::boolean OR active)
        ORDER BY name`,
      [options.includeInactive ?? false],
    );

    const { rows: precios } = await tx.query(
      `SELECT service_id, branch_id, amount_minor, currency, valid_from::text AS valid_from, valid_to::text AS valid_to
         FROM catalog.service_price
        WHERE (valid_to IS NULL OR valid_to >= $1) AND valid_from <= $1`,
      [onDate],
    );

    const porServicio = new Map<string, PriceRow[]>();
    for (const precio of precios) {
      const lista = porServicio.get(precio.service_id) ?? [];
      lista.push({
        branchId: precio.branch_id,
        amountMinor: BigInt(precio.amount_minor),
        currency: precio.currency,
        validFrom: precio.valid_from,
        validTo: precio.valid_to,
      });
      porServicio.set(precio.service_id, lista);
    }

    const { rows: disponibilidad } = await tx.query(
      "SELECT service_id, branch_id FROM catalog.service_branch",
    );
    const sucursalesPorServicio = new Map<string, string[]>();
    for (const fila of disponibilidad) {
      const lista = sucursalesPorServicio.get(fila.service_id) ?? [];
      lista.push(fila.branch_id);
      sucursalesPorServicio.set(fila.service_id, lista);
    }

    const resultado = servicios
      .filter((servicio: { id: string }) => {
        if (!options.branchId) return true;
        return isAvailableInBranch(sucursalesPorServicio.get(servicio.id) ?? [], branchId);
      })
      .map((servicio: { id: string }) => {
        const preciosDelServicio = porServicio.get(servicio.id) ?? [];
        try {
          const resuelto = resolvePrice(preciosDelServicio, { branchId, onDate });
          return {
            ...servicio,
            price: {
              amountMinor: resuelto.amountMinor.toString(),
              currency: resuelto.currency,
              source: resuelto.source,
            },
          };
        } catch {
          return { ...servicio, price: null };
        }
      });
    return resultado;
  });
}

// ---------------------------------------------------------------- categorías (CAT-10)

export async function createCategory(
  context: CatalogContext,
  input: CategoryInput,
): Promise<{ categoryId: string }> {
  assertCategoryInput(input);
  return withTenantTx(context, async (tx) => {
    const categoryId = uuidv7();
    await tx.query(
      `INSERT INTO catalog.category (tenant_id, id, name, sort_order, created_by)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        context.tenantId,
        categoryId,
        input.name.trim(),
        input.sortOrder ?? 0,
        context.userId ?? null,
      ],
    );
    return { categoryId };
  });
}

export async function listCategories(context: CatalogContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, name, sort_order FROM catalog.category ORDER BY sort_order, name",
    );
    return rows;
  });
}

// ---------------------------------------------------------------- disponibilidad (CAT-09)

export async function enableServiceBranch(
  context: CatalogContext,
  input: { serviceId: string; branchId: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO catalog.service_branch (tenant_id, service_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, service_id, branch_id) DO NOTHING`,
      [context.tenantId, input.serviceId, input.branchId, context.userId ?? null],
    );
  });
}

export async function disableServiceBranch(
  context: CatalogContext,
  input: { serviceId: string; branchId: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query("DELETE FROM catalog.service_branch WHERE service_id = $1 AND branch_id = $2", [
      input.serviceId,
      input.branchId,
    ]);
  });
}

export async function listServiceBranches(
  context: CatalogContext,
  serviceId: string,
): Promise<string[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT branch_id FROM catalog.service_branch WHERE service_id = $1 ORDER BY branch_id",
      [serviceId],
    );
    return rows.map((row: { branch_id: string }) => row.branch_id);
  });
}

export async function createPackage(
  context: CatalogContext,
  input: PackageInput,
): Promise<{ packageId: string }> {
  assertPackageInput(input);

  return withTenantTx(context, async (tx) => {
    const packageId = uuidv7();
    await tx.query(
      `INSERT INTO catalog.package (tenant_id, id, code, name, price_minor, currency, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        context.tenantId,
        packageId,
        input.code,
        input.name,
        input.priceMinor,
        "ARS",
        context.userId ?? null,
      ],
    );

    for (const item of input.items) {
      await tx.query(
        `INSERT INTO catalog.package_item
           (tenant_id, package_id, service_id, product_id, quantity, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          context.tenantId,
          packageId,
          item.serviceId ?? null,
          item.productId ?? null,
          item.quantity,
          context.userId ?? null,
        ],
      );
    }

    await publishEvent(
      tx,
      createEvent({
        type: "catalog.package.created",
        tenantId: context.tenantId,
        payload: { packageId, code: input.code, priceMinor: input.priceMinor.toString() },
      }),
    );

    return { packageId };
  });
}

/** Devuelve el precio vigente de un servicio, o falla si no tiene. */
export async function priceFor(
  tx: Tx,
  tenantId: TenantId,
  input: { serviceId: string; branchId: string; onDate?: string },
) {
  const onDate = input.onDate ?? new Date().toISOString().slice(0, 10);
  const { rows } = await tx.query(
    `SELECT branch_id, amount_minor, currency, valid_from::text AS valid_from, valid_to::text AS valid_to
       FROM catalog.service_price
      WHERE service_id = $1 AND (valid_to IS NULL OR valid_to >= $2) AND valid_from <= $2`,
    [input.serviceId, onDate],
  );
  const precios: PriceRow[] = rows.map(
    (row: {
      branch_id: string;
      amount_minor: string;
      currency: string;
      valid_from: string;
      valid_to: string | null;
    }) => ({
      branchId: row.branch_id,
      amountMinor: BigInt(row.amount_minor),
      currency: row.currency,
      validFrom: row.valid_from,
      validTo: row.valid_to,
    }),
  );
  void tenantId;
  return resolvePrice(precios, { branchId: input.branchId, onDate });
}
