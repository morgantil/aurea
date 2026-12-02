/**
 * Passkeys (IAM-04, HU-039): segundo factor o método principal, sin contraseña.
 *
 * El desafío de cada ceremonia (registro o login) se guarda en `iam.webauthn_challenge` con
 * vencimiento corto y se borra al usarse — nunca se reutiliza, ni por error ni por replay.
 */
import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, uuidv7 } from "@aurea/kernel";
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { IamContext } from "./iam.ts";
import { hashToken, newOpaqueToken } from "./iam.ts";

const CHALLENGE_TTL_MS = 5 * 60_000;

/**
 * RP ID y orígenes esperados. En desarrollo, "localhost" (excepción estándar de WebAuthn para
 * local). En producción hace falta configurar el dominio real — ningún valor por defecto sirve
 * ahí, porque el RP ID tiene que ser el dominio registrable real.
 */
function webauthnConfig(): { rpName: string; rpID: string; origins: string[] } {
  return {
    rpName: process.env.WEBAUTHN_RP_NAME ?? "AUREA",
    rpID: process.env.WEBAUTHN_RP_ID ?? "localhost",
    origins: (process.env.WEBAUTHN_ORIGINS ?? "http://localhost:3000").split(","),
  };
}

async function saveChallenge(
  context: IamContext,
  input: {
    userId?: string;
    email?: string;
    purpose: "register" | "authenticate";
    challenge: string;
  },
): Promise<string> {
  const id = uuidv7();
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
  await withTenantTx(context, (tx) =>
    tx.query(
      `INSERT INTO iam.webauthn_challenge (tenant_id, id, user_id, email, purpose, challenge, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        id,
        input.userId ?? null,
        input.email ?? null,
        input.purpose,
        input.challenge,
        expiresAt,
      ],
    ),
  );
  return id;
}

/** Consume el desafío: lo borra al leerlo, para que no se pueda reutilizar. */
async function takeChallenge(
  context: IamContext,
  challengeId: string,
  purpose: "register" | "authenticate",
): Promise<{ challenge: string; userId: string | null; email: string | null }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `DELETE FROM iam.webauthn_challenge
        WHERE id = $1 AND purpose = $2 AND expires_at > now()
        RETURNING challenge, user_id, email`,
      [challengeId, purpose],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("UNAUTHENTICATED", "el desafío venció o no existe");
    }
    return { challenge: fila.challenge, userId: fila.user_id, email: fila.email };
  });
}

// ---------------------------------------------------------------- registro

export async function startPasskeyRegistration(
  context: IamContext,
  userId: string,
): Promise<{
  challengeId: string;
  options: Awaited<ReturnType<typeof generateRegistrationOptions>>;
}> {
  const { rpName, rpID } = webauthnConfig();

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT email, full_name FROM iam.app_user WHERE id = $1", [
      userId,
    ]);
    const usuario = rows[0];
    if (!usuario) throw new DomainError("NOT_FOUND", "el usuario no existe", { userId });

    const existentes = await tx.query(
      "SELECT credential_id, transports FROM iam.passkey_credential WHERE user_id = $1 AND revoked_at IS NULL",
      [userId],
    );

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: usuario.email,
      userDisplayName: usuario.full_name,
      attestationType: "none",
      excludeCredentials: existentes.rows.map(
        (fila: { credential_id: string; transports: string | null }) => ({
          id: fila.credential_id,
          ...(fila.transports ? { transports: fila.transports.split(",") } : {}),
        }),
      ),
    });

    const challengeId = await saveChallenge(context, {
      userId,
      purpose: "register",
      challenge: options.challenge,
    });
    return { challengeId, options };
  });
}

export async function finishPasskeyRegistration(
  context: IamContext,
  userId: string,
  input: { challengeId: string; response: RegistrationResponseJSON; deviceName: string },
): Promise<{ id: string }> {
  if (!input.deviceName?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el passkey necesita un nombre de dispositivo");
  }
  const { rpID, origins } = webauthnConfig();
  const { challenge } = await takeChallenge(context, input.challengeId, "register");

  const verificacion = await verifyRegistrationResponse({
    response: input.response,
    expectedChallenge: challenge,
    expectedOrigin: origins,
    expectedRPID: rpID,
  });
  if (!verificacion.verified) {
    throw new DomainError("UNAUTHENTICATED", "no se pudo verificar el passkey");
  }

  const { credential } = verificacion.registrationInfo;
  const id = uuidv7();
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO iam.passkey_credential
         (tenant_id, id, user_id, credential_id, public_key, counter, device_name, transports, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$3)`,
      [
        context.tenantId,
        id,
        userId,
        credential.id,
        isoBase64URL.fromBuffer(credential.publicKey),
        credential.counter,
        input.deviceName.trim(),
        credential.transports?.join(",") ?? null,
      ],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "iam.passkey.registered",
        tenantId: context.tenantId,
        payload: { userId, passkeyId: id, deviceName: input.deviceName.trim() },
      }),
    );
    return { id };
  });
}

