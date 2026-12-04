-- 0059 — Comunicación: falta el GRANT a aurea_platform (HU-056).
--
-- El webhook de Twilio resuelve el tenant por `provider_id` con `withPlatformTx`, igual que el de
-- Mercado Pago (0056) — y, como pasó con `payments`, la migración original del esquema (0015)
-- nunca le dio acceso al rol de plataforma. Mismo patrón que ya existe en `portal` (0023) y
-- `payments` (0056): se agrega en una migración nueva, nunca editando la ya aplicada.

GRANT USAGE ON SCHEMA comms TO aurea_platform;
GRANT SELECT ON comms.message TO aurea_platform;
