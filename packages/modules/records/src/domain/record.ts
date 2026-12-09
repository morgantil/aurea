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
  type:
    | "text"
    | "number"
    | "boolean"
    | "date"
    | "select"
    | "signature"
    | "calculated"
    | "file"
    | "image";
  required: boolean;
  options?: string[];
  /** Solo con `type: "calculated"`: fórmula sobre otros campos numéricos de la misma ficha. */
  formula?: string;
}

/**
 * Confirma que `key` es un campo de tipo `file`/`image` antes de subir nada (REG-02, HU-119).
 * El valor que termina en `content[key]` es el `documentId` que devuelve `documents`, no el
 * binario — por eso no hace falta ninguna regla nueva de contenido, lo cubre el `required`
 * genérico de `validateContent` (un `documentId` no vacío ya satisface el campo).
 */
export function assertFileField(template: TemplateDefinition, key: string): void {
  const campo = template.fields.find((f) => f.key === key);
  if (!campo || (campo.type !== "file" && campo.type !== "image")) {
    throw new DomainError("VALIDATION_FAILED", "esa clave no es un campo de archivo ni imagen", {
      key,
    });
  }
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

/**
 * Evalúa una fórmula aritmética simple (`+ - * /`, paréntesis, números y nombres de campo) para
 * un campo `calculated` (REG-02, HU-115). Parser propio, chico a propósito: nunca usa `eval()`
 * ni `new Function()`, para no abrir una puerta de ejecución de código arbitrario sobre una
 * fórmula que, en el futuro, podría venir de la configuración de un negocio.
 *
 * Devuelve `undefined` ante cualquier problema (fórmula inválida, campo faltante, división por
 * cero) en vez de lanzar: un campo calculado que no se puede resolver queda sin valor, no rompe
 * el guardado de la ficha.
 */
export function evaluateFormula(
  formula: string,
  values: Record<string, number>,
): number | undefined {
  const tokens = formula.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[()+\-*/]/g);
  if (!tokens || tokens.length === 0) return undefined;

  let posicion = 0;
  const vienen = () => tokens[posicion];
  const tomar = () => tokens[posicion++];

  function expresion(): number | undefined {
    let izquierda = termino();
    if (izquierda === undefined) return undefined;
    while (vienen() === "+" || vienen() === "-") {
      const operador = tomar();
      const derecha = termino();
      if (derecha === undefined) return undefined;
      izquierda = operador === "+" ? izquierda + derecha : izquierda - derecha;
    }
    return izquierda;
  }

  function termino(): number | undefined {
    let izquierda = factor();
    if (izquierda === undefined) return undefined;
    while (vienen() === "*" || vienen() === "/") {
      const operador = tomar();
      const derecha = factor();
      if (derecha === undefined) return undefined;
      if (operador === "/" && derecha === 0) return undefined;
      izquierda = operador === "*" ? izquierda * derecha : izquierda / derecha;
    }
    return izquierda;
  }

  function factor(): number | undefined {
    const token = tomar();
    if (token === undefined) return undefined;
    if (token === "(") {
      const valor = expresion();
      if (vienen() !== ")") return undefined;
      tomar();
      return valor;
    }
    if (/^\d/.test(token)) return Number(token);
    const valor = values[token];
    return typeof valor === "number" && Number.isFinite(valor) ? valor : undefined;
  }

  const resultado = expresion();
  return posicion === tokens.length ? resultado : undefined;
}

/**
 * Recalcula todos los campos `calculated` de la plantilla contra los valores numéricos ya
 * presentes en `content` — nunca contra lo que el cliente haya mandado para ese mismo campo, que
 * se descarta: es un valor derivado, no algo que se edite a mano. Si falta algún dato que la
 * fórmula necesita, el campo queda ausente del resultado, no en cero.
 */
export function computeCalculatedFields(
  template: TemplateDefinition,
  content: Record<string, unknown>,
): Record<string, unknown> {
  const numericos: Record<string, number> = {};
  for (const campo of template.fields) {
    const valor = content[campo.key];
    if (typeof valor === "number") numericos[campo.key] = valor;
  }

  const resultado = { ...content };
  for (const campo of template.fields) {
    if (campo.type !== "calculated") continue;
    const calculado = campo.formula ? evaluateFormula(campo.formula, numericos) : undefined;
    if (calculado === undefined) delete resultado[campo.key];
    else resultado[campo.key] = calculado;
  }
  return resultado;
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
