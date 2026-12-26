/**
 * Dominio de organización.
 *
 * Reglas puras: jerarquía negocio → entidad legal → sucursal, resolución de configuración en
 * cascada y diccionario de terminología. Nada toca la base.
 */
import { DomainError } from "@aurea/kernel";

// ---------------------------------------------------------------- sucursales

export interface BranchInput {
  name: string;
  legalEntityId: string;
  timeZone: string;
  fiscalPoint?: string;
  address?: string;
}

const TZ_RE = /^[A-Za-z]+\/[A-Za-z_]+(\/[A-Za-z_]+)?$/;

/**
 * Valida una sucursal antes de crearla.
 * Una sucursal sin entidad legal no existe: no hay a quién facturar.
 */
export function assertBranchInput(input: BranchInput): void {
  if (!input.name.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la sucursal necesita un nombre");
  }
  if (!input.legalEntityId) {
    throw new DomainError("VALIDATION_FAILED", "la sucursal necesita una entidad legal");
  }
  if (!TZ_RE.test(input.timeZone)) {
    throw new DomainError("VALIDATION_FAILED", "zona horaria inválida", {
      timeZone: input.timeZone,
      regla: "formato IANA, por ejemplo America/Argentina/Buenos_Aires",
    });
  }
}

/**
 * Una sucursal con datos asociados no se borra: se desactiva.
 * Borrarla dejaría turnos y ventas apuntando a la nada.
 */
export function assertCanDeleteBranch(dataCount: number): void {
  if (dataCount > 0) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "la sucursal tiene datos asociados: desactivala en lugar de borrarla",
      { dataCount },
    );
  }
}

/**
 * Tampoco se desactiva (ORG-02) una sucursal con turnos futuros sin resolver: dejaría pacientes
 * con un turno agendado en una sucursal que ya no pueden usar.
 */
export function assertCanDeactivateBranch(hasFutureAppointments: boolean): void {
  if (hasFutureAppointments) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "la sucursal tiene turnos futuros: reagendalos o cancelalos antes de desactivarla",
    );
  }
}

// ---------------------------------------------------------------- feriados

export interface HolidayInput {
  day: string;
  name: string;
  country?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida un feriado antes de crearlo. Sin fecha ni nombre, no hay nada que bloquear. */
export function assertHolidayInput(input: HolidayInput): void {
  if (!DATE_RE.test(input.day)) {
    throw new DomainError("VALIDATION_FAILED", "la fecha del feriado es inválida", {
      day: input.day,
    });
  }
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el feriado necesita un nombre");
  }
}

// ---------------------------------------------------------------- configuración

export type ScopeType = "platform" | "tenant" | "branch";

export interface SettingRow {
  scopeType: ScopeType;
  scopeId: string;
  key: string;
  value: unknown;
}

export interface ResolvedSetting {
  key: string;
  value: unknown;
  /** De dónde salió el valor: es la mitad del valor de esta función. */
  source: ScopeType | "default";
}

const PRECEDENCE: ScopeType[] = ["branch", "tenant", "platform"];

/**
 * Resuelve una clave en cascada: gana el alcance más específico.
 * Devuelve también el origen, porque un valor sin origen no se puede auditar.
 */
export function resolveSetting(input: {
  key: string;
  branchId?: string | undefined;
  rows: SettingRow[];
  defaultValue?: unknown | undefined;
}): ResolvedSetting {
  const { key, branchId, rows, defaultValue } = input;

  for (const scope of PRECEDENCE) {
    const candidates = rows.filter((row) => row.key === key && row.scopeType === scope);
    if (candidates.length === 0) continue;

    if (scope === "branch") {
      const match = candidates.find((row) => row.scopeId === branchId);
      if (match) return { key, value: match.value, source: "branch" };
      continue;
    }

    const match = candidates[0] as SettingRow;
    return { key, value: match.value, source: scope };
  }

  if (defaultValue !== undefined) {
    return { key, value: defaultValue, source: "default" };
  }
  throw new DomainError("NOT_FOUND", `la configuración "${key}" no está definida`, { key });
}

/**
 * País y moneda del negocio (HU-127): únicas dos claves de `app.setting` con valores restringidos
 * hoy a una sola opción (Argentina/ARS) — el resto de las claves no se valida, igual que antes.
 * Habilitar un país/moneda nuevo es extender esta lista, nada más de la arquitectura cambia.
 */
const VALORES_SOPORTADOS: Record<string, ReadonlySet<string>> = {
  "org.country": new Set(["AR"]),
  "finance.currency": new Set(["ARS"]),
};

export function assertSettingValue(key: string, value: unknown): void {
  const soportados = VALORES_SOPORTADOS[key];
  if (!soportados) return;
  if (typeof value !== "string" || !soportados.has(value)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      `"${String(value)}" no es un valor soportado para "${key}" (válidos: ${[...soportados].join(", ")})`,
      { key, value },
    );
  }
}

// ---------------------------------------------------------------- terminología

/** Valores por defecto del núcleo; cada pack puede cambiarlos. */
export const DEFAULT_TERMINOLOGY: Record<string, string> = {
  "party.singular": "Cliente",
  "party.plural": "Clientes",
  "appointment.singular": "Turno",
  "appointment.plural": "Turnos",
  "resource.singular": "Recurso",
  "resource.plural": "Recursos",
  "professional.singular": "Profesional",
  "professional.plural": "Profesionales",
  "service.singular": "Servicio",
  "service.plural": "Servicios",
};

/**
 * Traduce una clave usando los valores del negocio y, si no está, el valor por defecto.
 * Un pack de estética dirá "Paciente" donde el núcleo dice "Cliente".
 */
export function resolveTerminology(
  key: string,
  tenantValues: Record<string, string>,
  defaults: Record<string, string> = DEFAULT_TERMINOLOGY,
): string {
  const value = tenantValues[key] ?? defaults[key];
  if (value === undefined) {
    throw new DomainError("NOT_FOUND", `no hay término para "${key}"`, { key });
  }
  return value;
}

// ---------------------------------------------------------------- numeraciones

/**
 * Formatea un número de documento con prefijo y relleno.
 * La numeración es por sucursal: dos sucursales pueden emitir el mismo número.
 */
export function formatSequence(prefix: string, value: bigint, padding = 8): string {
  return `${prefix}-${value.toString().padStart(padding, "0")}`;
}

// ---------------------------------------------------------------- certificado fiscal (COB-08)

export type CertificateStatus = "sin_certificado" | "vigente" | "por_vencer" | "vencido";

/**
 * Estado del certificado fiscal de una entidad legal (COB-08, HU-120): sin configurar, vencido,
 * por vencer dentro de `noticeDays`, o vigente. Mismo criterio que `inventory.lotStatus`
 * (`HU-101`) — vence al terminar su día, el mismo día todavía sirve.
 */
export function certificateStatus(
  expiresAt: string | null,
  noticeDays: number,
  asOf: Date = new Date(),
): CertificateStatus {
  if (!expiresAt) return "sin_certificado";
  const hoy = asOf.toISOString().slice(0, 10);
  if (hoy > expiresAt.slice(0, 10)) return "vencido";
  const avisoDesde = new Date(`${expiresAt}T00:00:00.000Z`);
  avisoDesde.setUTCDate(avisoDesde.getUTCDate() - noticeDays);
  return hoy >= avisoDesde.toISOString().slice(0, 10) ? "por_vencer" : "vigente";
}

/** Sin certificado vigente no se emite (COB-08): "por vencer" todavía permite, es un aviso. */
export function canIssueInvoice(status: CertificateStatus): boolean {
  return status === "vigente" || status === "por_vencer";
}