export async function listPasskeys(context: IamContext, userId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, device_name, created_at, last_used_at
         FROM iam.passkey_credential
        WHERE user_id = $1 AND revoked_at IS NULL
        ORDER BY created_at DESC`,
      [userId],
    );
    return rows;
  });
}

export async function revokePasskey(
  context: IamContext,
  userId: string,
  id: string,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE iam.passkey_credential SET revoked_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [id, userId],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "el passkey no existe", { id });
  });
}

// ---------------------------------------------------------------- login sin contraseña

export interface PasskeyLoginResult {
  token: string;
  userId: string;
}

export async function startPasskeyLogin(
  context: IamContext,
  email: string,
): Promise<{
  challengeId: string;
  options: Awaited<ReturnType<typeof generateAuthenticationOptions>>;
}> {
  const { rpID } = webauthnConfig();

  return withTenantTx(context, async (tx) => {
    const { rows: usuarios } = await tx.query(
      "SELECT id, status FROM iam.app_user WHERE lower(email) = lower($1)",
      [email],
    );
    const usuario = usuarios[0];
    // misma respuesta exista o no el usuario, igual que el login con contraseña: no se enumera
    const credenciales =
      usuario?.status === "active"
        ? await tx.query(
            "SELECT credential_id, transports FROM iam.passkey_credential WHERE user_id = $1 AND revoked_at IS NULL",
            [usuario.id],
          )
        : { rows: [] as { credential_id: string; transports: string | null }[] };

    if (credenciales.rows.length === 0) {
      throw new DomainError("UNAUTHENTICATED", "no hay passkeys registrados para ese correo");
    }

    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials: credenciales.rows.map((fila) => ({
        id: fila.credential_id,
        ...(fila.transports ? { transports: fila.transports.split(",") } : {}),
      })),
    });

    const challengeId = await saveChallenge(context, {
      email,
      purpose: "authenticate",
      challenge: options.challenge,
    });
    return { challengeId, options };
  });
}

export async function finishPasskeyLogin(
  context: IamContext,
  input: {
    challengeId: string;
    response: AuthenticationResponseJSON;
    ip?: string;
    userAgent?: string;
  },
): Promise<PasskeyLoginResult> {
  const { rpID, origins } = webauthnConfig();
  const { challenge } = await takeChallenge(context, input.challengeId, "authenticate");

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, user_id, public_key, counter, revoked_at
         FROM iam.passkey_credential WHERE credential_id = $1`,
      [input.response.id],
    );
    const fila = rows[0];
    if (!fila || fila.revoked_at) {
      throw new DomainError("UNAUTHENTICATED", "passkey desconocido o revocado");
    }

    const { rows: usuarios } = await tx.query("SELECT status FROM iam.app_user WHERE id = $1", [
      fila.user_id,
    ]);
    if (usuarios[0]?.status !== "active") {
      throw new DomainError("FORBIDDEN", "el usuario no está activo");
    }

    const verificacion = await verifyAuthenticationResponse({
      response: input.response,
      expectedChallenge: challenge,
      expectedOrigin: origins,
      expectedRPID: rpID,
      credential: {
        id: input.response.id,
        publicKey: isoBase64URL.toBuffer(fila.public_key),
        counter: Number(fila.counter),
      },
    });
    if (!verificacion.verified) {
      throw new DomainError("UNAUTHENTICATED", "no se pudo verificar el passkey");
    }

    await tx.query(
      "UPDATE iam.passkey_credential SET counter = $2, last_used_at = now() WHERE id = $1",
      [fila.id, verificacion.authenticationInfo.newCounter],
    );

    const token = newOpaqueToken();
    await tx.query(
      `INSERT INTO iam.session (tenant_id, user_id, token_hash, ip, user_agent, mfa_satisfied, created_by)
       VALUES ($1, $2, $3, $4, $5, true, $2)`,
      [context.tenantId, fila.user_id, hashToken(token), input.ip ?? null, input.userAgent ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "iam.user.logged_in",
        tenantId: context.tenantId,
        payload: { userId: fila.user_id, mfa: true, via: "passkey" },
      }),
    );

    return { token, userId: fila.user_id };
  });
}
