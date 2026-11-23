/**
 * Spike 0.2-E — Motor de formularios versionados.
 *
 * Una definición es un documento inmutable con versión. De ella se genera un validador
 * (Zod) que es la especificación ejecutable de las respuestas.
 *
 * Reglas que el motor garantiza:
 *  - Un campo oculto por lógica condicional no exige valor.
 *  - Un campo calculado no se acepta desde el cliente.
 *  - Una opción que no pertenece a la lista se rechaza.
 *  - La definición histórica sigue validando respuestas históricas.
 */
import { z } from "zod";

export const FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "date",
  "select",
  "multiselect",
  "boolean",
  "file",
  "image",
  "signature",
  "calculated",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldOption {
  id: string;
  label: string;
}

export interface Visibility {
  fieldId: string;
  equals: string | number | boolean;
}

export interface Validation {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface FieldDefinition {
  id: string;
  sectionId: string;
  type: FieldType;
  label: string;
  required?: boolean;
  options?: FieldOption[];
  validation?: Validation;
  visibleWhen?: Visibility;
  formula?: { op: "sum" | "difference"; fields: string[] };
  alert?: { level: "info" | "warn" | "critical"; message: string; when: Visibility };
}

export interface SectionDefinition {
  id: string;
  title: string;
}

export interface FormDefinition {
  id: string;
  version: number;
  title: string;
  sections: SectionDefinition[];
  fields: FieldDefinition[];
}

const ID = z.string().regex(/^[a-z][a-z0-9_-]*$/, "identificador en minúsculas");
const VISIBILITY = z.object({
  fieldId: ID,
  equals: z.union([z.string(), z.number(), z.boolean()]),
});

export const FieldDefinitionSchema = z.object({
  id: ID,
  sectionId: ID,
  type: z.enum(FIELD_TYPES),
  label: z.string().min(1).max(200),
  required: z.boolean().optional(),
  options: z.array(z.object({ id: ID, label: z.string().min(1) })).optional(),
  validation: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      minLength: z.number().int().nonnegative().optional(),
      maxLength: z.number().int().positive().optional(),
      pattern: z.string().optional(),
    })
    .optional(),
  visibleWhen: VISIBILITY.optional(),
  formula: z.object({ op: z.enum(["sum", "difference"]), fields: z.array(ID).min(1) }).optional(),
  alert: z
    .object({
      level: z.enum(["info", "warn", "critical"]),
      message: z.string().min(1),
      when: VISIBILITY,
    })
    .optional(),
});

export const FormDefinitionSchema = z
  .object({
    id: ID,
    version: z.number().int().positive(),
    title: z.string().min(1),
    sections: z.array(z.object({ id: ID, title: z.string().min(1) })).min(1),
    fields: z.array(FieldDefinitionSchema).min(1),
  })
  .superRefine((definition, ctx) => {
    const sectionIds = new Set(definition.sections.map((s) => s.id));
    const fieldIds = new Set<string>();

    for (const field of definition.fields) {
      if (fieldIds.has(field.id)) {
        ctx.addIssue({ code: "custom", message: `campo duplicado: ${field.id}` });
      }
      fieldIds.add(field.id);
    }

    for (const field of definition.fields) {
      if (!sectionIds.has(field.sectionId)) {
        ctx.addIssue({ code: "custom", message: `${field.id}: sección inexistente` });
      }
      if ((field.type === "select" || field.type === "multiselect") && !field.options?.length) {
        ctx.addIssue({ code: "custom", message: `${field.id}: necesita opciones` });
      }
      if (field.type !== "select" && field.type !== "multiselect" && field.options) {
        ctx.addIssue({
          code: "custom",
          message: `${field.id}: opciones en un tipo que no las usa`,
        });
      }
      const referenced = [
        field.visibleWhen?.fieldId,
        field.alert?.when.fieldId,
        ...(field.formula?.fields ?? []),
      ].filter(Boolean) as string[];
      for (const ref of referenced) {
        if (!fieldIds.has(ref)) {
          ctx.addIssue({
            code: "custom",
            message: `${field.id}: referencia a campo inexistente ${ref}`,
          });
        }
        if (ref === field.id) {
          ctx.addIssue({ code: "custom", message: `${field.id}: se referencia a sí mismo` });
        }
      }
    }
  });

