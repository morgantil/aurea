-- 0043 — Versionado de archivos (DOC-05, HU-036).
--
-- Cada versión es su propia fila, igual que records.record/amendRecord: la original nunca se
-- toca. root_document_id es plano (no una cadena de "supersedes" a recorrer) para que cualquier
-- versión resuelva todas las demás con una sola consulta.

ALTER TABLE documents.document
  ADD COLUMN IF NOT EXISTS root_document_id uuid,
  ADD COLUMN IF NOT EXISTS supersedes_id uuid,
  ADD COLUMN IF NOT EXISTS version_number integer NOT NULL DEFAULT 1;

-- los documentos existentes son, cada uno, la raíz de su propia (única) versión
UPDATE documents.document SET root_document_id = id WHERE root_document_id IS NULL;

CREATE INDEX IF NOT EXISTS document_versions
  ON documents.document (tenant_id, root_document_id, version_number);
