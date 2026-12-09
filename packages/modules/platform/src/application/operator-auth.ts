/**
 * Identidad del superadmin.
 *
 * Antes se comparaba contra un único `PLATFORM_DEV_TOKEN`: un secreto compartido, sin identidad.
 * Después, cada superadmin tuvo su propio token — pero estático, sin vencimiento, entregado a
 * mano. Ahora (PLT-12, ADR-014, HU-117): contraseña + sesión con vencimiento, mismo algoritmo de
 * contraseña que el resto del sistema (`verifyPassword`, argon2id, de `iam`) y mismo criterio de
 * duración de sesión (`SESSION_TTL_MS`, 12 horas). El viejo token estático queda dado de baja: no
 * quedan las dos formas de entrar en paralelo.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { withPlatformTx } from "@aurea/db";
import { DomainError } from "@aurea/kernel";
import { newOpaqueToken, SESSION_TTL_MS, verifyPassword } from "@aurea/module-iam";

export interface Operador {
  id: string;
  email: string;
  name: string;
}

/** El token se guarda como sha256: si se filtra la base, no se pueden reconstruir las credenciales. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Inicia sesión y emite un token que vence solo (PLT-12). Misma respuesta para email
 * inexistente y contraseña incorrecta: no se enumera qué operadores existen.
 */
export async function loginOperator(
  email: string,
  password: string,
): Promise<{ token: string; operator: Operador }> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, email, name, password_hash FROM platform.operator WHERE active AND lower(email) = lower($1)",
      [email],
    );
    const fila = rows[0];
    if (!fila?.password_hash || !(await verifyPassword(fila.password_hash, password))) {
      throw new DomainError("UNAUTHENTICATED", "credenciales de superadmin inválidas");
    }

    const token = newOpaqueToken();
    await tx.query(
      `INSERT INTO platform.operator_session (operator_id, token_hash, expires_at)
       VALUES ($1, $2, now() + ($3 || ' milliseconds')::interval)`,
      [fila.id, hashToken(token), SESSION_TTL_MS],
    );

    return { token, operator: { id: fila.id, email: fila.email, name: fila.name } };
  });
}

export async function authenticateOperator(token: string): Promise<Operador> {
  if (!token || token.length < 20) {
    throw new DomainError("UNAUTHENTICATED", "credencial de superadmin inválida");
  }
  const hash = hashToken(token);

  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT o.id, o.email, o.name, s.token_hash
         FROM platform.operator_session s
         JOIN platform.operator o ON o.id = s.operator_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND o.active`,
      [hash],
    );
    const fila = rows[0];
    // comparación de tiempo constante también acá: la consulta ya filtró, pero no se confía
    if (!fila || !tiempoConstante(String(fila.token_hash), hash)) {
      throw new DomainError("UNAUTHENTICATED", "la sesión no existe, expiró o fue revocada");
    }
    await tx.query("UPDATE platform.operator SET last_seen_at = now() WHERE id = $1", [fila.id]);
    return { id: fila.id, email: fila.email, name: fila.name };
  });
}

function tiempoConstante(a: string, b: string): boolean {
  const uno = Buffer.from(a, "utf8");
  const otro = Buffer.from(b, "utf8");
  if (uno.length !== otro.length) return false;
  return timingSafeEqual(uno, otro);
}
