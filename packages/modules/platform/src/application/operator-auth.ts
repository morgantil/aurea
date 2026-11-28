/**
 * Identidad del superadmin.
 *
 * Antes se comparaba contra un único `PLATFORM_DEV_TOKEN`: un secreto compartido, sin identidad, que
 * servía para local y nada más. Ahora cada superadmin tiene su propio token, guardado como hash, y
 * el token se resuelve a una persona concreta. Eso permite auditar quién hizo qué y revocar a uno
 * sin cambiar la clave de todos.
 *
 * Lo que sigue faltando para producción: que ese token se cambie por una sesión con vencimiento y
 * verificación en dos pasos. Está anotado en `pendientes.md`.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { withPlatformTx } from "@aurea/db";
import { DomainError } from "@aurea/kernel";

export interface Operador {
  id: string;
  email: string;
  name: string;
}

/** El token se guarda como sha256: si se filtra la base, no se pueden reconstruir las credenciales. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function authenticateOperator(token: string): Promise<Operador> {
  if (!token || token.length < 20) {
    throw new DomainError("UNAUTHENTICATED", "credencial de superadmin inválida");
  }
  const hash = hashToken(token);

  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, email, name, token_hash FROM platform.operator WHERE active AND token_hash = $1",
      [hash],
    );
    const fila = rows[0];
    // comparación de tiempo constante también acá: la consulta ya filtró, pero no se confía
    if (!fila || !tiempoConstante(String(fila.token_hash), hash)) {
      throw new DomainError("UNAUTHENTICATED", "credencial de superadmin inválida");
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
