-- 0012 — Costos y comisiones por procedimiento (HU-130, CAT-07).
--
-- Relevado en SIAP: cuatro valores únicos por procedimiento, sin versión y sin variación por
-- sucursal (a diferencia del precio, que sí tiene ambas cosas). Por eso van directo en
-- catalog.service, no en una tabla aparte.

ALTER TABLE catalog.service
  ADD COLUMN IF NOT EXISTS cost_professional_fixed_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cost_professional_percent numeric(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_fixed_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_percent numeric(5, 2) NOT NULL DEFAULT 0;

ALTER TABLE catalog.service
  DROP CONSTRAINT IF EXISTS service_cost_professional_fixed_non_negative,
  ADD CONSTRAINT service_cost_professional_fixed_non_negative
    CHECK (cost_professional_fixed_minor >= 0);

ALTER TABLE catalog.service
  DROP CONSTRAINT IF EXISTS service_commission_fixed_non_negative,
  ADD CONSTRAINT service_commission_fixed_non_negative
    CHECK (commission_fixed_minor >= 0);

ALTER TABLE catalog.service
  DROP CONSTRAINT IF EXISTS service_cost_professional_percent_range,
  ADD CONSTRAINT service_cost_professional_percent_range
    CHECK (cost_professional_percent BETWEEN 0 AND 100);

ALTER TABLE catalog.service
  DROP CONSTRAINT IF EXISTS service_commission_percent_range,
  ADD CONSTRAINT service_commission_percent_range
    CHECK (commission_percent BETWEEN 0 AND 100);
