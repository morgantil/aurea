/**
 * Consumo configurado por tratamiento.
 *
 * Qué insumos descuenta un servicio al atenderse. Se lista junto con el nombre del producto para
 * que la pantalla no tenga que cruzar dos listados.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError } from "@aurea/kernel";
import type { InventoryContext } from "./inventory.ts";

export async function listServiceConsumption(context: InventoryContext, serviceId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT c.product_id, p.name, p.unit, c.quantity::text AS quantity
         FROM inventory.service_consumption c
         JOIN inventory.product p ON p.tenant_id = c.tenant_id AND p.id = c.product_id
        WHERE c.service_id = $1
        ORDER BY p.name`,
      [serviceId],
    );
    return { items: rows };
  });
}

/**
 * Quita un insumo de la receta de un tratamiento.
 *
 * No se puede dejar la receta vacía si el tratamiento ya descontó stock en turnos atendidos: en ese
 * caso se corrige la cantidad a cero, que deja el rastro del cambio. Quitar y volver a cargar el
 * mismo insumo perdería el historial.
 */
export async function removeServiceConsumption(
  context: InventoryContext,
  serviceId: string,
  productId: string,
): Promise<{ serviceId: string; productId: string; removed: true }> {
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      "DELETE FROM inventory.service_consumption WHERE service_id = $1 AND product_id = $2",
      [serviceId, productId],
    );
    if ((rowCount ?? 0) === 0) {
      throw new DomainError("NOT_FOUND", "ese insumo no está en la receta del tratamiento", {
        serviceId,
        productId,
      });
    }
    return { serviceId, productId, removed: true as const };
  });
}
