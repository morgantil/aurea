/**
 * Dominio del copiloto.
 *
 * El asistente no es un chat libre: resuelve un conjunto **cerrado** de consultas contra datos
 * reales. Si la pregunta no cae en ninguna, lo dice; no improvisa una respuesta con el modelo.
 */
import { DomainError } from "@aurea/kernel";

export const INTENTS = [
  "agenda_hoy",
  "turnos_paciente",
  "saldo_paciente",
  "ingresos_periodo",
  "servicios_top",
  "pacientes_inactivos",
  "turnos_manana",
  "inasistencias_mes",
  "stock_bajo",
  "comisiones_pendientes",
] as const;

export type Intent = (typeof INTENTS)[number];

export interface IntentMatch {
  intent: Intent;
  params: { patientId?: string; period?: string; name?: string };
  confidence: "alta" | "media";
}

/**
 * Clasificación por palabras clave.
 *
 * Es deliberadamente simple: un clasificador de texto libre abre la puerta a que el asistente
 * afirme cosas que no puede verificar. Con seis consultas cerradas, la respuesta siempre es un dato.
 */
export function classify(question: string): IntentMatch | null {
  const texto = question
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // primero lo más específico: inactivos no debe confundirse con saldo ni con turnos
  if (/(inactiv|no vinieron|hace cuanto)/.test(texto)) {
    return { intent: "pacientes_inactivos", params: {}, confidence: "alta" };
  }
  if (/(inasistenc|no show|falto|faltaron|no asisti)/.test(texto)) {
    return { intent: "inasistencias_mes", params: {}, confidence: "alta" };
  }
  if (/(agenda|turnos?).*(manana)|manana.*(agenda|turnos?)/.test(texto)) {
    return { intent: "turnos_manana", params: {}, confidence: "alta" };
  }
  if (/(agenda|turnos).*(hoy)|hoy.*(agenda|turnos)/.test(texto)) {
    return { intent: "agenda_hoy", params: {}, confidence: "alta" };
  }
  if (/(saldo|debe|deuda)/.test(texto) && /(paciente|cliente)/.test(texto)) {
    return { intent: "saldo_paciente", params: {}, confidence: "media" };
  }
  if (/turnos?/.test(texto) && /(paciente|cliente)/.test(texto)) {
    return { intent: "turnos_paciente", params: {}, confidence: "media" };
  }
  if (/comision/.test(texto) && /(pendient|liquidar|deb)/.test(texto)) {
    return { intent: "comisiones_pendientes", params: {}, confidence: "media" };
  }
  if (/(ingres|factur|cobr)/.test(texto)) {
    return { intent: "ingresos_periodo", params: {}, confidence: "media" };
  }
  if (/(servicio|tratamiento).*(vend|mas|top)|top.*servicio/.test(texto)) {
    return { intent: "servicios_top", params: {}, confidence: "media" };
  }
  if (/(stock|insumo)/.test(texto) && /(bajo|falta|agotad|poco)/.test(texto)) {
    return { intent: "stock_bajo", params: {}, confidence: "media" };
  }
  return null;
}

/**
 * Respuesta cuando no hay consulta que corresponda.
 * Se devuelve una negativa explícita con las consultas que sí entiende.
 */
export function refusal(): { answer: string; suggestions: string[] } {
  return {
    answer:
      "No puedo responder eso con los datos del sistema. Puedo consultar agenda de hoy o mañana, turnos de un paciente, saldo, ingresos del período, servicios más vendidos, pacientes inactivos, inasistencias del mes, stock bajo y comisiones pendientes de liquidar.",
    suggestions: [
      "¿Cómo está la agenda de hoy?",
      "¿Cuántos turnos tiene Ana Gómez?",
      "¿Cuánto debe Ana Gómez?",
      "¿Cuánto facturamos este mes?",
      "¿Cuáles son los servicios más vendidos?",
      "¿Cuántas inasistencias hubo este mes?",
      "¿Qué productos tienen poco stock?",
    ],
  };
}

