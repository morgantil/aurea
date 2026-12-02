-- 0042 — Tipo, profesional y tratamiento de un archivo (DOC-02, DOC-03, HU-035).
--
-- Son metadatos descriptivos, no relaciones que la base deba imponer: una foto vieja sigue
-- siendo válida aunque el profesional se haya desvinculado o el tratamiento se haya dado de baja.

ALTER TABLE documents.document
  ADD COLUMN IF NOT EXISTS doc_type text,
  ADD COLUMN IF NOT EXISTS professional_id uuid,
  ADD COLUMN IF NOT EXISTS treatment_id uuid;

CREATE INDEX IF NOT EXISTS document_gallery
  ON documents.document (tenant_id, owner_type, owner_id, doc_type, created_at);
