-- HU-114: asesor y origen en presupuestos y ventas (REP-06, ADR-018).
ALTER TABLE sales.quote ADD COLUMN IF NOT EXISTS advisor_id uuid;
ALTER TABLE sales.quote ADD COLUMN IF NOT EXISTS origin text
  CHECK (origin IN ('redes', 'referido', 'web', 'local', 'otro'));

ALTER TABLE sales.sale ADD COLUMN IF NOT EXISTS advisor_id uuid;
ALTER TABLE sales.sale ADD COLUMN IF NOT EXISTS origin text
  CHECK (origin IN ('redes', 'referido', 'web', 'local', 'otro'));
