-- 0017 — Catálogo de planes.
--
-- `platform.plan` se creó sin valor por defecto en `id` y quedó vacía: ningún negocio podía
-- suscribirse. Se siembra el catálogo mínimo y se le da identidad estable.

INSERT INTO platform.plan (id, code, name, price_minor, currency)
VALUES
  (gen_random_uuid(), 'esencial', 'Esencial', 3000000, 'ARS'),
  (gen_random_uuid(), 'profesional', 'Profesional', 6000000, 'ARS'),
  (gen_random_uuid(), 'estudio', 'Estudio', 12000000, 'ARS')
ON CONFLICT (code) DO NOTHING;