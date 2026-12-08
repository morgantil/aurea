-- 0022 — Lotes y vencimientos (INV-05).
--
-- Un lote es una entrada particular de stock con su propio vencimiento: dos compras del mismo
-- insumo pueden vencer en fechas distintas, y el saldo general de `inventory.stock` no alcanza
-- para saberlo. `remaining_qty` se mantiene igual que `inventory.stock.quantity`: un valor que se
-- actualiza en la misma transacción que cada movimiento, no se deriva con un `SUM` en cada
-- lectura — mismo criterio que ya usa el resto del módulo.

CREATE TABLE IF NOT EXISTS inventory.lot (
  tenant_id     uuid NOT NULL,
  id            uuid NOT NULL DEFAULT gen_random_uuid(),
  branch_id     uuid NOT NULL,
  product_id    uuid NOT NULL,
  code          text NOT NULL,
  received_qty  numeric(14,3) NOT NULL CHECK (received_qty > 0),
  remaining_qty numeric(14,3) NOT NULL CHECK (remaining_qty >= 0),
  expires_at    date NOT NULL,
  notice_days   integer NOT NULL DEFAULT 30 CHECK (notice_days >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT lot_code_unique UNIQUE (tenant_id, branch_id, product_id, code)
);

CREATE INDEX IF NOT EXISTS lot_product_idx
  ON inventory.lot (tenant_id, product_id, branch_id, expires_at);

-- qué lote movió cada entrada/salida, cuando se sabe (los movimientos sin lote siguen existiendo:
-- un insumo que no se gestiona por lote no tiene por qué empezar a tenerlo).
ALTER TABLE inventory.movement ADD COLUMN IF NOT EXISTS lot_id uuid;
CREATE INDEX IF NOT EXISTS movement_lot_idx ON inventory.movement (tenant_id, lot_id) WHERE lot_id IS NOT NULL;

ALTER TABLE inventory.lot ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.lot FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON inventory.lot;
CREATE POLICY tenant_isolation ON inventory.lot
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory.lot TO aurea_app;
GRANT SELECT ON inventory.lot TO aurea_ro;
