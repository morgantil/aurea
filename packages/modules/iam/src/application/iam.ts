/**
 * Casos de uso de identidad.
 *
 * Decisiones que no se negocian:
 *  - la contraseña se guarda hasheada con argon2id, nunca en claro;
 *  - en la base solo vive el **hash** del token de sesión;
 *  - un intento fallido cuenta y bloquea;
 *  - un código TOTP no se puede reutilizar dentro de su ventana.
 */
import { createHash, randomBytes } from "node:crypto";
import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import {
  createEvent,
  DomainError,
  decodeCursor,
  encodeCursor,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { authenticator } from "otplib";
import {
  ADMINISTRATIVE_ROLE_KEYS,
  assertKnownPermission,
  assertNotLastAdmin,
  assertPassword,
  authorize,
  DEFAULT_ROLES,
  type Decision,
  PERMISSIONS,
  type PermissionGrant,
  type Scope,
  TOTP_GRACE_MS,
  totpEnrollmentOverdue,
} from "../domain/iam.ts";

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ATTEMPTS_BEFORE_LOCK = 5;

export interface IamContext {
  tenantId: TenantId;
  userId?: UserId;
}

// ---------------------------------------------------------------- contraseñas

export function hashPassword(password: string): Promise<string> {
  return argonHash(password, {
    // 2 = Argon2id; el paquete lo expone como const enum y no se puede usar con ESM estricto
    algorithm: 2,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
}

export function verifyPassword(digest: string, password: string): Promise<boolean> {
  return argonVerify(digest, password);
}

// ---------------------------------------------------------------- tokens

export function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ---------------------------------------------------------------- usuarios

export interface CreateUserInput {
  email: string;
  fullName: string;
  password: string;
}

export async function createUser(context: IamContext, input: CreateUserInput) {
  assertPassword(input.password, input.email);
  const passwordHash = await hashPassword(input.password);

  return withTenantTx(context, async (tx) => {
    const existing = await tx.query("SELECT 1 FROM iam.app_user WHERE lower(email) = lower($1)", [
      input.email,
    ]);
    if ((existing.rowCount ?? 0) > 0) {
      throw new DomainError("CONFLICT", "ya existe un usuario con ese correo", {
        email: input.email,
      });
    }

    const userId = uuidv7();
    await tx.query(
      `INSERT INTO iam.app_user (tenant_id, id, email, full_name, status, created_by)
       VALUES ($1, $2, $3, $4, 'active', $5)`,
      [context.tenantId, userId, input.email, input.fullName, context.userId ?? null],
    );
    await tx.query(
      `INSERT INTO iam.credential (tenant_id, user_id, password_hash, created_by)
       VALUES ($1, $2, $3, $4)`,
      [context.tenantId, userId, passwordHash, context.userId ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "iam.user.created",
        tenantId: context.tenantId,
        payload: { userId, email: input.email },
      }),
    );
    return { userId };
  });
}

// ---------------------------------------------------------------- invitaciones y recuperación (IAM-08/09, HU-081)

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días: puede esperar a que revisen el correo
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hora: "vencimiento corto" (IAM-09)

async function issueActionToken(
  tx: Tx,
  tenantId: TenantId,
  userId: string,
  kind: "invite" | "password_reset",
  ttlMs: number,
  createdBy: string | null,
): Promise<string> {
  const token = newOpaqueToken();
  await tx.query(
    `INSERT INTO iam.action_token (tenant_id, user_id, kind, token_hash, expires_at, created_by)
     VALUES ($1, $2, $3, $4, now() + ($5 || ' milliseconds')::interval, $6)`,
    [tenantId, userId, kind, hashToken(token), ttlMs, createdBy],
  );
  return token;
}

async function invalidatePendingTokens(
  tx: Tx,
  userId: string,
  kind: "invite" | "password_reset",
): Promise<void> {
  await tx.query(
    "UPDATE iam.action_token SET used_at = now() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL",
    [userId, kind],
  );
}

/**
 * Invita a un correo nuevo, o reenvía si ya está `invited` (invalida el enlace anterior). Un
 * correo que ya es de un usuario activo se rechaza — invitar no es la forma de "recuperar" una
 * cuenta existente.
 */
export async function inviteUser(
  context: IamContext,
  input: { email: string; fullName: string },
): Promise<{ userId: string }> {
  return withTenantTx(context, async (tx) => {
    const existente = await tx.query(
      "SELECT id, status FROM iam.app_user WHERE lower(email) = lower($1)",
      [input.email],
    );
    const fila = existente.rows[0];
    let userId: string;

    if (fila) {
      if (fila.status !== "invited") {
        throw new DomainError("CONFLICT", "ya existe un usuario con ese correo", {
          email: input.email,
        });
      }
      userId = fila.id;
      await invalidatePendingTokens(tx, userId, "invite");
    } else {
      userId = uuidv7();
      await tx.query(
        `INSERT INTO iam.app_user (tenant_id, id, email, full_name, status, created_by)
         VALUES ($1, $2, $3, $4, 'invited', $5)`,
        [context.tenantId, userId, input.email, input.fullName, context.userId ?? null],
      );
    }

    const token = await issueActionToken(
      tx,
      context.tenantId,
      userId,
      "invite",
      INVITE_TTL_MS,
      context.userId ?? null,
    );

    await publishEvent(
      tx,
      createEvent({
        type: "iam.user.invited",
        tenantId: context.tenantId,
        payload: { userId, email: input.email, fullName: input.fullName, token },
      }),
    );

    return { userId };
  });
}

/** Usa el enlace de invitación: define la contraseña y pasa a `active`. */
export async function redeemInvite(
  context: IamContext,
  input: { token: string; password: string },
): Promise<{ userId: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, user_id FROM iam.action_token
        WHERE token_hash = $1 AND kind = 'invite' AND used_at IS NULL AND expires_at > now()
        FOR UPDATE`,
      [hashToken(input.token)],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("UNAUTHENTICATED", "la invitación no es válida o venció");
    }

    const usuario = await tx.query("SELECT email FROM iam.app_user WHERE id = $1", [fila.user_id]);
    assertPassword(input.password, usuario.rows[0]?.email);
    const passwordHash = await hashPassword(input.password);

    await tx.query(
      `INSERT INTO iam.credential (tenant_id, user_id, password_hash, created_by)
       VALUES ($1, $2, $3, $2)
       ON CONFLICT (tenant_id, user_id) DO UPDATE
         SET password_hash = EXCLUDED.password_hash, failed_attempts = 0, locked_until = NULL,
             password_changed = now(), updated_at = now()`,
      [context.tenantId, fila.user_id, passwordHash],
    );
    await tx.query("UPDATE iam.app_user SET status = 'active', updated_at = now() WHERE id = $1", [
      fila.user_id,
    ]);
    await tx.query("UPDATE iam.action_token SET used_at = now() WHERE id = $1", [fila.id]);

    return { userId: fila.user_id };
  });
}

/**
 * Pide recuperar la contraseña. Si el correo no es de un usuario activo, no hace nada — ni
 * falla ni avisa: misma respuesta para los dos casos, así no se puede usar para averiguar qué
 * correos existen (`IAM-09`).
 */
export async function requestPasswordReset(context: IamContext, email: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, full_name FROM iam.app_user WHERE lower(email) = lower($1) AND status = 'active'",
      [email],
    );
    const fila = rows[0];
    if (!fila) return;

    await invalidatePendingTokens(tx, fila.id, "password_reset");
    const token = await issueActionToken(
      tx,
      context.tenantId,
      fila.id,
      "password_reset",
      PASSWORD_RESET_TTL_MS,
      null,
    );

    await publishEvent(
      tx,
      createEvent({
        type: "iam.password_reset.requested",
        tenantId: context.tenantId,
        payload: { userId: fila.id, email, fullName: fila.full_name, token },
      }),
    );
  });
}

/** Usa el enlace de recuperación: cambia la contraseña y cierra todas las sesiones abiertas. */
export async function redeemPasswordReset(
  context: IamContext,
  input: { token: string; password: string },
): Promise<{ userId: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, user_id FROM iam.action_token
        WHERE token_hash = $1 AND kind = 'password_reset' AND used_at IS NULL AND expires_at > now()
        FOR UPDATE`,
      [hashToken(input.token)],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("UNAUTHENTICATED", "el enlace no es válido o venció");
    }

    const usuario = await tx.query("SELECT email FROM iam.app_user WHERE id = $1", [fila.user_id]);
    assertPassword(input.password, usuario.rows[0]?.email);
    const passwordHash = await hashPassword(input.password);

    await tx.query(
      `UPDATE iam.credential
          SET password_hash = $2, failed_attempts = 0, locked_until = NULL, password_changed = now(),
              updated_at = now()
        WHERE user_id = $1`,
      [fila.user_id, passwordHash],
    );
    await tx.query("UPDATE iam.action_token SET used_at = now() WHERE id = $1", [fila.id]);
    await tx.query(
      "UPDATE iam.session SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [fila.user_id],
    );

    return { userId: fila.user_id };
  });
}

