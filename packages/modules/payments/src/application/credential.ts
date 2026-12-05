/**
 * Credenciales de pasarela por negocio y sucursal (`COB-01`, `HU-062`).
 */
import { withPlatformTx, withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { decryptCredential, encryptCredential } from "./credential-encryption.ts";

interface PaymentsContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface GatewayCredentialSummary {
  id: string;
  branchId: string | null;
  environment: "test" | "production";
  active: boolean;
  createdAt: string;
}

/**
 * Guarda una credencial. Activarla desactiva, en la misma transacción, cualquier otra credencial
 * activa del mismo alcance (negocio, o esa sucursal puntual) — "activa" es directamente la que
 * se usa, no hay un segundo concepto de "entorno en uso" separado (ver supuestos de `HU-062`).
 */
export async function saveGatewayCredential(
  context: PaymentsContext,
  input: {
    environment: "test" | "production";
    accessToken: string;
    publicKey?: string;
    branchId?: string;
  },
): Promise<{ id: string }> {
  if (!input.accessToken?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "accessToken es obligatorio");
  }
  const cifrado = encryptCredential(input.accessToken);

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `UPDATE payments.gateway_credential
          SET active = false, updated_at = now(), version = version + 1
        WHERE active
          AND ((branch_id IS NULL AND $1::uuid IS NULL) OR branch_id = $1)`,
      [input.branchId ?? null],
    );

    const id = uuidv7();
    await tx.query(
      `INSERT INTO payments.gateway_credential
         (tenant_id, id, branch_id, environment, access_token_encrypted, public_key, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        id,
        input.branchId ?? null,
        input.environment,
        cifrado,
        input.publicKey ?? null,
        context.userId ?? null,
      ],
    );
    return { id };
  });
}

export async function listGatewayCredentials(
  context: PaymentsContext,
): Promise<GatewayCredentialSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, branch_id, environment, active, created_at
         FROM payments.gateway_credential
        ORDER BY created_at DESC`,
    );
    return rows.map((fila: Record<string, unknown>) => ({
      id: fila.id as string,
      branchId: (fila.branch_id as string | null) ?? null,
      environment: fila.environment as "test" | "production",
      active: fila.active as boolean,
      createdAt: (fila.created_at as Date).toISOString(),
    }));
  });
}

export async function deactivateGatewayCredential(
  context: PaymentsContext,
  id: string,
): Promise<{ id: string; active: false }> {
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE payments.gateway_credential
          SET active = false, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [id],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "la credencial no existe", { id });
    return { id, active: false as const };
  });
}

/**
 * La credencial activa para un pago: la de la sucursal puntual si existe, si no la general del
 * negocio. `null` si el negocio nunca configuró ninguna — ahí es donde sigue el token global
 * (compatibilidad, ver supuestos de `HU-062`). Si configuró alguna vez pero ninguna quedó
 * activa, también es `null` — la diferencia la hace quien llama: `hasAnyCredential` dice si el
 * negocio "entró" a este sistema, para decidir si el token global vale como respaldo o si hay
 * que rechazar.
 */
export async function resolveActiveCredential(
  context: PaymentsContext,
  branchId?: string,
): Promise<
  | { accessToken: string; hasAnyCredential: boolean }
  | { accessToken: null; hasAnyCredential: boolean }
> {
  return withTenantTx(context, async (tx) => {
    const total = await tx.query("SELECT 1 FROM payments.gateway_credential LIMIT 1");
    const hasAnyCredential = (total.rowCount ?? 0) > 0;

    const { rows } = await tx.query(
      `SELECT access_token_encrypted
         FROM payments.gateway_credential
        WHERE active AND (branch_id = $1 OR branch_id IS NULL)
        ORDER BY branch_id NULLS LAST
        LIMIT 1`,
      [branchId ?? null],
    );
    const fila = rows[0];
    if (!fila) return { accessToken: null, hasAnyCredential };
    return {
      accessToken: decryptCredential(fila.access_token_encrypted as string),
      hasAnyCredential,
    };
  });
}

/**
 * Para el webhook, sin sesión: todas las credenciales activas de todos los negocios, para
 * probarlas una por una contra el aviso de Mercado Pago hasta encontrar la que lo reconoce (ver
 * supuestos de `HU-062` — no hay forma de saber de antemano cuál es sin la integración OAuth que
 * esta historia no construye).
 */
export async function allActiveCredentials(): Promise<{ tenantId: string; accessToken: string }[]> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT tenant_id, access_token_encrypted FROM payments.gateway_credential WHERE active",
    );
    return rows.map((fila: Record<string, unknown>) => ({
      tenantId: fila.tenant_id as string,
      accessToken: decryptCredential(fila.access_token_encrypted as string),
    }));
  });
}
