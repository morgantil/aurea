/**
 * Casos de uso de catálogo.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import {
  type AdjustmentInput,
  applyAdjustment,
  assertAdjustmentInput,
  type CurrencyCode,
  createEvent,
  DomainError,
  type RoundingMode,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { record } from "@aurea/module-audit";
import {
  assertCategoryInput,
  assertPackageInput,
  assertServiceCostsInput,
  assertServiceEditInput,
  assertServiceInput,
  type CategoryInput,
  closingDateFor,
  isAvailableInBranch,
  type PackageInput,
  type PriceRow,
  resolvePrice,
  type ServiceCostsInput,
  type ServiceEditInput,
  type ServiceInput,
} from "../domain/catalog.ts";

const WHOLE_TENANT = "00000000-0000-0000-0000-000000000000";

export interface CatalogContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createService(
  context: CatalogContext,
  input: ServiceInput &
    ServiceCostsInput & { priceMinor?: bigint; currency?: string; branchId?: string },
): Promise<{ serviceId: string }> {
  assertServiceInput(input);
  assertServiceCostsInput(input);

  return withTenantTx(context, async (tx) => {
    const serviceId = uuidv7();
    await tx.query(
      `INSERT INTO catalog.service
         (tenant_id, id, code, name, category_id, duration_minutes, created_by,
          cost_professional_fixed_minor, cost_professional_percent,
          commission_fixed_minor, commission_percent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        context.tenantId,
        serviceId,
        input.code,
        input.name.trim(),
        input.categoryId ?? null,
        input.durationMinutes,
        context.userId ?? null,
        input.costProfessionalFixedMinor ?? 0n,
        input.costProfessionalPercent ?? 0,
        input.commissionFixedMinor ?? 0n,
        input.commissionPercent ?? 0,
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
 * Actualiza los cuatro campos de "Costos y comisiones" de un procedimiento (HU-130, CAT-07).
 *
 * A diferencia del precio, estos campos no se versionan: se pisan, igual que en SIAP (el
 * formulario de edición del procedimiento los muestra como un único valor vigente, sin
 * historial).
 */
