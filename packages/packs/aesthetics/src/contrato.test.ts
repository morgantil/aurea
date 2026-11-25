/**
 * Verifica la coherencia del pack con el catálogo de configuración del núcleo.
 * Una clave inventada en el pack no se resolvería nunca: es un error silencioso.
 */
import { describe, expect, it } from "vitest";
import { CONFIGURACION } from "./index.ts";

const CLAVES_CONOCIDAS = new Set([
  "agenda.slot_minutes",
  "agenda.default_duration_minutes",
  "agenda.allow_overbooking",
  "agenda.cancellation_hours",
  "finance.require_cash_close",
  "finance.discount_max_percent",
  "records.require_consent",
]);

describe("pack y núcleo", () => {
  it("todas las claves de configuración del pack existen en el catálogo", () => {
    for (const clave of Object.keys(CONFIGURACION)) {
      expect(CLAVES_CONOCIDAS.has(clave), `clave desconocida: ${clave}`).toBe(true);
    }
  });
});