// ---------------------------------------------------------------- credenciales de servicio (IAM-13, HU-082)

export interface CreateServiceCredentialInput {
  name: string;
  /** Lista de permisos del catálogo (`PERMISSIONS`) — el mismo alcance que ya usan los roles. */
  scope: string[];
  expiresInMs: number;
}

export interface ServiceCredentialSummary {
  id: string;
  name: string;
  scope: string[];
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

/** Crea una credencial de servicio. El token completo se devuelve una sola vez, acá. */
export async function createServiceCredential(
  context: IamContext,
  input: CreateServiceCredentialInput,
): Promise<{ id: string; token: string }> {
  if (!input.name.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el nombre es obligatorio");
  }
  if (input.scope.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "el alcance no puede estar vacío");
  }
  for (const permission of input.scope) {
    assertKnownPermission(permission);
    if (permission === "iam.service_credential.write") {
      throw new DomainError(
        "VALIDATION_FAILED",
        "una credencial de servicio no puede administrar credenciales de servicio",
        { permission },
      );
    }
  }
  if (!Number.isFinite(input.expiresInMs) || input.expiresInMs <= 0) {
    throw new DomainError("VALIDATION_FAILED", "el vencimiento es obligatorio");
  }

  const token = `svc_${newOpaqueToken()}`;
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO iam.service_credential
         (tenant_id, id, name, token_hash, scope, expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' milliseconds')::interval, $7)`,
      [
        context.tenantId,
        id,
        input.name,
        hashToken(token),
        input.scope,
        input.expiresInMs,
        context.userId ?? null,
      ],
    );
    return { id, token };
  });
}

export async function listServiceCredentials(
  context: IamContext,
): Promise<ServiceCredentialSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, name, scope, expires_at, revoked_at, last_used_at, created_at
         FROM iam.service_credential
        ORDER BY created_at DESC`,
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      scope: row.scope,
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      lastUsedAt: row.last_used_at,
      createdAt: row.created_at,
    }));
  });
}