export async function updateServiceCosts(
  context: CatalogContext,
  input: { serviceId: string } & ServiceCostsInput,
): Promise<void> {
  assertServiceCostsInput(input);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT cost_professional_fixed_minor, cost_professional_percent,
              commission_fixed_minor, commission_percent
         FROM catalog.service
        WHERE id = $1`,
      [input.serviceId],
    );
    const anterior = rows[0];
    if (!anterior) {
      throw new DomainError("NOT_FOUND", "el procedimiento no existe", {
        serviceId: input.serviceId,
      });
    }

    const nuevo = {
      costProfessionalFixedMinor:
        input.costProfessionalFixedMinor ?? BigInt(anterior.cost_professional_fixed_minor),
      costProfessionalPercent:
        input.costProfessionalPercent ?? Number(anterior.cost_professional_percent),
      commissionFixedMinor: input.commissionFixedMinor ?? BigInt(anterior.commission_fixed_minor),
      commissionPercent: input.commissionPercent ?? Number(anterior.commission_percent),
    };

    await tx.query(
      `UPDATE catalog.service
          SET cost_professional_fixed_minor = $2,
              cost_professional_percent = $3,
              commission_fixed_minor = $4,
              commission_percent = $5,
              updated_by = $6,
              updated_at = now(),
              version = version + 1
        WHERE id = $1`,
      [
        input.serviceId,
        nuevo.costProfessionalFixedMinor,
        nuevo.costProfessionalPercent,
        nuevo.commissionFixedMinor,
        nuevo.commissionPercent,
        context.userId ?? null,
      ],
    );

    await record(tx, context, {
      action: "catalog.service.costs.changed",
      entityType: "catalog.service",
      entityId: input.serviceId,
      detail: {
        before: {
          costProfessionalFixedMinor: String(anterior.cost_professional_fixed_minor),
          costProfessionalPercent: Number(anterior.cost_professional_percent),
          commissionFixedMinor: String(anterior.commission_fixed_minor),
          commissionPercent: Number(anterior.commission_percent),
        },
        after: {
          costProfessionalFixedMinor: nuevo.costProfessionalFixedMinor.toString(),
          costProfessionalPercent: nuevo.costProfessionalPercent,
          commissionFixedMinor: nuevo.commissionFixedMinor.toString(),
          commissionPercent: nuevo.commissionPercent,
        },
      },
    });
  });
}

/**
 * Edita los datos generales de un procedimiento (HU-150): nombre, duración y categoría. El código
 * no se edita (identifica al servicio en integraciones y reportes) y precio, costos y sucursales
 * tienen su propia pantalla — no se duplican acá.
 */
export async function updateService(
  context: CatalogContext,
  input: { serviceId: string } & ServiceEditInput,
): Promise<{ serviceId: string }> {
  assertServiceEditInput(input);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT name, duration_minutes, category_id FROM catalog.service WHERE id = $1`,
      [input.serviceId],
    );
    const anterior = rows[0];
    if (!anterior) {
      throw new DomainError("NOT_FOUND", "el procedimiento no existe", {
        serviceId: input.serviceId,
      });
    }

    const nuevo = {
      name: input.name !== undefined ? input.name.trim() : anterior.name,
      durationMinutes: input.durationMinutes ?? anterior.duration_minutes,
      categoryId: input.categoryId !== undefined ? input.categoryId : anterior.category_id,
    };

    await tx.query(
      `UPDATE catalog.service
          SET name = $2, duration_minutes = $3, category_id = $4,
              updated_by = $5, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [
        input.serviceId,
        nuevo.name,
        nuevo.durationMinutes,
        nuevo.categoryId ?? null,
        context.userId ?? null,
      ],
    );

    await record(tx, context, {
      action: "catalog.service.updated",
      entityType: "catalog.service",
      entityId: input.serviceId,
      detail: {
        before: {
          name: anterior.name,
          durationMinutes: anterior.duration_minutes,
          categoryId: anterior.category_id,
        },
        after: nuevo,
      },
    });

    return { serviceId: input.serviceId };
  });
}

/**
 * Da de baja o reactiva un procedimiento (HU-150): la baja no borra nada, solo deja de ofrecerlo
 * — igual criterio que `listServices` (filtra por `active` salvo `includeInactive`) y que
 * `scheduling.changeProfessionalStatus`. A diferencia de un profesional, dar de baja un servicio
 * no desvincula turnos ya agendados: el turno ya tiene su propio precio y detalle resueltos, no
 * depende de que el servicio siga activo en el catálogo.
 */
export async function changeServiceStatus(
  context: CatalogContext,
  serviceId: string,
  active: boolean,
): Promise<{ serviceId: string; active: boolean }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "UPDATE catalog.service SET active = $2, updated_by = $3, updated_at = now(), version = version + 1 WHERE id = $1 RETURNING active",
      [serviceId, active, context.userId ?? null],
    );
    if (!rows[0]) {
      throw new DomainError("NOT_FOUND", "el procedimiento no existe", { serviceId });
    }

    await record(tx, context, {
      action: "catalog.service.status.changed",
      entityType: "catalog.service",
      entityId: serviceId,
      detail: { active },
    });

    return { serviceId, active };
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
      `SELECT id, code, name, category_id, duration_minutes, active,
              cost_professional_fixed_minor, cost_professional_percent,
              commission_fixed_minor, commission_percent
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
      .map(
        (servicio: {
          id: string;
          cost_professional_fixed_minor: string;
          cost_professional_percent: string;
          commission_fixed_minor: string;
          commission_percent: string;
        }) => {
          const costs = {
            costProfessionalFixedMinor: String(servicio.cost_professional_fixed_minor),
            costProfessionalPercent: Number(servicio.cost_professional_percent),
            commissionFixedMinor: String(servicio.commission_fixed_minor),
            commissionPercent: Number(servicio.commission_percent),
          };
          const preciosDelServicio = porServicio.get(servicio.id) ?? [];
          try {
            const resuelto = resolvePrice(preciosDelServicio, { branchId, onDate });
            return {
              ...servicio,
              costs,
              price: {
                amountMinor: resuelto.amountMinor.toString(),
                currency: resuelto.currency,
                source: resuelto.source,
              },
            };
          } catch {
            return { ...servicio, costs, price: null };
          }
        },
      );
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
      `INSERT INTO catalog.package
         (tenant_id, id, code, name, price_minor, currency, valid_from, valid_to, detail, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, current_date), $8, $9, $10)`,
      [
        context.tenantId,
        packageId,
        input.code,
        input.name,
        input.priceMinor,
        "ARS",
        input.validFrom ?? null,
        input.validTo ?? null,
        input.detail ?? null,
        context.userId ?? null,
      ],
    );

    await insertPackageItems(tx, context, packageId, input.items);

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

