/**
 * Cliente de auditoría y retención.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface EntradaAuditoria {
  id: string;
  action: string;
  actor_id: string | null;
  created_at: string;
  detail: unknown;
}

export interface EntradaRetencion {
  patient_id: string | null;
  entity: string;
  action: string;
  detail: string | null;
  created_at: string;
}

export interface Vencimiento {
  entity: string;
  patientId: string | null;
  lastActivity: string;
  action: string;
  eligible: boolean;
  reason?: string;
}

export function auditoriaPorUsuario(sesion: Sesion, userId: string) {
  return pedir<{ entries: EntradaAuditoria[] }>(sesion, `/v1/audit/user/${userId}`);
}

export function auditoriaPorEntidad(sesion: Sesion, tipo: string, id: string) {
  return pedir<{ entries: EntradaAuditoria[] }>(sesion, `/v1/audit/entity/${tipo}/${id}`);
}

export function bitacoraRetencion(sesion: Sesion) {
  return pedir<{ entries: EntradaRetencion[] }>(sesion, "/v1/retention/log");
}

export function vencimientos(sesion: Sesion) {
  return pedir<{ asOf: string; items: Vencimiento[]; eligible: number }>(
    sesion,
    "/v1/retention/expiry",
  );
}

export function politicaRetencion(sesion: Sesion) {
  return pedir<{
    policies: { entity: string; retention_months: number; action: string; legal_basis: string }[];
  }>(sesion, "/v1/retention/policies");
}

export function textoAccion(action: string): string {
  const mapa: Record<string, string> = {
    purge: "Purga",
    anonymize: "Anonimización",
    archive: "Archivo",
    export: "Exportación",
    skip: "Omitido",
    hold: "Bloqueo legal",
    create: "Alta",
    update: "Modificación",
    delete: "Baja",
    login: "Ingreso",
    logout: "Salida",
  };
  return mapa[action] ?? action;
}