/**
 * Lo que se le envía al modelo de lenguaje: **solo los agregados**, nunca datos identificatorios.
 * El modelo redacta; los números los pone el sistema.
 */
export interface ModelPayload {
  question: string;
  facts: Record<string, string | number>;
  tone: "brief" | "friendly";
}

export interface ModelPort {
  phrase(payload: ModelPayload): Promise<string>;
}

/** Verifica que la respuesta no invente números: cada cifra debe estar en los hechos. */
export function assertGrounded(answer: string, facts: Record<string, string | number>): void {
  const numerosRespuesta = answer.match(/\d[\d.,]*/g) ?? [];
  const permitidos = new Set(
    Object.values(facts)
      .map((valor) => String(valor))
      .flatMap((texto) => texto.match(/\d[\d.,]*/g) ?? []),
  );

  const inventados = numerosRespuesta.filter((numero) => {
    const limpio = numero.replace(/[.,]$/, "");
    if (permitidos.has(limpio)) return false;
    // se toleran los importes con separador de miles escrito distinto
    const sinSeparadores = limpio.replace(/[.,]/g, "");
    return ![...permitidos].some((permitido) => permitido.replace(/[.,]/g, "") === sinSeparadores);
  });

  if (inventados.length > 0) {
    throw new DomainError(
      "INTERNAL",
      "la respuesta del modelo incluye cifras que no provienen de los datos",
      {
        inventados,
      },
    );
  }
}

/** Preguntas que no se permiten: pedidos de diagnóstico o de acción sobre datos. */
export function assertAllowedQuestion(question: string): void {
  const texto = question.toLowerCase();
  if (/(borra|elimina|eliminá|anula todo|modifica la ficha)/.test(texto)) {
    throw new DomainError("PRECONDITION_FAILED", "el copiloto no modifica datos: solo consulta");
  }
  if (question.trim().length < 6) {
    throw new DomainError("VALIDATION_FAILED", "la pregunta es demasiado corta");
  }
  if (question.length > 500) {
    throw new DomainError("VALIDATION_FAILED", "la pregunta es demasiado larga");
  }
}

/** Texto de la respuesta a partir de los hechos, cuando no hay modelo disponible. */
export function renderFacts(intent: Intent, facts: Record<string, string | number>): string {
  switch (intent) {
    case "agenda_hoy":
      return `Hoy hay ${facts.turnos ?? 0} turnos agendados y ${facts.confirmados ?? 0} confirmados.`;
    case "turnos_paciente":
      return `${facts.nombre ?? "El paciente"} tiene ${facts.turnos ?? 0} turnos en los últimos 90 días.`;
    case "saldo_paciente":
      return `${facts.nombre ?? "El paciente"} tiene un saldo de ${facts.saldo ?? "0"} pesos.`;
    case "ingresos_periodo":
      return `En el período se facturaron ${facts.total ?? 0} pesos en ${facts.ventas ?? 0} ventas.`;
    case "servicios_top":
      return `El servicio más vendido es ${facts.primero ?? "sin datos"}.`;
    case "pacientes_inactivos":
      return `Hay ${facts.inactivos ?? 0} pacientes sin turnos en los últimos 90 días.`;
    case "turnos_manana":
      return `Mañana hay ${facts.turnos ?? 0} turnos agendados y ${facts.confirmados ?? 0} confirmados.`;
    case "inasistencias_mes":
      return `Hubo ${facts.inasistencias ?? 0} inasistencias este mes.`;
    case "stock_bajo":
      return `Hay ${facts.productos ?? 0} producto(s) por debajo de su stock mínimo.`;
    case "comisiones_pendientes":
      return `Hay ${facts.entradas ?? 0} comisión(es) devengada(s) pendientes de liquidar, por ${facts.total ?? 0} pesos.`;
    default:
      return "No hay datos para esa consulta.";
  }
}
