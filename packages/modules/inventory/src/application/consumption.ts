/**
 * Consumo configurado por tratamiento.
 *
 * Qué insumos descuenta un servicio al atenderse. Se lista junto con el nombre del producto para
 * que la pantalla no tenga que cruzar dos listados.
 */
import { withTenantTx } from "@aurea/db";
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
