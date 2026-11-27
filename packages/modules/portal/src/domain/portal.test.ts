import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertActiveLimit,
  assertBookable,
  assertTokenUsable,
  canCancelFromPortal,
  canPatientBook,
  expiryFor,
  MAX_ACTIVE_APPOINTMENTS,
  MAX_DAYS_AHEAD,
  projectForPatient,
  tokenState,
} from "./portal.ts";

const AHORA = new Date("2026-06-15T10:00:00Z");

describe("tokens del portal", () => {
  it("reconoce válido, vencido y anulado", () => {
    expect(tokenState({ expiresAt: "2026-06-16T00:00:00Z", purpose: "session" }, AHORA)).toBe(
      "valid",
    );
    expect(tokenState({ expiresAt: "2026-06-14T00:00:00Z", purpose: "session" }, AHORA)).toBe(
      "expired",
    );
    expect(
      tokenState(
        {
          expiresAt: "2026-06-16T00:00:00Z",
          revokedAt: "2026-06-15T00:00:00Z",
          purpose: "session",
        },
        AHORA,
      ),
    ).toBe("revoked");
  });

  it("el error dice qué pasó", () => {
    expect(() =>
      assertTokenUsable({ expiresAt: "2026-06-14T00:00:00Z", purpose: "session" }, AHORA),
    ).toThrow(/venció/);
    expect(() =>
      assertTokenUsable(
        {
          expiresAt: "2026-06-16T00:00:00Z",
          revokedAt: "2026-06-15T00:00:00Z",
          purpose: "session",
        },
        AHORA,
      ),
    ).toThrow(/anulado/);
  });

  it("la sesión dura más que un enlace de reserva", () => {
    const sesion = new Date(expiryFor("session", AHORA));
    const reserva = new Date(expiryFor("booking", AHORA));
    expect(sesion.getTime()).toBeGreaterThan(reserva.getTime());
  });
});

describe("reservas", () => {
  it("exige dos horas de anticipación", () => {
    expect(() => assertBookable({ startsAt: "2026-06-15T11:00:00Z" }, AHORA)).toThrow(/dos horas/);
    expect(() => assertBookable({ startsAt: "2026-06-16T11:00:00Z" }, AHORA)).not.toThrow();
  });

  it("no deja reservar más allá del límite de días", () => {
    const pasado = new Date(AHORA.getTime() + (MAX_DAYS_AHEAD + 1) * 86_400_000).toISOString();
    expect(() => assertBookable({ startsAt: pasado }, AHORA)).toThrow(/días adelante/);
  });

  it("rechaza fechas inválidas", () => {
    expect(() => assertBookable({ startsAt: "no-es-fecha" }, AHORA)).toThrow(DomainError);
  });

  it("no se cancela con menos de 24 horas", () => {
    // 17 de junio: 47 horas de anticipación\n    expect(canCancelFromPortal("2026-06-17T09:00:00Z", AHORA).allowed).toBe(true);
    const cerca = canCancelFromPortal("2026-06-15T20:00:00Z", AHORA);
    expect(cerca.allowed).toBe(false);
    expect(cerca.reason).toContain("24 horas");
  });

  it("no se cancela un turno pasado", () => {
    expect(canCancelFromPortal("2026-06-14T09:00:00Z", AHORA).reason).toContain("ya pasó");
  });

  it("un cliente que pidió no ser contactado no reserva", () => {
    expect(canPatientBook("do_not_contact").allowed).toBe(false);
    expect(canPatientBook("deceased").allowed).toBe(false);
    expect(canPatientBook("active").allowed).toBe(true);
  });

  it("hay un tope de turnos activos", () => {
    expect(() => assertActiveLimit(MAX_ACTIVE_APPOINTMENTS)).toThrow(/máximo de turnos/);
    expect(() => assertActiveLimit(MAX_ACTIVE_APPOINTMENTS - 1)).not.toThrow();
  });
});

describe("proyección para el paciente", () => {
  it("oculta notas internas y datos de auditoría", () => {
    const proyectado = projectForPatient({
      id: "a1",
      full_name: "Ana",
      notes: "paciente conflictiva",
      created_by: "u1",
      status: "active",
    });
    expect(proyectado).not.toHaveProperty("notes");
    expect(proyectado).not.toHaveProperty("created_by");
    expect(proyectado.full_name).toBe("Ana");
  });
});
