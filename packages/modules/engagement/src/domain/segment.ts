/**
 * Dominio de segmentos (RET-01 · segmentos dinámicos, RET-02 · predefinidos).
 *
 * Un segmento es un nombre más una lista de criterios, siempre en AND. Los campos son un
 * catálogo cerrado (no una consulta libre): así el superadmin nunca puede ejecutar nada que no
 * sea exactamente uno de estos filtros, conocidos y probados, sobre datos reales del negocio.
 */
import { DomainError } from "@aurea/kernel";

export const SEGMENT_FIELDS = [
  "balance",
  "tag",
  "status",
  "birthday_this_month",
  "last_attended_days_ago",
  "first_attended_days_ago",
  "has_upcoming_appointment",
  "no_outbound_message_days",
] as const;
export type SegmentField = (typeof SEGMENT_FIELDS)[number];

export const SEGMENT_OPS = [">", ">=", "<", "<=", "="] as const;
export type SegmentOp = (typeof SEGMENT_OPS)[number];

export interface SegmentCriterion {
  field: SegmentField;
  op: SegmentOp;
  value: number | string | boolean;
}

/** Cada campo acepta un tipo de valor y un subconjunto de operadores — no todos tienen sentido. */
const FIELD_SHAPE: Record<
  SegmentField,
  { value: "number" | "string" | "boolean"; ops: SegmentOp[] }
> = {
  balance: { value: "number", ops: [">", ">=", "<", "<=", "="] },
  tag: { value: "string", ops: ["="] },
  status: { value: "string", ops: ["="] },
  birthday_this_month: { value: "boolean", ops: ["="] },
  last_attended_days_ago: { value: "number", ops: [">", ">=", "<", "<="] },
  first_attended_days_ago: { value: "number", ops: [">", ">=", "<", "<="] },
  has_upcoming_appointment: { value: "boolean", ops: ["="] },
  no_outbound_message_days: { value: "number", ops: [">", ">="] },
};

const PATIENT_STATUSES = ["active", "inactive", "deceased", "legal", "do_not_contact"];

export function assertCriteria(criteria: unknown): asserts criteria is SegmentCriterion[] {
  if (!Array.isArray(criteria)) {
    throw new DomainError("VALIDATION_FAILED", "los criterios deben ser una lista");
  }
  if (criteria.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "el segmento necesita al menos un criterio");
  }
  if (criteria.length > 10) {
    throw new DomainError("VALIDATION_FAILED", "un segmento no admite más de 10 criterios");
  }
  for (const criterio of criteria) {
    if (typeof criterio !== "object" || criterio === null) {
      throw new DomainError("VALIDATION_FAILED", "cada criterio debe ser un objeto");
    }
    const { field, op, value } = criterio as Record<string, unknown>;
    if (typeof field !== "string" || !SEGMENT_FIELDS.includes(field as SegmentField)) {
      throw new DomainError("VALIDATION_FAILED", `campo de criterio desconocido: ${String(field)}`);
    }
    const forma = FIELD_SHAPE[field as SegmentField];
    if (typeof op !== "string" || !forma.ops.includes(op as SegmentOp)) {
      throw new DomainError(
        "VALIDATION_FAILED",
        `el campo "${field}" no admite el operador "${String(op)}"`,
      );
    }
    if (forma.value === "number" && typeof value !== "number") {
      throw new DomainError("VALIDATION_FAILED", `"${field}" necesita un valor numérico`);
    }
    if (forma.value === "boolean" && typeof value !== "boolean") {
      throw new DomainError("VALIDATION_FAILED", `"${field}" necesita un valor true/false`);
    }
    if (forma.value === "string" && typeof value !== "string") {
      throw new DomainError("VALIDATION_FAILED", `"${field}" necesita un valor de texto`);
    }
    if (field === "status" && !PATIENT_STATUSES.includes(value as string)) {
      throw new DomainError("VALIDATION_FAILED", `estado de cliente desconocido: ${String(value)}`);
    }
  }
}

export interface SegmentoPredefinido {
  code: string;
  name: string;
  description: string;
  criteria: SegmentCriterion[];
}

/**
 * Los seis segmentos de RET-02, con la interpretación elegida cuando el análisis funcional no la
 * daba (regla 2 de AGENTS.md — ver la historia para el detalle de cada supuesto).
 */
export const PREDEFINED_SEGMENTS: SegmentoPredefinido[] = [
  {
    code: "sin-contacto-efectivo",
    name: "Sin contacto efectivo",
    description: "Sin ningún mensaje enviado en los últimos 90 días (o nunca).",
    criteria: [{ field: "no_outbound_message_days", op: ">=", value: 90 }],
  },
  {
    code: "con-saldo",
    name: "Con saldo",
    description: "Tiene saldo deudor en su cuenta corriente.",
    criteria: [{ field: "balance", op: ">", value: 0 }],
  },
  {
    code: "sin-tratamiento-en-curso",
    name: "Sin tratamiento en curso",
    description: "No tiene ningún turno agendado a futuro.",
    criteria: [{ field: "has_upcoming_appointment", op: "=", value: false }],
  },
  {
    code: "vip",
    name: "VIP",
    description: "Tiene la etiqueta «VIP» (si el negocio la creó y la usa).",
    criteria: [{ field: "tag", op: "=", value: "vip" }],
  },
  {
    code: "cumpleanos-del-periodo",
    name: "Cumpleaños del período",
    description: "Cumple años este mes.",
    criteria: [{ field: "birthday_this_month", op: "=", value: true }],
  },
  {
    code: "primeras-consultas",
    name: "Primeras consultas",
    description: "Tuvo su primera atención real en los últimos 30 días.",
    criteria: [{ field: "first_attended_days_ago", op: "<=", value: 30 }],
  },
];

export function assertEditable(segment: { is_predefined: boolean }): void {
  if (segment.is_predefined) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "un segmento predefinido no se edita: copialo y modificá la copia",
    );
  }
}
