-- 0031 — Facturas que la plataforma le emite a cada centro.
--
-- Son las facturas del **operador** hacia el negocio, no las del negocio hacia sus pacientes. El
-- importe sale del plan: no se escribe a mano. El número es correlativo y único, y una factura
-- emitida no se edita: se anula y se emite otra.

CREATE TABLE IF NOT EXISTS platform.invoice (
  id           uuid        PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES platform.tenant (id),
  number       text        NOT NULL UNIQUE,
  period_start date        NOT NULL,
  period_end   date        NOT NULL,
  amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
  currency     text        NOT NULL DEFAULT 'ARS',
  status       text        NOT NULL DEFAULT 'issued'
                           CHECK (status IN ('issued', 'paid', 'void')),
  issued_at    timestamptz NOT NULL DEFAULT now(),
  paid_at      timestamptz,
  voided_at    timestamptz,
  void_reason  text,
  -- una sola factura por centro y período: el duplicado se rechaza en la base, no en la cabeza del
  -- operador
  CONSTRAINT una_por_periodo UNIQUE (tenant_id, period_start)
);

CREATE INDEX IF NOT EXISTS invoice_por_estado ON platform.invoice (status, period_start);

COMMENT ON COLUMN platform.invoice.number IS 'correlativo de la plataforma, no del negocio';

GRANT SELECT, INSERT, UPDATE ON platform.invoice TO aurea_platform;
