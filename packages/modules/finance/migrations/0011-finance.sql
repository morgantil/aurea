-- 0011 — Finanzas: libro mayor, cuenta corriente y caja.
--
-- Todo hecho económico genera un asiento de partida doble. Las líneas son **de solo inserción**:
-- el rol de aplicación no puede modificarlas y un disparador lo impide igual. Corregir es asentar
-- al revés, nunca editar.

CREATE SCHEMA IF NOT EXISTS finance;

CREATE TABLE IF NOT EXISTS finance.account (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  kind       text    NOT NULL CHECK (kind IN ('patient', 'cash', 'bank', 'revenue', 'deferred', 'commission', 'fee', 'adjustment')),
  code       text    NOT NULL,
  patient_id uuid,
  branch_id  uuid,
  currency   text    NOT NULL DEFAULT 'ARS',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT account_code_unique UNIQUE (tenant_id, kind, code),
  CONSTRAINT account_patient_required CHECK (kind <> 'patient' OR patient_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS finance.journal_entry (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  kind            text        NOT NULL,
  source_type     text,
  source_id       uuid,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  currency        text        NOT NULL DEFAULT 'ARS',
  memo            text,
  reversal_of     uuid,
  idempotency_key text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS journal_entry_idempotency
  ON finance.journal_entry (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS journal_entry_source
  ON finance.journal_entry (tenant_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS journal_entry_date
  ON finance.journal_entry (tenant_id, occurred_at);

CREATE TABLE IF NOT EXISTS finance.journal_line (
  tenant_id    uuid    NOT NULL,
  id           uuid    NOT NULL DEFAULT gen_random_uuid(),
  entry_id     uuid    NOT NULL,
  account_id   uuid    NOT NULL,
  debit_minor  bigint  NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint  NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  -- exactamente un lado por línea: débito o crédito, nunca los dos ni ninguno
  CONSTRAINT journal_line_one_side CHECK (
    (debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0)
  )
);

CREATE INDEX IF NOT EXISTS journal_line_entry ON finance.journal_line (tenant_id, entry_id);
CREATE INDEX IF NOT EXISTS journal_line_account ON finance.journal_line (tenant_id, account_id);

-- inmutabilidad: ni el dueño de la tabla puede modificar el pasado
DROP TRIGGER IF EXISTS journal_entry_immutable ON finance.journal_entry;
CREATE TRIGGER journal_entry_immutable BEFORE UPDATE OR DELETE ON finance.journal_entry
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DROP TRIGGER IF EXISTS journal_line_immutable ON finance.journal_line;
CREATE TRIGGER journal_line_immutable BEFORE UPDATE OR DELETE ON finance.journal_line
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------- caja
CREATE TABLE IF NOT EXISTS finance.cash_session (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id      uuid        NOT NULL,
  status         text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  currency       text        NOT NULL DEFAULT 'ARS',
  opening_minor  bigint      NOT NULL DEFAULT 0,
  expected_minor bigint,
  counted_minor  bigint,
  difference_minor bigint,
  difference_reason text,
  opened_at      timestamptz NOT NULL DEFAULT now(),
  closed_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT cash_session_difference_reason CHECK (
    difference_minor IS NULL OR difference_minor = 0 OR difference_reason IS NOT NULL
  )
);

-- una sola caja abierta por sucursal y moneda
CREATE UNIQUE INDEX IF NOT EXISTS cash_session_one_open
  ON finance.cash_session (tenant_id, branch_id, currency) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS finance.payment (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id   uuid        NOT NULL,
  branch_id    uuid        NOT NULL,
  cash_session_id uuid,
  method       text        NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'other')),
  amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
  currency     text        NOT NULL DEFAULT 'ARS',
  status       text        NOT NULL DEFAULT 'settled' CHECK (status IN ('settled', 'reversed')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS payment_patient ON finance.payment (tenant_id, patient_id, created_at DESC);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['account', 'journal_entry', 'journal_line', 'cash_session', 'payment'] LOOP
    EXECUTE format('ALTER TABLE finance.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE finance.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON finance.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON finance.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON finance.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON finance.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA finance TO aurea_app, aurea_ro;