export type Answers = Record<string, unknown>;

function baseSchema(field: FieldDefinition): z.ZodTypeAny {
  const v = field.validation ?? {};
  switch (field.type) {
    case "text":
    case "textarea": {
      let s = z.string();
      if (v.minLength !== undefined) s = s.min(v.minLength);
      if (v.maxLength !== undefined) s = s.max(v.maxLength);
      if (v.pattern !== undefined) s = s.regex(new RegExp(v.pattern));
      return s;
    }
    case "number": {
      let s = z.number();
      if (v.min !== undefined) s = s.min(v.min);
      if (v.max !== undefined) s = s.max(v.max);
      return s;
    }
    case "date":
      return z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "fecha en formato AAAA-MM-DD");
    case "select": {
      const ids = (field.options ?? []).map((o) => o.id);
      return z.enum(ids as [string, ...string[]]);
    }
    case "multiselect": {
      const ids = (field.options ?? []).map((o) => o.id);
      return z.array(z.enum(ids as [string, ...string[]])).min(1);
    }
    case "boolean":
      return z.boolean();
    case "file":
    case "image":
      return z.object({
        name: z.string().min(1),
        mime: z.string().min(1),
        size: z.number().nonnegative(),
      });
    case "signature":
      return z.object({
        signedBy: z.string().min(1),
        at: z.string().min(1),
        method: z.enum(["drawn", "typed", "certificate"]),
      });
    case "calculated":
      return z.never();
    default:
      return z.unknown();
  }
}

function isVisible(field: FieldDefinition, answers: Answers): boolean {
  if (!field.visibleWhen) return true;
  return answers[field.visibleWhen.fieldId] === field.visibleWhen.equals;
}

export interface CompiledForm {
  definition: FormDefinition;
  parse(input: unknown): { ok: true; answers: Answers } | { ok: false; issues: string[] };
}

export function compileForm(rawDefinition: unknown): CompiledForm {
  const definition = FormDefinitionSchema.parse(rawDefinition);
  const answerable = definition.fields.filter((f) => f.type !== "calculated");
  const known = new Set(answerable.map((f) => f.id));

  const parse = (input: unknown) => {
    const issues: string[] = [];
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      return { ok: false as const, issues: ["la respuesta debe ser un objeto"] };
    }
    const answers = input as Answers;

    for (const key of Object.keys(answers)) {
      if (!known.has(key)) {
        issues.push(`${key}: campo desconocido o calculado (no se acepta del cliente)`);
      }
    }

    for (const field of answerable) {
      const value = answers[field.id];
      const visible = isVisible(field, answers);
      const missing = value === undefined || value === null || value === "";

      if (!visible) {
        if (!missing) issues.push(`${field.id}: no aplica (campo oculto)`);
        continue;
      }
      if (missing) {
        if (field.required) issues.push(`${field.id}: obligatorio`);
        continue;
      }
      const result = baseSchema(field).safeParse(value);
      if (!result.success)
        issues.push(`${field.id}: ${result.error.issues[0]?.message ?? "inválido"}`);
    }

    return issues.length === 0 ? { ok: true as const, answers } : { ok: false as const, issues };
  };

  return { definition, parse };
}

export function evaluateFormula(field: FieldDefinition, answers: Answers): number | undefined {
  if (!field.formula) return undefined;
  const values = field.formula.fields
    .map((id) => answers[id])
    .filter((v): v is number => typeof v === "number");
  if (values.length !== field.formula.fields.length) return undefined;
  return field.formula.op === "sum"
    ? values.reduce((a, b) => a + b, 0)
    : values.slice(1).reduce((a, b) => a - b, values[0] as number);
}

export function alertsFor(definition: FormDefinition, answers: Answers): string[] {
  return definition.fields
    .filter((f) => f.alert && answers[f.alert.when.fieldId] === f.alert.when.equals)
    .map((f) => `[${f.alert?.level}] ${f.alert?.message}`);
}