export async function revokeServiceCredential(context: IamContext, id: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const result = await tx.query(
      "UPDATE iam.service_credential SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
      [id],
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new DomainError("NOT_FOUND", "la credencial no existe o ya está revocada", { id });
    }
  });
}

/**
 * Valida un token de credencial de servicio, vigente y sin revocar. Usado por `requirePermission`
 * como camino alternativo a `sessionUser` — no hay rol ni sucursal, solo el alcance declarado.
 */
export async function serviceCredentialFor(
  context: IamContext,
  token: string,
): Promise<{ id: string; scope: string[] } | undefined> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, scope FROM iam.service_credential
        WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
      [hashToken(token)],
    );
    const row = rows[0];
    if (!row) return undefined;
    await tx.query("UPDATE iam.service_credential SET last_used_at = now() WHERE id = $1", [
      row.id,
    ]);
    return { id: row.id, scope: row.scope };
  });
}

// ---------------------------------------------------------------- aprobaciones (IAM-11, HU-083)

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface RequestApprovalInput {
  /** Texto libre, declarado por quien pide — `iam` no conoce el catálogo de otro módulo. */
  actionType: string;
  payload?: Record<string, unknown>;
  reason: string;
}

export interface ApprovalRequestSummary {
  id: string;
  actionType: string;
  payload: Record<string, unknown>;
  reason: string;
  status: ApprovalStatus;
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  consumedAt: string | null;
  createdAt: string;
}

function mapApprovalRow(row: {
  id: string;
  action_type: string;
  payload: Record<string, unknown>;
  reason: string;
  status: ApprovalStatus;
  requested_by: string;
  decided_by: string | null;
  decided_at: string | null;
  consumed_at: string | null;
  created_at: string;
}): ApprovalRequestSummary {
  return {
    id: row.id,
    actionType: row.action_type,
    payload: row.payload,
    reason: row.reason,
    status: row.status,
    requestedBy: row.requested_by,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    consumedAt: row.consumed_at,
    createdAt: row.created_at,
  };
}

/** Pide una aprobación para una acción sensible de cualquier módulo. Queda `pending`. */
export async function requestApproval(
  context: IamContext,
  input: RequestApprovalInput,
): Promise<{ id: string }> {
  if (!context.userId) {
    throw new DomainError("UNAUTHENTICATED", "falta el usuario que pide la aprobación");
  }
  if (!input.actionType.trim()) {
    throw new DomainError("VALIDATION_FAILED", "actionType es obligatorio");
  }
  if (!input.reason.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el motivo es obligatorio");
  }

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO iam.approval_request (tenant_id, id, action_type, payload, reason, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        context.tenantId,
        id,
        input.actionType,
        JSON.stringify(input.payload ?? {}),
        input.reason,
        context.userId,
      ],
    );
    return { id };
  });
}

/** Aprueba o rechaza. Quien pidió no puede decidir su propio pedido. */
export async function decideApproval(
  context: IamContext,
  input: { id: string; decision: "approved" | "rejected" },
): Promise<void> {
  if (!context.userId) {
    throw new DomainError("UNAUTHENTICATED", "falta el usuario que decide");
  }
  await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT requested_by, status FROM iam.approval_request WHERE id = $1 FOR UPDATE",
      [input.id],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("NOT_FOUND", "la solicitud no existe", { id: input.id });
    }
    if (fila.status !== "pending") {
      throw new DomainError("CONFLICT", "la solicitud ya fue decidida", { id: input.id });
    }
    if (fila.requested_by === context.userId) {
      throw new DomainError("FORBIDDEN", "quien pide una aprobación no puede decidirla", {
        id: input.id,
      });
    }
    await tx.query(
      `UPDATE iam.approval_request SET status = $2, decided_by = $3, decided_at = now()
        WHERE id = $1`,
      [input.id, input.decision, context.userId],
    );
  });
}

export async function listApprovalRequests(
  context: IamContext,
  filter?: { status?: ApprovalStatus },
): Promise<ApprovalRequestSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      filter?.status
        ? "SELECT * FROM iam.approval_request WHERE status = $1 ORDER BY created_at DESC"
        : "SELECT * FROM iam.approval_request ORDER BY created_at DESC",
      filter?.status ? [filter.status] : [],
    );
    return rows.map(mapApprovalRow);
  });
}

