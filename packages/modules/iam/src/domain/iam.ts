/**
 * Dominio de identidad: política de contraseñas, permisos con alcance y reglas de rol.
 *
 * Ninguna de estas funciones toca la base ni depende de una librería de criptografía:
 * las decisiones se pueden probar en milisegundos.
 */
import { DomainError } from "@aurea/kernel";

// ---------------------------------------------------------------- contraseñas

export const PASSWORD_MIN_LENGTH = 12;

/**
 * Contraseñas filtradas de ejemplo. En producción se consulta un servicio (k-anonimato);
 * acá alcanza con una lista local para que la regla exista y se pruebe.
 */
const BREACHED = new Set([
  "password1234",
  "contraseña123",
  "123456789012",
  "qwertyuiop12",
  "administrador1",
  "aurea1234567",
]);

export interface PasswordPolicyResult {
  ok: boolean;
  reasons: string[];
}

/**
 * Política por longitud y no por composición: exigir símbolos produce contraseñas peores.
 * Se rechazan las filtradas conocidas y las que repiten el correo.
 */
export function checkPassword(password: string, email?: string): PasswordPolicyResult {
  const reasons: string[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) {
    reasons.push(`debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`);
  }
  if (BREACHED.has(password.toLowerCase())) {
    reasons.push("está en la lista de contraseñas filtradas");
  }
  if (email && password.toLowerCase().includes(email.split("@")[0]!.toLowerCase())) {
    reasons.push("no puede contener el correo");
  }
  if (/^(.)\1+$/.test(password)) {
    reasons.push("no puede ser un solo carácter repetido");
  }

  return { ok: reasons.length === 0, reasons };
}

export function assertPassword(password: string, email?: string): void {
  const result = checkPassword(password, email);
  if (!result.ok) {
    throw new DomainError("VALIDATION_FAILED", "la contraseña no cumple la política", {
      reasons: result.reasons,
    });
  }
}

// ---------------------------------------------------------------- permisos

export const SCOPES = ["self", "cartera", "branch", "branches", "tenant"] as const;
export type Scope = (typeof SCOPES)[number];

export interface PermissionGrant {
  permission: string;
  scope: Scope;
  branchId?: string;
  needsReauth?: boolean;
}

export type Decision =
  | { allowed: true; scope: Scope; needsReauth: boolean }
  | { allowed: false; reason: string };

/**
 * Decide si un usuario puede ejecutar una acción sobre un recurso.
 *
 * Regla de oro: si el permiso no está, se niega. No hay "permitido por defecto" en ninguna parte.
 */
export function authorize(input: {
  grants: PermissionGrant[];
  permission: string;
  /** Sucursal del recurso que se quiere tocar. */
  resourceBranchId?: string | undefined;
  /** Sucursal activa de la sesión. */
  sessionBranchId?: string | undefined;
}): Decision {
  const { grants, permission, resourceBranchId, sessionBranchId } = input;
  const matching = grants.filter((grant) => grant.permission === permission);

  if (matching.length === 0) {
    return { allowed: false, reason: "sin permiso" };
  }

  // alcance de negocio: todo
  const tenantWide = matching.find((grant) => grant.scope === "tenant");
  if (tenantWide) {
    return { allowed: true, scope: "tenant", needsReauth: tenantWide.needsReauth ?? false };
  }

  // alcance por sucursales asignadas
  const branchGrants = matching.filter((grant) => grant.scope === "branch");
  if (branchGrants.length > 0) {
    const target = resourceBranchId ?? sessionBranchId;
    if (!target) {
      return { allowed: false, reason: "no se indicó la sucursal del recurso" };
    }
    const match = branchGrants.find((grant) => grant.branchId === target);
    if (match) {
      return { allowed: true, scope: "branch", needsReauth: match.needsReauth ?? false };
    }
    return { allowed: false, reason: "el recurso es de otra sucursal" };
  }

  // alcances personales: se resuelven en el repositorio con el alcance devuelto
  const personal = matching.find((grant) => grant.scope === "cartera" || grant.scope === "self");
  if (personal) {
    return { allowed: true, scope: personal.scope, needsReauth: personal.needsReauth ?? false };
  }

  return { allowed: false, reason: "sin alcance aplicable" };
}

/** Catálogo declarado en código: cada módulo declara sus permisos. */
export const PERMISSIONS: Record<
  string,
  { description: string; scope: Scope; sensitive?: boolean }
> = {
  "org.legal_entity.read": { description: "Ver entidades legales", scope: "tenant" },
  "org.legal_entity.write": { description: "Crear y editar entidades legales", scope: "tenant" },
  "org.branch.read": { description: "Ver sucursales", scope: "tenant" },
  "org.branch.write": { description: "Crear y editar sucursales", scope: "tenant" },
  "org.setting.read": { description: "Ver configuración", scope: "tenant" },
  "org.setting.write": { description: "Cambiar configuración", scope: "tenant" },
  "iam.user.read": { description: "Ver usuarios", scope: "tenant" },
  "iam.user.write": { description: "Invitar y editar usuarios", scope: "tenant" },
  "iam.role.write": { description: "Crear y asignar roles", scope: "tenant", sensitive: true },
  "finance.cash.close": { description: "Cerrar caja", scope: "branch" },
  "finance.cash.reopen": { description: "Reabrir caja", scope: "branch", sensitive: true },
  "finance.payment.reverse": { description: "Anular un cobro", scope: "branch", sensitive: true },
  "sales.quote.create": { description: "Crear presupuestos", scope: "cartera" },
  "sales.quote.convert": { description: "Convertir presupuesto en venta", scope: "cartera" },
  "reporting.export": { description: "Exportar reportes", scope: "tenant", sensitive: true },
};

export function isKnownPermission(permission: string): boolean {
  return Object.hasOwn(PERMISSIONS, permission);
}

export function assertKnownPermission(permission: string): void {
  if (!isKnownPermission(permission)) {
    throw new DomainError("VALIDATION_FAILED", `permiso desconocido: ${permission}`, {
      permission,
    });
  }
}

// ---------------------------------------------------------------- último administrador

/**
 * Un negocio sin administrador queda sin quien lo gobierne.
 * Desactivar o degradar al último admin es un error, no una advertencia.
 */
export function assertNotLastAdmin(input: {
  adminCount: number;
  targetIsAdmin: boolean;
  nextIsAdmin: boolean;
}): void {
  const { adminCount, targetIsAdmin, nextIsAdmin } = input;
  if (targetIsAdmin && !nextIsAdmin && adminCount <= 1) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "no se puede degradar al último administrador del negocio",
      { adminCount },
    );
  }
}
