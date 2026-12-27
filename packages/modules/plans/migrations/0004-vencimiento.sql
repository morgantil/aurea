-- 0004 — Vencimiento automático de planes (PLN-07, HU-146).
--
-- `status` ya tenía 'expired' reservado desde 0002; esta columna guarda si ya se mandó el aviso
-- previo, para que el trabajo programado no lo repita cada vez que corre.

ALTER TABLE plans.plan ADD COLUMN IF NOT EXISTS expiry_notice_sent_at timestamptz;