async function insertPackageItems(
  tx: Tx,
  context: CatalogContext,
  packageId: string,
  items: PackageInput["items"],
): Promise<void> {
  for (const item of items) {
    await tx.query(
      `INSERT INTO catalog.package_item
         (tenant_id, package_id, service_id, product_id, quantity, unit_price_minor, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        context.tenantId,
        packageId,
        item.serviceId ?? null,
        item.productId ?? null,
        item.quantity,
        item.unitPriceMinor ?? 0n,
        context.userId ?? null,
      ],
    );
  }
}

/**
 * Lista de paquetes (CAT-03): nombre, vigencia, cantidad de ítems y precio cerrado.
 * El precio es el del paquete (`price_minor`), nunca la suma de sus ítems — mismo criterio que
 * SIAP, donde un protocolo es un presupuesto no editable.
 */
export async function listPackages(context: CatalogContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT p.id, p.code, p.name, p.price_minor, p.currency,
              p.valid_from::text AS valid_from, p.valid_to::text AS valid_to, p.active,
              COUNT(pi.id)::int AS items_count
         FROM catalog.package p
         LEFT JOIN catalog.package_item pi ON pi.package_id = p.id
        GROUP BY p.id, p.code, p.name, p.price_minor, p.currency, p.valid_from, p.valid_to, p.active
        ORDER BY p.name`,
    );
    return rows.map(
      (row: {
        id: string;
        code: string;
        name: string;
        price_minor: string;
        currency: string;
        valid_from: string;
        valid_to: string | null;
        active: boolean;
        items_count: number;
      }) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        validFrom: row.valid_from,
        validTo: row.valid_to,
        active: row.active,
        itemsCount: row.items_count,
        price: { amountMinor: row.price_minor, currency: row.currency },
      }),
    );
  });
}

/**
 * Detalle de un paquete (CAT-03): igual que el listado, más el detalle de texto libre y cada
 * ítem con su tipo (servicio/producto), el nombre resuelto y su valor unitario.
 */
export async function getPackage(context: CatalogContext, packageId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows: paquetes } = await tx.query(
      `SELECT id, code, name, price_minor, currency,
              valid_from::text AS valid_from, valid_to::text AS valid_to, active, detail
         FROM catalog.package
        WHERE id = $1`,
      [packageId],
    );
    const paquete = paquetes[0];
    if (!paquete) {
      throw new DomainError("NOT_FOUND", "el paquete no existe", { packageId });
    }

    const { rows: items } = await tx.query(
      `SELECT pi.id, pi.service_id, pi.product_id, pi.quantity, pi.unit_price_minor,
              COALESCE(s.name, pr.name) AS concept_name
         FROM catalog.package_item pi
         LEFT JOIN catalog.service s ON s.id = pi.service_id
         LEFT JOIN inventory.product pr ON pr.id = pi.product_id
        WHERE pi.package_id = $1
        ORDER BY pi.created_at`,
      [packageId],
    );

    return {
      id: paquete.id,
      code: paquete.code,
      name: paquete.name,
      validFrom: paquete.valid_from,
      validTo: paquete.valid_to,
      active: paquete.active,
      detail: paquete.detail,
      price: { amountMinor: paquete.price_minor, currency: paquete.currency },
      items: items.map(
        (item: {
          id: string;
          service_id: string | null;
          product_id: string | null;
          quantity: number;
          unit_price_minor: string;
          concept_name: string | null;
        }) => ({
          id: item.id,
          type: item.service_id ? "service" : "product",
          conceptId: item.service_id ?? item.product_id,
          conceptName: item.concept_name,
          quantity: item.quantity,
          unitPrice: { amountMinor: item.unit_price_minor, currency: paquete.currency },
        }),
      ),
    };
  });
}