/**
 * Exige una aprobación vigente y sin usar para `actionType`, y la consume. Es lo que la acción
 * sensible de cualquier módulo llama, desde su propio código, justo antes de ejecutarse — no es
 * una ruta HTTP. Una vez consumida, no vuelve a servir: ni para repetir la misma acción, ni para
 * ninguna otra.
 */
export async function consumeApproval(
  context: IamContext,
  input: { id: string; actionType: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT action_type, status, consumed_at FROM iam.approval_request WHERE id = $1 FOR UPDATE",
      [input.id],
    );
    const fila = rows[0];
    if (!fila || fila.action_type !== input.actionType) {
      throw new DomainError("NOT_FOUND", "no existe esa aprobación para esta acción", input);
    }
    if (fila.status !== "approved") {
      throw new DomainError("PRECONDITION_FAILED", "la acción no tiene una aprobación vigente", {
        id: input.id,
        status: fila.status,
      });
    }
    if (fila.consumed_at) {
      throw new DomainError("CONFLICT", "esa aprobación ya se usó", { id: input.id });
    }
    await tx.query("UPDATE iam.approval_request SET consumed_at = now() WHERE id = $1", [input.id]);
  });
}

// ---------------------------------------------------------------- sesiones

export interface LoginInput {
  email: string;
  password: string;
  totp?: string;
  ip?: string;
  userAgent?: string;
}

export interface LoginResult {
  token: string;
  userId: string;
  mfaRequired: boolean;
  /** IAM-03, ADR-015: tiene un margen de TOTP corriendo y todavía no lo confirmó. */
  totpEnrollmentDue: boolean;
}

export async function login(context: IamContext, input: LoginInput): Promise<LoginResult> {
  const result = await loginInTx(context, input);
  if (result === null) {
    throw new DomainError("UNAUTHENTICATED", "credenciales inválidas");
  }
  return result;
}

async function loginInTx(context: IamContext, input: LoginInput): Promise<LoginResult | null> {
  return withTenantTx(context, async (tx) => {
    const user = await tx.query(
      "SELECT id, email, status, totp_grace_until FROM iam.app_user WHERE lower(email) = lower($1)",
      [input.email],
    );
    const row = user.rows[0];

    // misma respuesta para usuario inexistente y contraseña incorrecta: no se enumera
    if (!row) {
      throw new DomainError("UNAUTHENTICATED", "credenciales inválidas");
    }
    if (row.status !== "active") {
      throw new DomainError("FORBIDDEN", "el usuario no está activo", { status: row.status });
    }

    const credential = await tx.query(
      "SELECT password_hash, failed_attempts, locked_until FROM iam.credential WHERE user_id = $1",
      [row.id],
    );
    const cred = credential.rows[0];

    if (cred?.locked_until && new Date(cred.locked_until) > new Date()) {
      throw new DomainError("FORBIDDEN", "la cuenta está bloqueada por intentos fallidos", {
        lockedUntil: cred.locked_until,
      });
    }

    const ok = await verifyPassword(cred.password_hash, input.password);
    if (!ok) {
      const attempts = (cred.failed_attempts ?? 0) + 1;
      const lockedUntil =
        attempts >= MAX_ATTEMPTS_BEFORE_LOCK ? new Date(Date.now() + 15 * 60_000) : null;
      await tx.query(
        `UPDATE iam.credential
            SET failed_attempts = $2, locked_until = $3, updated_at = now(), version = version + 1
          WHERE user_id = $1`,
        [row.id, attempts, lockedUntil],
      );
      await publishEvent(
        tx,
        createEvent({
          type: "iam.login.failed",
          tenantId: context.tenantId,
          payload: { userId: row.id, attempts, lockedUntil },
        }),
      );
      // se marca el fallo y se deja confirmar la transacción: si se lanzara acá, el contador
      // se revertiría y el bloqueo por fuerza bruta nunca ocurriría
      return null;
    }

    await tx.query(
      "UPDATE iam.credential SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1",
      [row.id],
    );

    // segundo factor
    const factor = await tx.query(
      "SELECT secret, confirmed, last_used FROM iam.mfa_factor WHERE user_id = $1 AND kind = 'totp'",
      [row.id],
    );
    const mfa = factor.rows[0];
    let mfaSatisfied = false;

    if (mfa?.confirmed) {
      if (!input.totp) {
        throw new DomainError("PRECONDITION_FAILED", "se requiere el código de segundo factor");
      }
      const step = Math.floor(Date.now() / 30_000);
      if (mfa.last_used !== null && step <= mfa.last_used) {
        throw new DomainError("UNAUTHENTICATED", "el código de segundo factor ya fue usado");
      }
      if (!authenticator.check(input.totp, mfa.secret)) {
        throw new DomainError("UNAUTHENTICATED", "código de segundo factor inválido");
      }
      await tx.query(
        "UPDATE iam.mfa_factor SET last_used = $2, updated_at = now() WHERE user_id = $1",
        [row.id, step],
      );
      mfaSatisfied = true;
    }

    const token = newOpaqueToken();
    await tx.query(
      `INSERT INTO iam.session (tenant_id, user_id, token_hash, ip, user_agent, mfa_satisfied, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $2)`,
      [
        context.tenantId,
        row.id,
        hashToken(token),
        input.ip ?? null,
        input.userAgent ?? null,
        mfaSatisfied,
      ],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "iam.user.logged_in",
        tenantId: context.tenantId,
        payload: { userId: row.id, mfa: mfaSatisfied },
      }),
    );

    return {
      token,
      userId: row.id,
      mfaRequired: Boolean(mfa?.confirmed),
      totpEnrollmentDue: !mfa?.confirmed && row.totp_grace_until !== null,
    };
  });
}

