/**
 * Dominio de fichas clínicas.
 *
 * Reglas puras sobre contenido, firma y acceso. La inmutabilidad la garantiza la base; acá se
 * decide qué se puede hacer y qué no antes de intentarlo.
 */
import { DomainError } from "@aurea/kernel";

export type RecordStatus = "draft" | "signed" | "amended";

export interface TemplateField {
  key: string;
  label: string;
  type: "text" | "number" | "boolean" | "date" | "select";
  required: boolean;
  options?: string[];
}

export interface TemplateDefinition {
  fields: TemplateField[];
}

/**
 * Valida el contenido contra la plantilla.
 * Los campos desconocidos se rechazan: un dato que la plantilla no define no se puede mostrar
 * ni auditar después.
 */
export function validateContent(
  template: TemplateDefinition,
  content: Record<string, unknown>,
): { missing: string[]; unknown: string[] } {
  const claves = new Set(template.fields.map((campo) => campo.key));
  const missing = template.fields
    .filter((campo) => campo.required)
    .filter((campo) => {
      const valor = content[campo.key];
      // un campo con solo espacios está vacío: no cuenta como respuesta
      if (typeof valor === "string") return valor.trim() === "";
      return valor === undefined || valor === null;
    })
    .map((campo) => campo.key);
  const unknown = Object.keys(content).filter((clave) => !claves.has(clave));
  return { missing, unknown };
}

export function assertContentValid(
  template: TemplateDefinition,
  content: Record<string, unknown>,
): void {
  const { missing, unknown } = validateContent(template, content);
  if (missing.length > 0) {
    throw new DomainError("VALIDATION_FAILED", "faltan campos obligatorios de la ficha", {
      missing,
    });
  }
  if (unknown.length > 0) {
    throw new DomainError("VALIDATION_FAILED", "la ficha tiene campos que la plantilla no define", {
      unknown,
    });
  }
}

/** Solo un borrador se edita. Una ficha firmada se enmienda. */
export function assertEditable(status: RecordStatus): void {
  if (status !== "draft") {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "la ficha está firmada: se enmienda con una versión nueva",
      {
        status,
      },
    );
  }
}

export function canSign(status: RecordStatus): boolean {
  return status === "draft";
}

/** Firmar exige autor: sin responsable identificado la ficha no tiene valor legal. */
export function assertSignable(status: RecordStatus, authorId: string | undefined): void {
  if (!canSign(status)) {
    throw new DomainError("PRECONDITION_FAILED", "la ficha ya está firmada", { status });
  }
  if (!authorId) {
    throw new DomainError("VALIDATION_FAILED", "firmar requiere un profesional identificado");
  }
}

export type AccessAction = "view" | "print" | "export";

/**
 * Acceso de emergencia: fuera del horario de atención o sin turno, se pide motivo.
 * El motivo no puede ser genérico: "urgencia" no explica nada.
 */
export function assertBreakGlassReason(reason: string | undefined): void {
  const limpio = reason?.trim() ?? "";
  if (limpio.length < 15) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "el acceso de emergencia necesita un motivo concreto",
      {
        minimo: 15,
      },
    );
  }
}

export interface AccessDecisionInput {
  hasActiveAppointment: boolean;
  sameBranch: boolean;
  reason?: string;
}

/**
 * Decide si un profesional puede abrir la ficha.
 *
 * Regla: con turno activo o en la misma sucursal, alcanza con el permiso. Fuera de eso es acceso de
 * emergencia y exige motivo — y queda marcado como tal.
 */
export function decideAccess(input: AccessDecisionInput): {
  allowed: boolean;
  breakGlass: boolean;
  reason?: string;
} {
  if (input.hasActiveAppointment || input.sameBranch) {
    return { allowed: true, breakGlass: false };
  }
  try {
    assertBreakGlassReason(input.reason);
    return { allowed: true, breakGlass: true };
  } catch (error) {
    return {
      allowed: false,
      breakGlass: false,
      reason: error instanceof Error ? error.message : "acceso denegado",
    };
  }
}

/** Campos que nunca deben salir en un registro de aplicación. */
export const CAMPOS_SENSIBLES = ["content", "diagnostico", "diagnosis", "observaciones"] as const;

export function redactForLog(record: Record<string, unknown>): Record<string, unknown> {
  const copia: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(record)) {
    copia[clave] = (CAMPOS_SENSIBLES as readonly string[]).includes(clave) ? "[redactado]" : valor;
  }
  return copia;
}
