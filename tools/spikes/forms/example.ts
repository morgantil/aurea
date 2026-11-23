/**
 * Ejemplo real: ficha de evaluación estética de 25 campos.
 * Sirve para verificar que el esquema soporta un formulario clínico completo.
 */
import type { FormDefinition } from "./index.ts";

export const fichaEsteticaV1: FormDefinition = {
  id: "ficha_estetica",
  version: 1,
  title: "Ficha de evaluación estética",
  sections: [
    { id: "identificacion", title: "Identificación y motivo" },
    { id: "antecedentes", title: "Antecedentes" },
    { id: "evaluacion", title: "Evaluación" },
    { id: "plan", title: "Plan y consentimiento" },
  ],
  fields: [
    {
      id: "motivo",
      sectionId: "identificacion",
      type: "textarea",
      label: "Motivo de consulta",
      required: true,
    },
    {
      id: "fecha_evaluacion",
      sectionId: "identificacion",
      type: "date",
      label: "Fecha",
      required: true,
    },
    {
      id: "profesional",
      sectionId: "identificacion",
      type: "select",
      label: "Profesional",
      required: true,
      options: [
        { id: "marta", label: "Marta Ruiz" },
        { id: "lucia", label: "Lucía Paz" },
      ],
    },
    {
      id: "peso",
      sectionId: "identificacion",
      type: "number",
      label: "Peso (kg)",
      validation: { min: 30, max: 250 },
    },
    {
      id: "altura",
      sectionId: "identificacion",
      type: "number",
      label: "Altura (cm)",
      validation: { min: 120, max: 230 },
    },
    {
      id: "fototipo",
      sectionId: "evaluacion",
      type: "select",
      label: "Fototipo",
      options: [
        { id: "i", label: "I" },
        { id: "ii", label: "II" },
        { id: "iii", label: "III" },
        { id: "iv", label: "IV" },
        { id: "v", label: "V" },
        { id: "vi", label: "VI" },
      ],
    },
    { id: "embarazo", sectionId: "antecedentes", type: "boolean", label: "Embarazo" },
    {
      id: "lactancia",
      sectionId: "antecedentes",
      type: "boolean",
      label: "Lactancia",
      visibleWhen: { fieldId: "embarazo", equals: false },
    },
    {
      id: "antecedentes_oncologicos",
      sectionId: "antecedentes",
      type: "boolean",
      label: "Antecedentes oncológicos",
    },
    {
      id: "detalle_oncologico",
      sectionId: "antecedentes",
      type: "text",
      label: "Detalle oncológico",
      visibleWhen: { fieldId: "antecedentes_oncologicos", equals: true },
    },
    { id: "medicacion", sectionId: "antecedentes", type: "textarea", label: "Medicación habitual" },
    {
      id: "alergias",
      sectionId: "antecedentes",
      type: "textarea",
      label: "Alergias",
      required: true,
    },
    { id: "alergia_latex", sectionId: "antecedentes", type: "boolean", label: "Alergia al látex" },
    {
      id: "cirugias_previas",
      sectionId: "antecedentes",
      type: "boolean",
      label: "Cirugías previas",
    },
    {
      id: "detalle_cirugias",
      sectionId: "antecedentes",
      type: "text",
      label: "Detalle de cirugías",
      visibleWhen: { fieldId: "cirugias_previas", equals: true },
    },
    {
      id: "tratamiento_actual",
      sectionId: "antecedentes",
      type: "multiselect",
      label: "Tratamientos en curso",
      options: [
        { id: "retinoides", label: "Retinoides" },
        { id: "acidos", label: "Ácidos" },
        { id: "laser", label: "Láser" },
        { id: "ninguno", label: "Ninguno" },
      ],
    },
    {
      id: "zona",
      sectionId: "evaluacion",
      type: "select",
      label: "Zona a tratar",
      options: [
        { id: "facial", label: "Facial" },
        { id: "corporal", label: "Corporal" },
        { id: "otra", label: "Otra" },
      ],
    },
    {
      id: "sesiones_previas",
      sectionId: "evaluacion",
      type: "number",
      label: "Sesiones previas",
      validation: { min: 0, max: 200 },
    },
    {
      id: "sesiones_planificadas",
      sectionId: "plan",
      type: "number",
      label: "Sesiones planificadas",
      validation: { min: 0, max: 200 },
    },
    {
      id: "sesiones_totales",
      sectionId: "plan",
      type: "calculated",
      label: "Sesiones totales",
      formula: { op: "sum", fields: ["sesiones_previas", "sesiones_planificadas"] },
    },
    {
      id: "costo_previo",
      sectionId: "plan",
      type: "number",
      label: "Costo previo",
      validation: { min: 0, max: 1000000 },
    },
    {
      id: "costo_planificado",
      sectionId: "plan",
      type: "number",
      label: "Costo planificado",
      validation: { min: 0, max: 1000000 },
    },
    {
      id: "costo_total",
      sectionId: "plan",
      type: "calculated",
      label: "Costo total",
      formula: { op: "sum", fields: ["costo_previo", "costo_planificado"] },
    },
    { id: "foto_inicial", sectionId: "evaluacion", type: "image", label: "Foto inicial" },
    {
      id: "consentimiento",
      sectionId: "plan",
      type: "signature",
      label: "Consentimiento informado",
      required: true,
    },
  ],
};

/** Versión 2: agrega un campo. No altera la validez de las respuestas guardadas con la v1. */
export const fichaEsteticaV2: FormDefinition = {
  ...fichaEsteticaV1,
  version: 2,
  fields: [
    ...fichaEsteticaV1.fields,
    {
      id: "observaciones",
      sectionId: "plan",
      type: "textarea",
      label: "Observaciones del profesional",
    },
  ],
};
