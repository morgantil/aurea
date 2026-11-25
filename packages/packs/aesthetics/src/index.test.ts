import { describe, expect, it } from "vitest";
import {
  CONFIGURACION,
  PACIENTES_DEMO,
  SERVICIOS_DEMO,
  TERMINOLOGIA,
  validarPack,
} from "./index.ts";

describe("pack de estética", () => {
  it("es coherente: sin servicios repetidos ni paquetes rotos", () => {
    expect(validarPack()).toEqual([]);
  });

  it("traduce el vocabulario del rubro", () => {
    expect(TERMINOLOGIA["party.singular"]).toBe("Paciente");
    expect(TERMINOLOGIA["resource.singular"]).toBe("Gabinete");
  });

  it("define configuración con claves del núcleo", () => {
    expect(CONFIGURACION["agenda.slot_minutes"]).toBe(15);
    expect(CONFIGURACION["finance.discount_max_percent"]).toBe(10);
  });

  it("el catálogo tiene duración y precio en todos los servicios", () => {
    for (const servicio of SERVICIOS_DEMO) {
      expect(servicio.durationMinutes, servicio.code).toBeGreaterThan(0);
      expect(servicio.priceMinor, servicio.code).toBeGreaterThan(0);
    }
  });

  it("no usa datos reales: todos los correos son de ejemplo", () => {
    for (const paciente of PACIENTES_DEMO) {
      expect(paciente.email.endsWith("@ejemplo.test"), paciente.email).toBe(true);
    }
  });
});
