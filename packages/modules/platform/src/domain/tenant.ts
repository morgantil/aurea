/**
 * Dominio de plataforma: estados del negocio, subdominios y catálogo de módulos.
 *
 * Nada de esto toca la base: son reglas puras que se pueden probar sin levantar nada.
 */
import { DomainError } from "@aurea/kernel";

export const TENANT_STATUSES = [
  "provisioning",
  "active",
  "read_only",
  "suspended",
  "closing",
  "closed",
] as const;

export type TenantStatus = (typeof TENANT_STATUSES)[number];

/** Estados que aceptan trabajo. `read_only` acepta lectura pero no escritura; `closing` sigue
 * aceptando trabajo igual que `active` — el período de gracia no es una degradación del servicio. */
export function acceptsRequests(status: TenantStatus): boolean {
  return status === "active" || status === "read_only" || status === "closing";
}

export function isWritable(status: TenantStatus): boolean {
  return status === "active" || status === "closing";
}

const TRANSITIONS: Record<TenantStatus, TenantStatus[]> = {
  provisioning: ["active", "closed"],
  // de acá ya no se pasa directo a "closed": cerrar siempre pasa por "closing" y su período de
  // gracia (HU-037/PLT-11) — "provisioning" es la excepción porque todavía no hay datos de negocio
  // que proteger con un plazo, es dar de baja un alta que falló.
  active: ["read_only", "suspended", "closing"],
  read_only: ["active", "suspended", "closing"],
  suspended: ["active", "closing"],
  // "closing" solo sale por cancelar (vuelve a "active") o porque se cumplió el plazo ("closed")
  closing: ["active", "closed"],
  closed: [],
};

export function canTransition(from: TenantStatus, to: TenantStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: TenantStatus, to: TenantStatus): void {
  if (!canTransition(from, to)) {
    throw new DomainError("PRECONDITION_FAILED", `no se puede pasar de ${from} a ${to}`, {
      from,
      to,
    });
  }
}

export const SUBDOMAIN_RE = /^[a-z0-9]([a-z0-9-]{1,28})[a-z0-9]$/;

/**
 * Valida un subdominio.
 * Se rechazan los reservados porque romperían el ruteo: `api`, `app` y `admin` son del sistema.
 */
export function assertSubdomain(subdomain: string, reserved: readonly string[]): void {
  if (!SUBDOMAIN_RE.test(subdomain)) {
    throw new DomainError("VALIDATION_FAILED", "el subdominio no es válido", {
      subdomain,
      regla: "3 a 30 caracteres, minúsculas, números y guiones, sin guiones en los extremos",
    });
  }
  if (reserved.includes(subdomain)) {
    throw new DomainError("CONFLICT", `el subdominio "${subdomain}" está reservado`, { subdomain });
  }
}

/** El host completo del negocio. En producción el dominio base viene de configuración. */
export function hostFor(subdomain: string, baseDomain = "aurea.app"): string {
  return `${subdomain}.${baseDomain}`;
}

// ---------------------------------------------------------------- módulos

export interface ModuleCatalogEntry {
  key: string;
  dependsOn: string[];
}

/**
 * Catálogo de módulos con dependencias.
 * Activar un módulo sin sus dependencias deja el sistema en un estado imposible: el módulo
 * arranca y falla en ejecución en lugar de fallar al configurar.
 */
export const MODULE_CATALOG: ModuleCatalogEntry[] = [
  { key: "platform", dependsOn: [] },
  { key: "iam", dependsOn: ["platform"] },
  { key: "org", dependsOn: ["platform"] },
  { key: "audit", dependsOn: ["platform", "iam"] },
  { key: "crm", dependsOn: ["org"] },
  { key: "catalog", dependsOn: ["org"] },
  { key: "scheduling", dependsOn: ["crm", "catalog"] },
  { key: "sales", dependsOn: ["crm", "catalog"] },
  { key: "plans", dependsOn: ["sales"] },
  { key: "finance", dependsOn: ["sales"] },
  { key: "payments", dependsOn: ["finance"] },
  { key: "records", dependsOn: ["crm"] },
  { key: "files", dependsOn: ["records"] },
  { key: "comms", dependsOn: ["crm"] },
  { key: "retention", dependsOn: ["crm"] },
  { key: "commissions", dependsOn: ["sales", "hr"] },
  { key: "inventory", dependsOn: ["catalog"] },
  { key: "hr", dependsOn: ["org"] },
  { key: "reporting", dependsOn: ["finance"] },
  { key: "ai", dependsOn: ["reporting"] },
  { key: "integrations", dependsOn: ["platform"] },
];

export function moduleEntry(key: string): ModuleCatalogEntry | undefined {
  return MODULE_CATALOG.find((entry) => entry.key === key);
}

/**
 * Valida que se pueda activar un módulo: existe y todas sus dependencias están activas.
 * Devuelve el error de dominio estable que espera el cliente.
 */
export function assertCanEnable(key: string, enabledKeys: readonly string[]): void {
  const entry = moduleEntry(key);
  if (!entry) {
    throw new DomainError("VALIDATION_FAILED", `el módulo "${key}" no existe`, { module: key });
  }
  const missing = entry.dependsOn.filter((dependency) => !enabledKeys.includes(dependency));
  if (missing.length > 0) {
    throw new DomainError("PRECONDITION_FAILED", `faltan dependencias para "${key}"`, {
      module: key,
      missing,
    });
  }
}
