/**
 * Módulo de identidad y acceso.
 */

export {
  assignRole,
  authorizeForUser,
  type CreateUserInput,
  confirmTotp,
  countUsers,
  createRole,
  createUser,
  enrollTotp,
  getGrants,
  hashPassword,
  hashToken,
  type IamContext,
  type LoginInput,
  type LoginResult,
  listSessions,
  login,
  newOpaqueToken,
  offboardUser,
  revokeAllSessions,
  revokeSession,
  revokeSessionById,
  type SessionListItem,
  SESSION_TTL_MS,
  sessionUser,
  verifyPassword,
} from "./src/application/iam.ts";
export {
  finishPasskeyLogin,
  finishPasskeyRegistration,
  listPasskeys,
  type PasskeyLoginResult,
  revokePasskey,
  startPasskeyLogin,
  startPasskeyRegistration,
} from "./src/application/passkey.ts";
export {
  assertKnownPermission,
  assertNotLastAdmin,
  assertPassword,
  authorize,
  checkPassword,
  DEFAULT_ROLES,
  type Decision,
  isKnownPermission,
  PERMISSIONS,
  type PermissionGrant,
  SCOPES,
  type Scope,
} from "./src/domain/iam.ts";
export { type AuthedRequest, iamRoutes, requirePermission } from "./src/interface/routes.ts";
