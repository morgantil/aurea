/**
 * Rutas de identidad.
 *
 * El middleware `requirePermission` exige un permiso declarado por ruta: si una ruta nueva no
 * lo declara, no arranca. Es la diferencia entre una política escrita y una política aplicada.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  type ApprovalStatus,
  assignRole,
  authorizeForUser,
  bootstrapAdmin,
  confirmTotp,
  countUsers,
  createRole,
  createServiceCredential,
  createUser,
  decideApproval,
  disableTotp,
  enrollTotp,
  type IamContext,
  inviteUser,
  listApprovalRequests,
  listServiceCredentials,
  listSessions,
  login,
  offboardUser,
  redeemInvite,
  redeemPasswordReset,
  requestApproval,
  requestPasswordReset,
  revokeAllSessions,
  revokeServiceCredential,
  revokeSession,
  revokeSessionById,
  SESSION_TTL_MS,
  seedDefaultRoles,
  serviceCredentialFor,
  sessionUser,
} from "../application/iam.ts";
import {
  finishPasskeyLogin,
  finishPasskeyRegistration,
  listPasskeys,
  revokePasskey,
  startPasskeyLogin,
  startPasskeyRegistration,
} from "../application/passkey.ts";
import { assertKnownPermission, type Scope } from "../domain/iam.ts";

function tenantOf(request: FastifyRequest): TenantId {
  const header = request.headers["x-tenant-id"];
  if (typeof header !== "string" || !header) {
    throw new DomainError("UNAUTHENTICATED", "falta x-tenant-id");
  }
  return header as TenantId;
}

function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : undefined;
}

/** `Secure` solo en producción (IAM-05): en `http://localhost` rompería la cookie sin servir a nadie. */
function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? " Secure;" : "";
  return `aurea_session=${token}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}

function fail(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problem = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problem.status).type("application/problem+json").send(problem);
}

export interface AuthedRequest extends FastifyRequest {
  iamUserId?: string;
  /**
   * Alcance con el que se resolvió el permiso de esta petición (CLI-08, HU-087). Un handler que
   * necesite acotar su consulta por "cartera" (solo lo propio) lo lee acá, no del header de
   * respuesta — el header es para quien depura, no para que el propio handler se lea a sí mismo.
   */
  iamEffectiveScope?: Scope | "service";
}

/**
 * Exige sesión válida y, si se indica, un permiso concreto.
 * Sin sesión: 401. Con sesión y sin permiso: 403.
 */
async function requireSession(request: AuthedRequest): Promise<string> {
  const token = bearer(request);
  if (!token) throw new DomainError("UNAUTHENTICATED", "falta el token de sesión");
  const context: IamContext = { tenantId: tenantOf(request) };
  const user = await sessionUser(context, token);
  if (!user) throw new DomainError("UNAUTHENTICATED", "sesión inválida o revocada");
  request.iamUserId = user.userId;
  return user.userId;
}

export function requirePermission(permission: string, branchParam?: string) {
  assertKnownPermission(permission);
  return async (request: AuthedRequest, reply: FastifyReply): Promise<void> => {
    const token = bearer(request);
    if (!token) throw new DomainError("UNAUTHENTICATED", "falta el token de sesión");
    const context: IamContext = { tenantId: tenantOf(request) };

    const user = await sessionUser(context, token);
    if (user) {
      request.iamUserId = user.userId;
      const query = request.query as { branchId?: string };
      const body = (request.body ?? {}) as { branchId?: string };
      const branchId =
        query.branchId ??
        body.branchId ??
        (branchParam ? (request.params as Record<string, string>)[branchParam] : undefined);

      const decision = await authorizeForUser(context, user.userId, permission, branchId);
      if (!decision.allowed) {
        throw new DomainError("FORBIDDEN", "sin permiso para esta acción", {
          permission,
          reason: decision.reason,
        });
      }
      request.iamEffectiveScope = decision.scope;
      reply.header("x-effective-scope", decision.scope);
      return;
    }

    // credencial de servicio (IAM-13, HU-082): sin sesión de usuario, el alcance declarado
    // reemplaza al rol — ni `authorizeForUser` ni la sucursal entran en juego.
    const credencial = await serviceCredentialFor(context, token);
    if (!credencial) throw new DomainError("UNAUTHENTICATED", "sesión inválida o revocada");
    if (!credencial.scope.includes(permission)) {
      throw new DomainError("FORBIDDEN", "fuera del alcance declarado de la credencial", {
        permission,
      });
    }
    request.iamEffectiveScope = "service";
    reply.header("x-effective-scope", "service");
  };
}

export async function iamRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/auth/login", async (request, reply) => {
    try {
      const context: IamContext = { tenantId: tenantOf(request) };
      const body = request.body as { email?: string; password?: string; totp?: string };
      if (!body?.email || !body?.password) {
        throw new DomainError("VALIDATION_FAILED", "email y password son obligatorios");
      }
      const result = await login(context, {
        email: body.email,
        password: body.password,
        ...(body.totp ? { totp: body.totp } : {}),
        ...(request.ip ? { ip: request.ip } : {}),
        ...(request.headers["user-agent"] ? { userAgent: request.headers["user-agent"] } : {}),
      });
      reply.header("set-cookie", sessionCookie(result.token));
      // el token va en la cookie (navegador) y en el cuerpo (clientes de API y pruebas)
      reply.send({
        userId: result.userId,
        token: result.token,
        mfaRequired: result.mfaRequired,
        totpEnrollmentDue: result.totpEnrollmentDue,
      });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/auth/logout", async (request, reply) => {
    try {
      const token = bearer(request);
      if (!token) throw new DomainError("UNAUTHENTICATED", "falta el token de sesión");
      await revokeSession({ tenantId: tenantOf(request) }, token);
      reply.send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/auth/me", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      reply.send({ userId });
    } catch (error) {
      fail(reply, error);
    }
  });

  // ---------------------------------------------------------------- invitaciones y recuperación (IAM-08/09, HU-081)

  /** Usa el enlace de invitación: sin sesión, es justamente cómo se consigue una. */
  app.post("/v1/auth/invite/redeem", async (request, reply) => {
    try {
      const context: IamContext = { tenantId: tenantOf(request) };
      const body = request.body as { token?: string; password?: string };
      if (!body?.token || !body?.password) {
        throw new DomainError("VALIDATION_FAILED", "token y password son obligatorios");
      }
      reply.send(await redeemInvite(context, { token: body.token, password: body.password }));
    } catch (error) {
      fail(reply, error);
    }
  });

  /**
   * Pide recuperar la contraseña: siempre la misma respuesta, exista o no el correo (`IAM-09`,
   * "no revela si el correo existe").
   */
  app.post("/v1/auth/password-reset/request", async (request, reply) => {
    try {
      const context: IamContext = { tenantId: tenantOf(request) };
      const body = request.body as { email?: string };
      if (!body?.email) throw new DomainError("VALIDATION_FAILED", "email es obligatorio");
      await requestPasswordReset(context, body.email);
      reply.send({ sent: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/auth/password-reset/redeem", async (request, reply) => {
    try {
      const context: IamContext = { tenantId: tenantOf(request) };
      const body = request.body as { token?: string; password?: string };
      if (!body?.token || !body?.password) {
        throw new DomainError("VALIDATION_FAILED", "token y password son obligatorios");
      }
      reply.send(
        await redeemPasswordReset(context, { token: body.token, password: body.password }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  // ---------------------------------------------------------------- sesiones y dispositivos (IAM-05)

  app.get("/v1/iam/sessions", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const token = bearer(request);
      const query = request.query as { limit?: string; cursor?: string };
      reply.send(
        await listSessions({ tenantId: tenantOf(request) }, userId, token, {
          ...(query.limit ? { limit: Number(query.limit) } : {}),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.delete("/v1/iam/sessions/:id", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const { id } = request.params as { id: string };
      await revokeSessionById({ tenantId: tenantOf(request) }, userId, id);
      reply.send({ id, revoked: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/sessions/revoke-all", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const token = bearer(request);
      if (!token) throw new DomainError("UNAUTHENTICATED", "falta el token de sesión");
      reply.send(await revokeAllSessions({ tenantId: tenantOf(request) }, userId, token));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Sonda de autorización: permite probar la matriz de permisos de forma explícita. */
  app.get("/v1/iam/can", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const query = request.query as { permission?: string; branchId?: string };
      if (!query.permission) {
        throw new DomainError("VALIDATION_FAILED", "indicá ?permission=");
      }
      const decision = await authorizeForUser(
        { tenantId: tenantOf(request) },
        userId,
        query.permission,
        query.branchId,
      );
      reply.send(decision);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/users", async (request, reply) => {
    try {
      const context: IamContext = { tenantId: tenantOf(request) };
      const isFirst = (await countUsers(context)) === 0;
      // el primer usuario del negocio se crea sin sesión: es el arranque inicial
      if (!isFirst) await requirePermission("iam.user.write")(request as AuthedRequest, reply);
      const body = request.body as { email?: string; fullName?: string; password?: string };
      if (!body?.email || !body?.fullName || !body?.password) {
        throw new DomainError("VALIDATION_FAILED", "email, fullName y password son obligatorios");
      }
      const result = await createUser(context, {
        email: body.email,
        fullName: body.fullName,
        password: body.password,
      });
      if (isFirst) {
        await bootstrapAdmin(context, result.userId);
        await seedDefaultRoles(context);
      }
      reply.code(201).send({ ...result, bootstrap: isFirst });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Invita a un correo (IAM-08): mismo permiso que crear un usuario directo. */
  app.post("/v1/iam/invites", async (request, reply) => {
    try {
      await requirePermission("iam.user.write")(request as AuthedRequest, reply);
      const context: IamContext = { tenantId: tenantOf(request) };
      const body = request.body as { email?: string; fullName?: string };
      if (!body?.email || !body?.fullName) {
        throw new DomainError("VALIDATION_FAILED", "email y fullName son obligatorios");
      }
      reply
        .code(201)
        .send(await inviteUser(context, { email: body.email, fullName: body.fullName }));
    } catch (error) {
      fail(reply, error);
    }
  });

  // ---------------------------------------------------------------- credenciales de servicio (IAM-13, HU-082)

  /** Crea una credencial de servicio. El token completo se devuelve una sola vez, acá. */
  app.post("/v1/iam/service-credentials", async (request, reply) => {
    try {
      await requirePermission("iam.service_credential.write")(request as AuthedRequest, reply);
      const context: IamContext = { tenantId: tenantOf(request) };
      const body = request.body as { name?: string; scope?: string[]; expiresInMs?: number };
      if (!body?.name || !Array.isArray(body.scope) || typeof body.expiresInMs !== "number") {
        throw new DomainError("VALIDATION_FAILED", "name, scope y expiresInMs son obligatorios");
      }
      reply.code(201).send(
        await createServiceCredential(context, {
          name: body.name,
          scope: body.scope,
          expiresInMs: body.expiresInMs,
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Lista las credenciales de servicio, sin el token — nunca se puede volver a ver. */
  app.get("/v1/iam/service-credentials", async (request, reply) => {
    try {
      await requirePermission("iam.service_credential.write")(request as AuthedRequest, reply);
      const context: IamContext = { tenantId: tenantOf(request) };
      reply.send(await listServiceCredentials(context));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Revoca una credencial de servicio: deja de funcionar en la siguiente llamada. */
  app.post("/v1/iam/service-credentials/:id/revoke", async (request, reply) => {
    try {
      await requirePermission("iam.service_credential.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const context: IamContext = { tenantId: tenantOf(request) };
      await revokeServiceCredential(context, id);
      reply.code(204).send();
    } catch (error) {
      fail(reply, error);
    }
  });

  // ---------------------------------------------------------------- aprobaciones (IAM-11, HU-083)

  /** Pide una aprobación para una acción sensible de cualquier módulo. Solo exige sesión. */
  app.post("/v1/iam/approvals", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const context: IamContext = { tenantId: tenantOf(request), userId: userId as UserId };
      const body = request.body as {
        actionType?: string;
        payload?: Record<string, unknown>;
        reason?: string;
      };
      if (!body?.actionType || !body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "actionType y reason son obligatorios");
      }
      reply.code(201).send(
        await requestApproval(context, {
          actionType: body.actionType,
          reason: body.reason,
          ...(body.payload ? { payload: body.payload } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Lista las solicitudes de aprobación: puede exponer datos de la acción pedida. */
  app.get("/v1/iam/approvals", async (request, reply) => {
    try {
      await requirePermission("iam.approval.decide")(request as AuthedRequest, reply);
      const context: IamContext = { tenantId: tenantOf(request) };
      const query = request.query as { status?: ApprovalStatus };
      reply.send(
        await listApprovalRequests(context, query.status ? { status: query.status } : undefined),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Aprueba o rechaza. Quien pidió no puede decidir su propio pedido (lo exige el dominio). */
  app.post("/v1/iam/approvals/:id/decide", async (request, reply) => {
    try {
      await requirePermission("iam.approval.decide")(request as AuthedRequest, reply);
      const userId = (request as AuthedRequest).iamUserId;
      if (!userId) throw new DomainError("UNAUTHENTICATED", "falta el usuario que decide");
      const { id } = request.params as { id: string };
      const body = request.body as { decision?: "approved" | "rejected" };
      if (body?.decision !== "approved" && body?.decision !== "rejected") {
        throw new DomainError("VALIDATION_FAILED", "decision debe ser approved o rejected");
      }
      const context: IamContext = { tenantId: tenantOf(request), userId: userId as UserId };
      await decideApproval(context, { id, decision: body.decision });
      reply.code(204).send();
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Baja y desvinculación (RRH-08): corta el acceso de verdad, no solo impide uno nuevo. */
  app.post("/v1/iam/users/:id/offboard", async (request, reply) => {
    try {
      await requirePermission("iam.user.offboard")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      if (!body?.reason?.trim()) {
        throw new DomainError("VALIDATION_FAILED", "reason es obligatorio");
      }
      const context: IamContext = { tenantId: tenantOf(request) };
      reply.send(await offboardUser(context, id, body.reason));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/roles", async (request, reply) => {
    try {
      await requirePermission("iam.role.write")(request as AuthedRequest, reply);
      const body = request.body as {
        key?: string;
        name?: string;
        permissions?: { permission: string; scope: string }[];
      };
      if (!body?.key || !body?.name || !Array.isArray(body.permissions)) {
        throw new DomainError("VALIDATION_FAILED", "key, name y permissions son obligatorios");
      }
      for (const permission of body.permissions) assertKnownPermission(permission.permission);
      const result = await createRole(
        { tenantId: tenantOf(request) },
        {
          key: body.key,
          name: body.name,
          permissions: body.permissions.map((permission) => ({
            permission: permission.permission,
            scope: permission.scope as never,
          })),
        },
      );
      reply.code(201).send(result);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/assignments", async (request, reply) => {
    try {
      await requirePermission("iam.role.write")(request as AuthedRequest, reply);
      const body = request.body as { userId?: string; roleId?: string; branchId?: string };
      if (!body?.userId || !body?.roleId) {
        throw new DomainError("VALIDATION_FAILED", "userId y roleId son obligatorios");
      }
      await assignRole(
        { tenantId: tenantOf(request) },
        {
          userId: body.userId,
          roleId: body.roleId,
          ...(body.branchId ? { branchId: body.branchId } : {}),
        },
      );
      reply.code(201).send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/mfa/enroll", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      reply.send(await enrollTotp({ tenantId: tenantOf(request) }, userId));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/mfa/confirm", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const body = request.body as { code?: string };
      if (!body?.code) throw new DomainError("VALIDATION_FAILED", "code es obligatorio");
      await confirmTotp({ tenantId: tenantOf(request) }, userId, body.code);
      reply.send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Apaga el segundo factor propio (HU-080): el login deja de exigirlo de inmediato. */
  app.post("/v1/iam/mfa/disable", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      await disableTotp({ tenantId: tenantOf(request) }, userId);
      reply.send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  // ---------------------------------------------------------------- passkeys (IAM-04, HU-039)

  app.post("/v1/iam/passkeys/register/options", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      reply.send(await startPasskeyRegistration({ tenantId: tenantOf(request) }, userId));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/iam/passkeys/register/verify", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const body = request.body as {
        challengeId?: string;
        response?: unknown;
        deviceName?: string;
      };
      if (!body?.challengeId || !body?.response || !body?.deviceName) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del passkey");
      }
      reply.code(201).send(
        await finishPasskeyRegistration({ tenantId: tenantOf(request) }, userId, {
          challengeId: body.challengeId,
          // la forma exacta la valida la librería al verificar la firma, no hace falta repetirlo acá
          response: body.response as Parameters<typeof finishPasskeyRegistration>[2]["response"],
          deviceName: body.deviceName,
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/iam/passkeys", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      reply.send({ passkeys: await listPasskeys({ tenantId: tenantOf(request) }, userId) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.delete("/v1/iam/passkeys/:id", async (request, reply) => {
    try {
      const userId = await requireSession(request as AuthedRequest);
      const { id } = request.params as { id: string };
      await revokePasskey({ tenantId: tenantOf(request) }, userId, id);
      reply.send({ id, revoked: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Login sin contraseña: no hay sesión todavía, solo el tenant y el correo. */
  app.post("/v1/auth/passkey/options", async (request, reply) => {
    try {
      const body = request.body as { email?: string };
      if (!body?.email) throw new DomainError("VALIDATION_FAILED", "email es obligatorio");
      reply.send(await startPasskeyLogin({ tenantId: tenantOf(request) }, body.email));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/auth/passkey/verify", async (request, reply) => {
    try {
      const body = request.body as { challengeId?: string; response?: unknown };
      if (!body?.challengeId || !body?.response) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del passkey");
      }
      const result = await finishPasskeyLogin(
        { tenantId: tenantOf(request) },
        {
          challengeId: body.challengeId,
          response: body.response as Parameters<typeof finishPasskeyLogin>[1]["response"],
          ...(request.ip ? { ip: request.ip } : {}),
          ...(request.headers["user-agent"] ? { userAgent: request.headers["user-agent"] } : {}),
        },
      );
      reply.header("set-cookie", sessionCookie(result.token));
      reply.send({ userId: result.userId, token: result.token });
    } catch (error) {
      fail(reply, error);
    }
  });
}
