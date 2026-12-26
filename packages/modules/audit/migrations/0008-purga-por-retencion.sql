-- 0008 — Purga de la bitácora por retención (AUD-07).
--
-- audit.log es de solo inserción (0005): ni el dueño de la tabla puede alterarla o borrarla. Eso
-- sigue valiendo para cualquier DELETE que llegue por fuera de una purga de retención legítima. La
-- única excepción es la que arma `purgeAuditLogBefore`: antes de borrar nada deja, encadenada en
-- la propia bitácora, la constancia de qué va a purgar y por qué — así el hueco que deja la purga
-- nunca es silencioso — y recién ahí marca la sesión con `app.audit_purge = 'on'` para el DELETE
-- que sigue, dentro de la misma transacción. Nadie más pone esa marca.

CREATE OR REPLACE FUNCTION audit_log_purge_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND coalesce(current_setting('app.audit_purge', true), '') = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'tabla de solo inserción: % no admite % fuera de una purga de retención',
    TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS audit_log_immutable ON audit.log;
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit.log
  FOR EACH ROW EXECUTE FUNCTION audit_log_purge_guard();

GRANT DELETE ON audit.log TO aurea_app;
