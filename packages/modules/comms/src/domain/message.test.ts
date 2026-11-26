import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  adjustForQuietHours,
  backoffMs,
  inQuietHours,
  MAX_ATTEMPTS,
  nextAttemptAt,
  reminderTime,
  renderTemplate,
  shouldRetry,
  shouldSend,
} from "./message.ts";

describe("plantillas", () => {
  it("reemplaza los marcadores", () => {
    const resultado = renderTemplate(
      { subject: "Turno de {{nombre}}", body: "Hola {{nombre}}, te esperamos el {{fecha}}." },
      { nombre: "Ana", fecha: "12/06 10:00" },
    );
    expect(resultado.subject).toBe("Turno de Ana");
    expect(resultado.body).toContain("Hola Ana");
    expect(resultado.usedVars.sort()).toEqual(["fecha", "nombre"]);
  });

  it("falla si falta un dato: nunca se envía un marcador vacío", () => {
    expect(() => renderTemplate({ body: "Hola {{nombre}}" }, {})).toThrow(DomainError);
    expect(() => renderTemplate({ body: "Hola {{nombre}}" }, { nombre: "  " })).toThrow(
      /faltan datos/,
    );
  });

  it("admite textos sin marcadores", () => {
    expect(renderTemplate({ body: "Aviso general" }, {}).body).toBe("Aviso general");
  });
});

describe("supresión", () => {
  it("la transaccional sale sin consentimiento", () => {
    expect(
      shouldSend({
        patientStatus: "active",
        consents: {},
        kind: "transactional",
        channel: "email",
      }),
    ).toEqual({ send: true });
  });

  it("el marketing exige consentimiento", () => {
    const sin = shouldSend({
      patientStatus: "active",
      consents: {},
      kind: "marketing",
      channel: "email",
    });
    expect(sin.send).toBe(false);
    expect(sin.reason).toMatch(/sin consentimiento/);

    const con = shouldSend({
      patientStatus: "active",
      consents: { marketing: true },
      kind: "marketing",
      channel: "email",
    });
    expect(con.send).toBe(true);
  });

  it("quien pidió no ser contactado no recibe nada, ni transaccional", () => {
    expect(
      shouldSend({
        patientStatus: "do_not_contact",
        consents: { marketing: true },
        kind: "transactional",
        channel: "email",
      }),
    ).toEqual({ send: false, reason: "el cliente pidió no ser contactado" });
  });
});

describe("horario de silencio", () => {
  it("solo aplica a marketing", () => {
    const tresAM = new Date("2026-06-12T03:00:00Z");
    expect(inQuietHours(tresAM, "marketing")).toBe(true);
    expect(inQuietHours(tresAM, "transactional")).toBe(false);
  });

  it("posterga el marketing a la hora de apertura, sin descartarlo", () => {
    const noche = new Date("2026-06-12T23:00:00Z");
    const ajustado = adjustForQuietHours(noche, "marketing");
    expect(ajustado.getUTCHours()).toBe(9);
    expect(ajustado.getUTCDate()).toBe(13);

    const madrugada = new Date("2026-06-12T03:00:00Z");
    expect(adjustForQuietHours(madrugada, "marketing").getUTCHours()).toBe(9);
  });

  it("no toca lo que cae en horario hábil", () => {
    const mediodia = new Date("2026-06-12T15:00:00Z");
    expect(adjustForQuietHours(mediodia, "marketing").getTime()).toBe(mediodia.getTime());
  });
});

describe("reintentos", () => {
  it("espera creciente y techo de intentos", () => {
    expect(backoffMs(1)).toBe(30_000);
    expect(backoffMs(3)).toBe(120_000);
    expect(shouldRetry(1)).toBe(true);
    expect(shouldRetry(MAX_ATTEMPTS)).toBe(false);
  });

  it("un rebote duro no se reintenta", () => {
    expect(shouldRetry(1, "hard bounce: dirección inexistente")).toBe(false);
  });

  it("calcula el próximo intento", () => {
    const ahora = new Date("2026-06-12T10:00:00Z");
    expect(nextAttemptAt(2, ahora)).toBe("2026-06-12T10:01:00.000Z");
  });
});

describe("recordatorios", () => {
  it("programa 24 horas antes por defecto", () => {
    expect(reminderTime("2026-06-13T12:00:00.000Z")).toBe("2026-06-12T12:00:00.000Z");
    expect(reminderTime("2026-06-13T12:00:00.000Z", 2)).toBe("2026-06-13T10:00:00.000Z");
  });
});
