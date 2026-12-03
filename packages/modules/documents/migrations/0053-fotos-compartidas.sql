-- 0053 — Fotos compartidas con el paciente (POR-07, HU-052).
--
-- El negocio decide qué foto se ve en el portal: por defecto ninguna. No hay automatismo al subir.

ALTER TABLE documents.document
  ADD COLUMN IF NOT EXISTS shared_with_patient boolean NOT NULL DEFAULT false;
