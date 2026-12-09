-- 0004 — Certificado fiscal por entidad legal (COB-08, HU-120).
--
-- `app.legal_entity` ya tenía tax_id y tax_condition (identificador fiscal y condición
-- impositiva); `app.branch.fiscal_point` ya tenía el punto de venta, sin usarse nunca. Lo único
-- que faltaba de verdad para COB-08 era el certificado y su vencimiento.

ALTER TABLE app.legal_entity ADD COLUMN IF NOT EXISTS certificate_expires_at date;
