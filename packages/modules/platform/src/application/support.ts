/**
 * Soporte desde la consola del superadmin.
 *
 * El operador **no elige** a quién impersona: el servidor resuelve el administrador del centro. Se
 * decidió así porque ese usuario siempre existe (lo crea el alta) y no obliga a que alguien del
 * centro esté disponible para autorizar.
 *
 * La sesión queda con motivo y vencimiento, y se registra en la auditoría del negocio: es la
 * diferencia entre «puedo ayudar» y «puedo entrar sin que quede rastro».
 *
 * Desde `HU-079` (HU-005.4), además emite un token de sesión real: `abrirSoporte` no es solo una
 * bitácora de intención, es "entrar como el cliente" de verdad.
 */
import { withPlatformTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId } from "@aurea/kernel";
import { closeSupportSession, openSupportSession } from "@aurea/module-audit";
import { issueSupportSessionToken, revokeSupportSessionTokens } from "@aurea/module-iam";

export interface SesionSoporte {
  sessionId: string;
  expiresAt: string;
  tenantId: string;
  userId: string;
  userEmail: string;
  token: string;
}

/**
 * Abre una sesión de soporte sobre un centro.
 *
 * El administrador es el usuario activo más antiguo del negocio: es el que crea el alta. Si no hay
 * ninguno, se rechaza con un mensaje que dice qué falta, en lugar de abrir una sesión sin destino.
 */
export async function abrirSoporte(input: {
  tenantId: string;
  operatorId: string;
  reason: string;
  minutes?: number;
}): Promise<SesionSoporte> {
  const motivo = input.reason?.trim() ?? "";
  if (motivo.length < 10) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "el motivo tiene que explicar qué pasa (mínimo 10 letras)",
    );
  }

  const administrador = await withPlatformTx(async (tx) => {
    const negocio = await tx.query("SELECT status FROM platform.tenant WHERE id = $1", [
      input.tenantId,
    ]);
    const estado = negocio.rows[0]?.status as string | undefined;
    if (!estado)
      throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId: input.tenantId });
    if (estado === "suspended") {
      throw new DomainError(
        "PRECONDITION_FAILED",
        "el negocio está suspendido: reactivalo antes de abrir una sesión de soporte",
      );
    }

    const usuario = await tx.query(
      `SELECT id, email
         FROM iam.app_user
        WHERE tenant_id = $1 AND status = 'active' AND NOT is_operator
        ORDER BY created_at
        LIMIT 1`,
      [input.tenantId],
    );
    return usuario.rows[0] as { id: string; email: string } | undefined;
  });

  if (!administrador) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "el negocio no tiene ningún usuario activo al que dar soporte",
    );
  }

  const sesion = await openSupportSession(
    { tenantId: input.tenantId as TenantId, userId: administrador.id as UserId },
    {
      operatorId: input.operatorId,
      userId: administrador.id,
      reason: motivo,
      consent: true,
      ...(input.minutes ? { minutes: input.minutes } : {}),
    },
  );

  const { token } = await issueSupportSessionToken(
    { tenantId: input.tenantId as TenantId },
    {
      userId: administrador.id,
      supportSessionId: sesion.supportSessionId,
      expiresAt: sesion.expiresAt,
    },
  );

  return {
    sessionId: sesion.supportSessionId,
    expiresAt: sesion.expiresAt,
    tenantId: input.tenantId,
    userId: administrador.id,
    userEmail: administrador.email,
    token,
  };
}

/** Cierra una sesión antes de que venza, y corta de inmediato su token (no espera a que venza solo). */
export async function cerrarSoporte(input: {
  tenantId: string;
  sessionId: string;
  operatorId: string;
}): Promise<{ ok: true }> {
  await closeSupportSession(
    { tenantId: input.tenantId as TenantId, userId: input.operatorId as UserId },
    input.sessionId,
  );
  await revokeSupportSessionTokens({ tenantId: input.tenantId as TenantId }, input.sessionId);
  return { ok: true };
}