export async function revokeSession(context: IamContext, token: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "UPDATE iam.session SET revoked_at = now(), updated_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
      [hashToken(token)],
    );
  });
}

// ---------------------------------------------------------------- soporte (HU-005.4, HU-079)

/**
 * Emite un token de sesión real para "entrar como el cliente" — sin contraseña, porque quien
 * pide esto ya pasó el control de operador de `abrirSoporte`. Nunca se expone como ruta propia:
 * es, a propósito, inalcanzable salvo a través de ese flujo ya auditado.
 */
export async function issueSupportSessionToken(
  context: IamContext,
  input: { userId: string; supportSessionId: string; expiresAt: string },
): Promise<{ token: string }> {
  const token = newOpaqueToken();
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO iam.session
         (tenant_id, user_id, token_hash, mfa_satisfied, support_session_id, expires_at, created_by)
       VALUES ($1, $2, $3, true, $4, $5, $2)`,
      [context.tenantId, input.userId, hashToken(token), input.supportSessionId, input.expiresAt],
    );
  });
  return { token };
}

/** Corta de inmediato el token de una sesión de soporte, sin esperar a que venza solo. */
export async function revokeSupportSessionTokens(
  context: IamContext,
  supportSessionId: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "UPDATE iam.session SET revoked_at = now(), updated_at = now() WHERE support_session_id = $1 AND revoked_at IS NULL",
      [supportSessionId],
    );
  });
}

// ---------------------------------------------------------------- sesiones y dispositivos (IAM-05)

export interface SessionListItem {
  id: string;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  current: boolean;
}

interface SessionCursor {
  [key: string]: string;
  v: string; // last_seen_at de la última fila de la página anterior
  i: string; // id, desempate de `last_seen_at` repetido
}

/**
 * Sesiones activas del usuario, con cuál de todas es la que está haciendo el pedido. Paginada por
 * cursor (RT-10, HU-148): sin un tope de expiración automática, una sesión que nunca se cierra
 * explícitamente queda `revoked_at IS NULL` indefinidamente — la lista puede crecer sin techo.
 */
export async function listSessions(
  context: IamContext,
  userId: string,
  currentToken?: string,
  page: { limit?: number; cursor?: string } = {},
): Promise<{ sessions: SessionListItem[]; nextCursor: string | null }> {
  const currentHash = currentToken ? hashToken(currentToken) : null;
  const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
  const desde = page.cursor ? decodeCursor<SessionCursor>(page.cursor) : null;
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, ip, user_agent, created_at, last_seen_at, (token_hash = $2) AS current,
              last_seen_at::text AS last_seen_at_cursor
         FROM iam.session
        WHERE user_id = $1 AND revoked_at IS NULL
          AND ($4::text IS NULL OR (last_seen_at, id) < ($4::timestamptz, $5::uuid))
        ORDER BY last_seen_at DESC, id DESC
        LIMIT $3`,
      [userId, currentHash, limit, desde?.v ?? null, desde?.i ?? null],
    );

    const ultima = rows.at(-1) as { last_seen_at_cursor: string; id: string } | undefined;
    const nextCursor =
      rows.length === limit && ultima
        ? encodeCursor({ v: ultima.last_seen_at_cursor, i: ultima.id })
        : null;
    for (const row of rows as unknown as Record<string, unknown>[]) delete row.last_seen_at_cursor;
    return { sessions: rows, nextCursor };
  });
}

/**
 * Revoca una sesión puntual, por su id. Scopeada al propio usuario: no se puede tocar la sesión
 * de otra persona, ni siquiera para saber si existe (404 en los dos casos).
 */
export async function revokeSessionById(
  context: IamContext,
  userId: string,
  sessionId: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE iam.session SET revoked_at = now(), updated_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [sessionId, userId],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "la sesión no existe", { sessionId });
  });
}

/**
 * Revoca todas las sesiones del usuario, menos la que está haciendo el pedido — "cerrar las
 * demás", nunca "cerrarme a mí mismo sin avisar".
 */
