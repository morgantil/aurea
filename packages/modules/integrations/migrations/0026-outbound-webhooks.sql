-- 0026 — Webhooks salientes (INT-02, HU-077).
--
-- Suscripción a eventos del negocio: cada negocio puede pedir que se le avise, por HTTP, cuando
-- ocurre un tipo de evento del outbox que ya existe (`events.outbox_event`) — no se inventa una
-- segunda lista de eventos, es la misma que ya publica todo el sistema.

CREATE TABLE IF NOT EXISTS integration.webhook_subscription (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  url          text        NOT NULL,
  secret       text        NOT NULL,
  event_types  jsonb       NOT NULL,
  active       boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS integration.webhook_delivery (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  subscription_id  uuid        NOT NULL,
  event_type       text        NOT NULL,
  event_id         text        NOT NULL,
  payload          jsonb       NOT NULL,
  status           text        NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts         integer     NOT NULL DEFAULT 0,
  -- null cuando ya no hay más intentos programados (entrega `delivered` o `failed`)
  next_attempt_at  timestamptz DEFAULT now(),
  last_error       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  delivered_at     timestamptz,
  version          integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  -- la misma suscripción no recibe dos entregas del mismo evento, aunque el fan-out se repita
  CONSTRAINT webhook_delivery_unique UNIQUE (tenant_id, subscription_id, event_id)
);

CREATE INDEX IF NOT EXISTS webhook_delivery_due_idx
  ON integration.webhook_delivery (tenant_id, next_attempt_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS webhook_delivery_subscription_idx
  ON integration.webhook_delivery (tenant_id, subscription_id, created_at DESC);

ALTER TABLE integration.webhook_subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration.webhook_subscription FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON integration.webhook_subscription;
CREATE POLICY tenant_isolation ON integration.webhook_subscription
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

ALTER TABLE integration.webhook_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration.webhook_delivery FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON integration.webhook_delivery;
CREATE POLICY tenant_isolation ON integration.webhook_delivery
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON integration.webhook_subscription TO aurea_app;
GRANT SELECT ON integration.webhook_subscription TO aurea_ro;
GRANT SELECT, INSERT, UPDATE ON integration.webhook_delivery TO aurea_app;
GRANT SELECT ON integration.webhook_delivery TO aurea_ro;