/**
 * Edita un paquete (CAT-03): reemplaza nombre, precio, vigencia, detalle y la lista completa de
 * ítems en una sola transacción. Mismo criterio que la pantalla de SIAP: no se edita ítem por
 * ítem, se reemplaza la tabla entera al guardar.
 */
export async function updatePackage(
  context: CatalogContext,
  packageId: string,
  input: Omit<PackageInput, "code">,
): Promise<void> {
  assertPackageInput({ ...input, code: "sin-cambios" });

  await withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE catalog.package
          SET name = $2, price_minor = $3, valid_from = COALESCE($4, valid_from),
              valid_to = $5, detail = $6, updated_at = now()
        WHERE id = $1`,
      [
        packageId,
        input.name,
        input.priceMinor,
        input.validFrom ?? null,
        input.validTo ?? null,
        input.detail ?? null,
      ],
    );
    if (!rowCount) {
      throw new DomainError("NOT_FOUND", "el paquete no existe", { packageId });
    }

    await tx.query("DELETE FROM catalog.package_item WHERE package_id = $1", [packageId]);
    await insertPackageItems(tx, context, packageId, input.items);

    await publishEvent(
      tx,
      createEvent({
        type: "catalog.package.updated",
        tenantId: context.tenantId,
        payload: { packageId, priceMinor: input.priceMinor.toString() },
      }),
    );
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

// ---------------------------------------------------------------- actualización masiva (CAT-06)

export interface PriceUpdateFilters {
  categoryId?: string;
  branchId?: string;
}

interface AffectedServicePrice {
  serviceId: string;
  serviceName: string;
  categoryName: string | null;
  branchId: string;
  amountMinor: bigint;
  currency: string;
}

/**
 * Precios vigentes afectados por el filtro. Excluye los que ya tienen `valid_from` igual o
 * posterior a `desde`: igual que `setPrice`, no se puede cerrar una versión el mismo día (o un
 * día posterior) en que empieza a regir — sería cerrarla antes de que empiece. Un precio recién
 * creado hoy no es elegible para un ajuste masivo hoy mismo; mañana sí.
 */
async function affectedServicePrices(
  tx: Tx,
  filters: PriceUpdateFilters,
  desde: string,
): Promise<AffectedServicePrice[]> {
  const { rows } = await tx.query(
    `SELECT sp.service_id, s.name AS service_name, c.name AS category_name,
            sp.branch_id, sp.amount_minor, sp.currency
       FROM catalog.service_price sp
       JOIN catalog.service s ON s.id = sp.service_id
       LEFT JOIN catalog.category c ON c.id = s.category_id
      WHERE sp.valid_to IS NULL
        AND sp.valid_from < $3
        AND ($1::uuid IS NULL OR s.category_id = $1)
        AND ($2::uuid IS NULL OR sp.branch_id = $2)
      ORDER BY s.name, sp.branch_id`,
    [filters.categoryId ?? null, filters.branchId ?? null, desde],
  );
  return rows.map(
    (row: {
      service_id: string;
      service_name: string;
      category_name: string | null;
      branch_id: string;
      amount_minor: string;
      currency: string;
    }) => ({
      serviceId: row.service_id,
      serviceName: row.service_name,
      categoryName: row.category_name,
      branchId: row.branch_id,
      amountMinor: BigInt(row.amount_minor),
      currency: row.currency,
    }),
  );
}

export interface PriceUpdateRow {
  serviceId: string;
  serviceName: string;
  categoryName: string | null;
  branchId: string;
  currentAmountMinor: string;
  newAmountMinor: string;
  currency: string;
}

export interface PriceUpdatePreview {
  rows: PriceUpdateRow[];
  totalCurrentMinor: string;
  totalNewMinor: string;
}

/** Vista previa de un ajuste masivo de precios de servicios (CAT-06): no escribe nada. */
export async function previewPriceUpdate(
  context: CatalogContext,
  filters: PriceUpdateFilters,
  adjustment: AdjustmentInput,
  rounding: RoundingMode,
): Promise<PriceUpdatePreview> {
  assertAdjustmentInput(adjustment);
  const desde = new Date().toISOString().slice(0, 10);
  return withTenantTx(context, async (tx) => {
    const afectados = await affectedServicePrices(tx, filters, desde);
    let totalActual = 0n;
    let totalNuevo = 0n;
    const rows = afectados.map((fila) => {
      const nuevo = applyAdjustment(
        fila.amountMinor,
        adjustment,
        rounding,
        fila.currency as CurrencyCode,
      );
      totalActual += fila.amountMinor;
      totalNuevo += nuevo;
      return {
        serviceId: fila.serviceId,
        serviceName: fila.serviceName,
        categoryName: fila.categoryName,
        branchId: fila.branchId,
        currentAmountMinor: fila.amountMinor.toString(),
        newAmountMinor: nuevo.toString(),
        currency: fila.currency,
      };
    });
    return {
      rows,
      totalCurrentMinor: totalActual.toString(),
      totalNewMinor: totalNuevo.toString(),
    };
  });
}

/**
 * Aplica un ajuste masivo de precios de servicios (CAT-06): recalcula sobre el estado actual (no
 * sobre una instantánea previa de la vista previa) y versiona cada precio afectado igual que
 * `setPrice` — cierra la versión vigente y abre una nueva, misma fecha para todo el lote.
 */
export async function applyPriceUpdate(
  context: CatalogContext,
  filters: PriceUpdateFilters,
  adjustment: AdjustmentInput,
  rounding: RoundingMode,
): Promise<{ updated: number }> {
  assertAdjustmentInput(adjustment);
  const desde = new Date().toISOString().slice(0, 10);

  return withTenantTx(context, async (tx) => {
    const afectados = await affectedServicePrices(tx, filters, desde);

    for (const fila of afectados) {
      const nuevo = applyAdjustment(
        fila.amountMinor,
        adjustment,
        rounding,
        fila.currency as CurrencyCode,
      );
      await tx.query(
        `UPDATE catalog.service_price SET valid_to = $2
          WHERE service_id = $1 AND branch_id = $3 AND valid_to IS NULL`,
        [fila.serviceId, closingDateFor(desde), fila.branchId],
      );
      await tx.query(
        `INSERT INTO catalog.service_price
           (tenant_id, id, service_id, branch_id, amount_minor, currency, valid_from, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          context.tenantId,
          uuidv7(),
          fila.serviceId,
          fila.branchId,
          nuevo,
          fila.currency,
          desde,
          context.userId ?? null,
        ],
      );
    }

    if (afectados.length > 0) {
      const ajusteSerializable =
        adjustment.kind === "fixed"
          ? { kind: adjustment.kind, amountMinor: adjustment.amountMinor.toString() }
          : adjustment;
      await publishEvent(
        tx,
        createEvent({
          type: "catalog.price.bulk-updated",
          tenantId: context.tenantId,
          payload: { count: afectados.length, filters, adjustment: ajusteSerializable, rounding },
        }),
      );
      await record(tx, context, {
        action: "catalog.price.bulk-updated",
        entityType: "catalog.service",
        entityId: WHOLE_TENANT,
        detail: { count: afectados.length, filters, adjustment: ajusteSerializable, rounding },
      });
    }

    return { updated: afectados.length };
  });
}