export async function revokeAllSessions(
  context: IamContext,
  userId: string,
  currentToken: string,
): Promise<{ revoked: number }> {
  const currentHash = hashToken(currentToken);
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE iam.session SET revoked_at = now(), updated_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL AND token_hash <> $2`,
      [userId, currentHash],
    );
    return { revoked: rowCount ?? 0 };
  });
}

/**
 * Devuelve el usuario de una sesión válida, o `undefined`.
 *
 * Mira también el `status` del usuario (bug real, HU-031): antes de esta historia, dar de baja a
 * alguien no cortaba la sesión que ya tenía abierta — seguía pudiendo operar hasta 12 horas, la
 * duración de la sesión, porque esta función nunca miraba si el usuario seguía `'active'`.
 *
 * También mira `expires_at` (HU-005.4, HU-079): una sesión normal no la tiene (vive sus 12 horas
 * de siempre), pero una sesión de soporte sí — así "la sesión vence sola" se cumple en el único
 * lugar por el que pasa todo pedido autenticado, no en un reloj aparte que alguien podría olvidar.
 */
export async function sessionUser(
  context: IamContext,
  token: string,
): Promise<{ userId: string } | undefined> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.user_id FROM iam.session s
         JOIN iam.app_user u ON u.tenant_id = s.tenant_id AND u.id = s.user_id
        WHERE s.token_hash = $1
          AND s.revoked_at IS NULL
          AND s.last_seen_at > now() - ($2 || ' milliseconds')::interval
          AND (s.expires_at IS NULL OR s.expires_at > now())
          AND u.status = 'active'`,
      [hashToken(token), SESSION_TTL_MS],
    );
    const row = rows[0];
    if (!row) return undefined;
    await tx.query("UPDATE iam.session SET last_seen_at = now() WHERE token_hash = $1", [
      hashToken(token),
    ]);
    return { userId: row.user_id };
  });
}

// ---------------------------------------------------------------- segundo factor

export async function enrollTotp(context: IamContext, userId: string) {
  const secret = authenticator.generateSecret();
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO iam.mfa_factor (tenant_id, user_id, kind, secret, confirmed, created_by)
       VALUES ($1, $2, 'totp', $3, false, $2)
       ON CONFLICT (tenant_id, user_id, kind)
       DO UPDATE SET secret = EXCLUDED.secret, confirmed = false, last_used = NULL`,
      [context.tenantId, userId, secret],
    );
    return { secret, uri: authenticator.keyuri(userId, "AUREA", secret) };
  });
}

export async function confirmTotp(
  context: IamContext,
  userId: string,
  code: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT secret FROM iam.mfa_factor WHERE user_id = $1 AND kind = 'totp'",
      [userId],
    );
    const row = rows[0];
    if (!row) throw new DomainError("NOT_FOUND", "no hay factor enrolado");
    if (!authenticator.check(code, row.secret)) {
      throw new DomainError("UNAUTHENTICATED", "código inválido");
    }
    await tx.query(
      "UPDATE iam.mfa_factor SET confirmed = true, updated_at = now() WHERE user_id = $1",
      [userId],
    );
  });
}

/**
 * Apaga el segundo factor sin borrar el secreto (HU-080): el login deja de exigir el código de
 * inmediato. `enrollTotp` ya regenera el secreto y vuelve a pedir confirmación si se reactiva
 * después, así que no hace falta más que esto.
 */
export async function disableTotp(context: IamContext, userId: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "UPDATE iam.mfa_factor SET confirmed = false, last_used = NULL, updated_at = now() WHERE user_id = $1 AND kind = 'totp'",
      [userId],
    );
  });
}

/**
 * IAM-03, ADR-015: lo revisa el guardián de sesión global (`apps/api/src/server.ts`) en cada
 * solicitud de un usuario con sesión, salvo las rutas de inscripción/confirmación y logout.
 * Deliberadamente no exime `disableTotp`: si se dejara, apagar el segundo factor sería la forma
 * trivial de evitar justo lo que esta regla obliga.
 */
export async function assertTotpNotOverdue(context: IamContext, userId: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT u.totp_grace_until, COALESCE(mf.confirmed, false) AS confirmed
         FROM iam.app_user u
         LEFT JOIN iam.mfa_factor mf ON mf.user_id = u.id AND mf.kind = 'totp'
        WHERE u.id = $1`,
      [userId],
    );
    const row = rows[0];
    if (!row) return; // usuario no resuelto acá: no es este guardián el que lo rechaza
    const vencido = totpEnrollmentOverdue({
      confirmed: row.confirmed,
      graceUntil: row.totp_grace_until,
    });
    if (vencido) {
      throw new DomainError(
        "PRECONDITION_FAILED",
        "el segundo factor es obligatorio para tu rol y el margen ya venció: inscribilo antes de seguir",
      );
    }
  });
}

// ---------------------------------------------------------------- autorización

/**
 * El administrador tiene siempre **todo el catálogo vigente**, no una foto congelada del día en
 * que se creó: si no fuera así, cada permiso nuevo que se agrega dejaría a todo negocio existente
 * sin poder usarlo hasta que alguien lo repare a mano (bug real, encontrado el 2026-11-30: el
 * admin de un negocio ya existente no veía `staff.category.write` ni los otros cuatro permisos de
 * `HU-026`, porque `bootstrapAdmin` solo corre una vez, al alta del primer usuario).
 */
