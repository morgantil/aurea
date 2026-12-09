-- 0050 — TOTP obligatorio para roles administrativos, con período de gracia (IAM-03, ADR-015).
--
-- `totp_grace_until` se fija la primera vez que alguien recibe un rol administrativo (admin u
-- owner) y todavía no tiene TOTP confirmado — nunca se reinicia después (un segundo rol
-- administrativo no extiende el margen). Vencido ese momento y sin TOTP confirmado, el guardián
-- de sesión bloquea cualquier ruta que no sea inscribirse.
--
-- Administradores ya existentes: se les da el mismo margen de 7 días, contado desde que se
-- aplica esta migración, no desde que recibieron el rol hace tiempo — nadie queda bloqueado el
-- primer día de este cambio.

ALTER TABLE iam.app_user ADD COLUMN IF NOT EXISTS totp_grace_until timestamptz;

UPDATE iam.app_user u
   SET totp_grace_until = now() + interval '7 days'
 WHERE u.totp_grace_until IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM iam.mfa_factor mf
      WHERE mf.user_id = u.id AND mf.kind = 'totp' AND mf.confirmed
   )
   AND EXISTS (
     SELECT 1 FROM iam.role_assignment ra
       JOIN iam.role r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
      WHERE ra.user_id = u.id AND r.key IN ('admin', 'owner')
   );
