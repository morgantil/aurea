/**
 * Aviso de sesión de soporte activa (HU-005.4, HU-079).
 *
 * Es una consulta, no una notificación empujada: la página pregunta si hay una sesión de
 * soporte abierta sobre la propia cuenta, sin saber de antemano qué operador la abrió.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface SesionDeSoporte {
  id: string;
  expiresAt: string;
}

export async function sesionDeSoporteActiva(sesion: Sesion): Promise<SesionDeSoporte | null> {
  const respuesta = await pedir<{ active: SesionDeSoporte | null }>(
    sesion,
    `/v1/support/sessions/active?userId=${encodeURIComponent(sesion.userId)}`,
  );
  return respuesta.active;
}