async function esAdmin(tx: Tx, userId: string): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM iam.role_assignment ra
       JOIN iam.role r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
      WHERE ra.user_id = $1 AND r.key = 'admin' LIMIT 1`,
    [userId],
  );
  return rows.length > 0;
}

export async function getGrants(tx: Tx, userId: string): Promise<PermissionGrant[]> {
  if (await esAdmin(tx, userId)) {
    return Object.entries(PERMISSIONS).map(([permission, definicion]) => ({
      permission,
      scope: "tenant" as Scope,
      needsReauth: definicion.sensitive ?? false,
    }));
  }

  const { rows } = await tx.query(
    `SELECT rp.permission, rp.scope, ra.branch_id, rp.needs_reauth
       FROM iam.role_assignment ra
       JOIN iam.role_permission rp ON rp.tenant_id = ra.tenant_id AND rp.role_id = ra.role_id
      WHERE ra.user_id = $1`,
    [userId],
  );
  return rows.map(
    (row: {
      permission: string;
      scope: Scope;
      branch_id: string | null;
      needs_reauth: boolean;
    }) => ({
      permission: row.permission,
      scope: row.scope,
      ...(row.branch_id ? { branchId: row.branch_id } : {}),
      needsReauth: row.needs_reauth,
    }),
  );
}

export async function authorizeForUser(
  context: IamContext,
  userId: string,
  permission: string,
  resourceBranchId?: string,
): Promise<Decision> {
  return withTenantTx(context, async (tx) => {
    const grants = await getGrants(tx, userId);
    return authorize({ grants, permission, resourceBranchId });
  });
}

// ---------------------------------------------------------------- roles

/**
 * IAM-03, ADR-015: la primera vez que alguien recibe un rol administrativo y todavía no tiene
 * TOTP confirmado, se le fija el margen de 7 días — nunca se reinicia después (un segundo rol
 * administrativo no lo extiende, y ya tener TOTP confirmado no necesita margen).
 */
async function ensureTotpGraceStarted(tx: Tx, userId: string): Promise<void> {
  await tx.query(
    `UPDATE iam.app_user SET totp_grace_until = now() + ($2 || ' milliseconds')::interval
      WHERE id = $1 AND totp_grace_until IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM iam.mfa_factor WHERE user_id = $1 AND kind = 'totp' AND confirmed
        )`,
    [userId, TOTP_GRACE_MS],
  );
}

export async function assignRole(
  context: IamContext,
  input: { userId: string; roleId: string; branchId?: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const role = await tx.query("SELECT key FROM iam.role WHERE id = $1", [input.roleId]);
    if ((role.rowCount ?? 0) === 0) {
      throw new DomainError("NOT_FOUND", "el rol no existe", { roleId: input.roleId });
    }
    if ((ADMINISTRATIVE_ROLE_KEYS as readonly string[]).includes(role.rows[0].key)) {
      await ensureTotpGraceStarted(tx, input.userId);
    }
    await tx.query(
      `INSERT INTO iam.role_assignment (tenant_id, user_id, role_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, user_id, role_id, branch_id) DO NOTHING`,
      [
        context.tenantId,
        input.userId,
        input.roleId,
        input.branchId ?? null,
        context.userId ?? null,
      ],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "iam.role.assigned",
        tenantId: context.tenantId,
        payload: { userId: input.userId, roleId: input.roleId, branchId: input.branchId ?? null },
      }),
    );
  });
}

export async function createRole(
  context: IamContext,
  input: { key: string; name: string; permissions: { permission: string; scope: Scope }[] },
): Promise<{ roleId: string }> {
  return withTenantTx(context, async (tx) => {
    const roleId = uuidv7();
    await tx.query(
      `INSERT INTO iam.role (tenant_id, id, key, name, created_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [context.tenantId, roleId, input.key, input.name, context.userId ?? null],
    );
    for (const permission of input.permissions) {
      await tx.query(
        `INSERT INTO iam.role_permission (tenant_id, role_id, permission, scope)
         VALUES ($1, $2, $3, $4)`,
        [context.tenantId, roleId, permission.permission, permission.scope],
      );
    }
    return { roleId };
  });
}

/** Impide dejar al negocio sin administrador. */
export async function assertNotLastAdminForTenant(
  context: IamContext,
  targetUserId: string,
  nextIsAdmin: boolean,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const admins = await tx.query(
      `SELECT count(DISTINCT ra.user_id)::int AS n
         FROM iam.role_assignment ra
         JOIN iam.role r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
        WHERE r.key IN ('admin', 'owner')`,
    );
    const target = await tx.query(
      `SELECT count(*)::int AS n
         FROM iam.role_assignment ra
         JOIN iam.role r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
        WHERE ra.user_id = $1 AND r.key IN ('admin', 'owner')`,
      [targetUserId],
    );
    assertNotLastAdmin({
      adminCount: admins.rows[0]?.n ?? 0,
      targetIsAdmin: (target.rows[0]?.n ?? 0) > 0,
      nextIsAdmin,
    });
  });
}

// ---------------------------------------------------------------- baja y desvinculación

/**
 * Baja y desvinculación (RRH-08): un hecho, no una ilusión.
 *
 * Deja al usuario `'disabled'` (ya rechaza un login nuevo) y revoca toda sesión abierta (con el
 * fix de `sessionUser`, deja de poder operar en el siguiente pedido, no en hasta 12 horas). Si el
 * usuario también es un profesional de agenda (`scheduling.professional.user_id`), lo desactiva y
 * libera sus turnos futuros abiertos — mismo criterio que `scheduling.changeProfessionalStatus`,
 * duplicado deliberadamente acá: los módulos no se llaman por sus archivos internos, y esto evita
 * que `iam` dependa de la API pública de `scheduling` para un caso que ya hoy se resuelve con una
 * consulta cruzada de esquema, como ya hacen `reports`, `portal` e `integrations` con `app.branch`.
 */
