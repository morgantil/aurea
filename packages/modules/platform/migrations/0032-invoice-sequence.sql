-- 0032 — La secuencia del número de factura pertenece a la migración, no a la aplicación.
--
-- La primera versión creaba la secuencia en caliente (`CREATE SEQUENCE` dentro de la transacción de
-- la aplicación) y el rol `aurea_platform` no tiene permiso para crear objetos: fallaba con 500.
-- Acá se crea una vez, con su permiso de uso.

CREATE SEQUENCE IF NOT EXISTS platform.invoice_number_seq START 1;

GRANT USAGE ON SEQUENCE platform.invoice_number_seq TO aurea_platform;
