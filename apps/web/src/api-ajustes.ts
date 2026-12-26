/**
 * Cliente de configuración de la organización.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface AjusteResuelto {
  key: string;
  value: unknown;
  source: "branch" | "tenant" | "platform" | "default" | "unset";
}

/** Claves que la interfaz expone; no se listan todas las del sistema. */
export const CLAVES: { key: string; label: string; tipo: "number" | "boolean"; ayuda: string }[] = [
  {
    key: "agenda.slot_minutes",
    label: "Intervalo de la agenda (minutos)",
    tipo: "number",
    ayuda: "Cada cuánto se puede empezar un turno. 15 es lo habitual.",
  },
  {
    key: "agenda.default_duration_minutes",
    label: "Duración por defecto (minutos)",
    tipo: "number",
    ayuda: "Se usa cuando el tratamiento no define su propia duración.",
  },
  {
    key: "agenda.cancellation_hours",
    label: "Anticipación mínima para cancelar (horas)",
    tipo: "number",
    ayuda: "Con menos tiempo que esto, el paciente tiene que llamar.",
  },
  {
    key: "agenda.allow_overbooking",
    label: "Permitir sobrecupo",
    tipo: "boolean",
    ayuda: "Si está apagado, la base impide dos turnos superpuestos en el mismo horario.",
  },
  {
    key: "finance.require_cash_close",
    label: "Exigir cierre de caja",
    tipo: "boolean",
    ayuda: "Obliga a cerrar la caja al terminar el día.",
  },
  {
    key: "records.require_consent",
    label: "Exigir consentimiento clínico",
    tipo: "boolean",
    ayuda: "Pide consentimiento antes de abrir una ficha.",
  },
];

export function ajustes(sesion: Sesion, branchId: string) {
  const claves = CLAVES.map((clave) => clave.key).join(",");
  return pedir<{ settings: AjusteResuelto[] }>(
    sesion,
    `/v1/org/settings?keys=${encodeURIComponent(claves)}&branchId=${branchId}`,
  );
}

export function guardarAjuste(
  sesion: Sesion,
  input: { key: string; value: unknown; scopeType: "branch" | "tenant"; scopeId: string },
) {
  return pedir<{ key: string }>(sesion, "/v1/org/settings", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

/** País y moneda del negocio (HU-127): alcance tenant, no por sucursal. */
export const CLAVES_NEGOCIO = {
  pais: { key: "org.country", label: "País", opciones: [{ value: "AR", label: "Argentina" }] },
  moneda: {
    key: "finance.currency",
    label: "Moneda",
    opciones: [{ value: "ARS", label: "Peso argentino (ARS)" }],
  },
} as const;

export function ajustesDelNegocio(sesion: Sesion) {
  const claves = [CLAVES_NEGOCIO.pais.key, CLAVES_NEGOCIO.moneda.key].join(",");
  return pedir<{ settings: AjusteResuelto[] }>(sesion, `/v1/org/settings?keys=${claves}`);
}

export function guardarAjusteDelNegocio(sesion: Sesion, key: string, value: string) {
  return pedir<{ key: string }>(sesion, "/v1/org/settings", {
    method: "PUT",
    body: JSON.stringify({ key, value, scopeType: "tenant" }),
  });
}

export function textoOrigen(source: string): string {
  const mapa: Record<string, string> = {
    branch: "definido en esta sucursal",
    tenant: "heredado del negocio",
    platform: "definido por la plataforma",
    default: "valor por defecto",
    unset: "sin definir: se usa el valor de fábrica",
  };
  return mapa[source] ?? source;
}