export async function offboardUser(
  context: IamContext,
  userId: string,
  reason: string,
): Promise<{ userId: string; unassignedAppointments: number }> {
  await assertNotLastAdminForTenant(context, userId, false);

  return withTenantTx(context, async (tx) => {
    const baja = await tx.query(
      "UPDATE iam.app_user SET status = 'disabled', updated_at = now() WHERE id = $1 RETURNING id",
      [userId],
    );
    if ((baja.rowCount ?? 0) === 0) {
      throw new DomainError("NOT_FOUND", "el usuario no existe", { userId });
    }

    await tx.query(
      "UPDATE iam.session SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [userId],
    );

    const profesionales = await tx.query(
      `UPDATE scheduling.professional SET active = false, updated_at = now()
        WHERE user_id = $1 AND active = true
        RETURNING id`,
      [userId],
    );

    let unassignedAppointments = 0;
    for (const fila of profesionales.rows as { id: string }[]) {
      const liberados = await tx.query(
        `UPDATE scheduling.appointment
            SET professional_id = NULL, updated_at = now(), version = version + 1
          WHERE professional_id = $1
            AND starts_at > now()
            AND status IN ('scheduled', 'confirmed', 'in_room')`,
        [fila.id],
      );
      unassignedAppointments += liberados.rowCount ?? 0;
    }

    await publishEvent(
      tx,
      createEvent({
        type: "iam.user.offboarded",
        tenantId: context.tenantId,
        payload: { userId, reason, unassignedAppointments },
      }),
    );

    return { userId, unassignedAppointments };
  });
}

// ---------------------------------------------------------------- arranque inicial

/** Cantidad de usuarios del negocio. */
export async function countUsers(context: IamContext): Promise<number> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT count(*)::int AS n FROM iam.app_user");
    return rows[0]?.n ?? 0;
  });
}

/**
 * Crea el rol administrador con todos los permisos del catálogo y lo asigna al primer usuario.
 * Es el único camino en el que un permiso se concede sin que alguien lo conceda.
 */
export async function bootstrapAdmin(context: IamContext, userId: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const roleId = uuidv7();
    await tx.query(
      `INSERT INTO iam.role (tenant_id, id, key, name, is_system)
       VALUES ($1, $2, 'admin', 'Administrador', true)
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [context.tenantId, roleId],
    );
    const { rows } = await tx.query("SELECT id FROM iam.role WHERE key = 'admin'");
    const realRoleId = rows[0]?.id as string;

    const { PERMISSIONS } = await import("../domain/iam.ts");
    for (const [permission, definition] of Object.entries(PERMISSIONS)) {
      await tx.query(
        `INSERT INTO iam.role_permission (tenant_id, role_id, permission, scope, needs_reauth)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (tenant_id, role_id, permission) DO NOTHING`,
        [context.tenantId, realRoleId, permission, "tenant", definition.sensitive ?? false],
      );
    }

    await tx.query(
      `INSERT INTO iam.role_assignment (tenant_id, user_id, role_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, user_id, role_id, branch_id) DO NOTHING`,
      [context.tenantId, userId, realRoleId],
    );
    await ensureTotpGraceStarted(tx, userId);
  });
}

/**
 * Siembra los roles predefinidos (`recepción`, `profesional`) de un negocio nuevo, sin asignarlos
 * a nadie: quedan listos para que el administrador los reparta. No tocan `admin`, que ya tiene
 * todo el catálogo.
 *
 * A diferencia de `bootstrapAdmin`, acá el alcance de cada permiso es el que declara el catálogo
 * (`cartera`, `branch`), no `tenant`: el sentido de estos roles es estar acotados.
 */
export async function seedDefaultRoles(context: IamContext): Promise<void> {
  await withTenantTx(context, async (tx) => {
    for (const [key, rol] of Object.entries(DEFAULT_ROLES)) {
      const roleId = uuidv7();
      await tx.query(
        `INSERT INTO iam.role (tenant_id, id, key, name, is_system)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (tenant_id, key) DO NOTHING`,
        [context.tenantId, roleId, key, rol.name],
      );
      const { rows } = await tx.query("SELECT id FROM iam.role WHERE key = $1", [key]);
      const realRoleId = rows[0]?.id as string;

      for (const permission of rol.permissions) {
        const definicion = PERMISSIONS[permission];
        if (!definicion) continue; // defensivo: un permiso mal tipeado no debe tumbar el alta
        await tx.query(
          `INSERT INTO iam.role_permission (tenant_id, role_id, permission, scope, needs_reauth)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, role_id, permission) DO NOTHING`,
          [
            context.tenantId,
            realRoleId,
            permission,
            definicion.scope,
            definicion.sensitive ?? false,
          ],
        );
      }
    }
  });
}
