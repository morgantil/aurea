/**
 * Errores como problem+json (RFC 9457).
 *
 * El cliente recibe un código estable que puede interpretar; el detalle interno queda en el
 * registro y nunca viaja en la respuesta.
 */
import { DomainError, isDomainError } from "./result.ts";

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string | undefined;
  instance?: string | undefined;
  requestId?: string | undefined;
}

const STATUS_BY_CODE: Record<string, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PRECONDITION_FAILED: 412,
  PROVIDER_REJECTED: 502,
  MONEY_CURRENCY_MISMATCH: 422,
  MONEY_INVALID_AMOUNT: 422,
  PRORATE_INVALID_INPUT: 422,
  MODULE_DUPLICATED: 500,
  MODULE_MISSING_DEPENDENCY: 500,
  MODULE_CIRCULAR_DEPENDENCY: 500,
  CONFIG_INVALID: 500,
  INTERNAL: 500,
};

const TITLES: Record<string, string> = {
  VALIDATION_FAILED: "Datos inválidos",
  UNAUTHENTICATED: "No autenticado",
  FORBIDDEN: "Sin permiso",
  NOT_FOUND: "No encontrado",
  CONFLICT: "Conflicto",
  PRECONDITION_FAILED: "Condición previa no cumplida",
  PROVIDER_REJECTED: "Proveedor externo rechazó la operación",
  INTERNAL: "Error interno",
};

export function statusForCode(code: string): number {
  return STATUS_BY_CODE[code] ?? 500;
}

/**
 * Convierte cualquier error en un problem+json.
 * En producción, un error desconocido nunca revela su mensaje.
 */
export function toProblem(
  error: unknown,
  options: { requestId?: string; instance?: string; production?: boolean } = {},
): ProblemDetails {
  const { requestId, instance, production = false } = options;

  if (isDomainError(error)) {
    const problem: ProblemDetails = {
      type: `https://aurea.app/errors/${error.code.toLowerCase()}`,
      title: TITLES[error.code] ?? "Error",
      status: statusForCode(error.code),
      code: error.code,
      detail: error.message,
    };
    if (instance) problem.instance = instance;
    if (requestId) problem.requestId = requestId;
    return problem;
  }

  return {
    type: "https://aurea.app/errors/internal",
    title: "Error interno",
    status: 500,
    code: "INTERNAL",
    detail: production ? undefined : String(error),
    ...(instance ? { instance } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

/** Verifica si un código corresponde a un fallo del servidor. */
export function isServerError(error: unknown): boolean {
  if (!isDomainError(error)) return true;
  return statusForCode(error.code) >= 500;
}

export function problemToJson(problem: ProblemDetails): string {
  return JSON.stringify({ ...problem, type: problem.type });
}

export { DomainError };
