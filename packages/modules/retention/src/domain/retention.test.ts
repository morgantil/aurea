import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  anonymizePatient,
  anonymizeText,
  assertHoldReason,
  assertPolicy,
  assertReleasable,
  eligibility,
  expiryDate,
  hasActiveHold,
  isExpired,
  type Policy,
  retentionCutoff,
} from "./retention.ts";

const politica: Policy = {
  entity: "patients",
  retentionMonths: 120,
  action: "anonymize",
  legalBasis: "Ley 26.529",
};

describe("plazos", () => {
  it("suma meses a la última actividad", () => {
    expect(expiryDate("2016-06-15", 120)).toBe("2026-06-15");
    expect(expiryDate("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("sabe si venció", () => {
    expect(isExpired("2016-06-15", 120, "2026-06-15")).toBe(true);
    expect(isExpired("2016-06-15", 120, "2026-06-14")).toBe(false);
  });

  it("rechaza plazos inválidos", () => {
    expect(() => expiryDate("2026-01-01", 0)).toThrow(DomainError);
    expect(() => expiryDate("2026-01-01", -5)).toThrow(DomainError);
  });
});

describe("corte de purga (AUD-07)", () => {
  it("resta meses a hoy", () => {
    expect(retentionCutoff("2026-06-15", 24)).toBe("2024-06-15");
    expect(retentionCutoff("2026-02-28", 1)).toBe("2026-01-28");
    expect(retentionCutoff("2026-03-31", 1)).toBe("2026-02-28");
  });

  it("rechaza plazos inválidos", () => {
    expect(() => retentionCutoff("2026-01-01", 0)).toThrow(DomainError);
    expect(() => retentionCutoff("2026-01-01", -5)).toThrow(DomainError);
  });
});

describe("bloqueo legal", () => {
  it("un bloqueo vigente frena todo", () => {
    expect(hasActiveHold([{ reason: "reclamo judicial", placedAt: "2026-01-01" }])).toEqual({
      blocked: true,
      reason: "reclamo judicial",
    });
  });

  it("un bloqueo liberado no frena", () => {
    expect(
      hasActiveHold([{ reason: "x", placedAt: "2026-01-01", releasedAt: "2026-02-01" }]).blocked,
    ).toBe(false);
  });

  it("el bloqueo gana sobre el plazo cumplido", () => {
    const decision = eligibility({
      policy: politica,
      lastActivity: "2010-01-01",
      today: "2026-06-01",
      holds: [{ reason: "reclamo judicial en curso", placedAt: "2026-01-01" }],
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("bloqueo legal");
  });

  it("exige motivo concreto y no libera dos veces", () => {
    expect(() => assertHoldReason("x")).toThrow(/concreto/);
    expect(() => assertHoldReason(undefined)).toThrow(DomainError);
    expect(() => assertReleasable({ releasedAt: "2026-01-01" })).toThrow(DomainError);
    expect(() => assertReleasable({ releasedAt: null })).not.toThrow();
  });
});

describe("elegibilidad", () => {
  it("no se toca lo que está dentro del plazo", () => {
    const decision = eligibility({
      policy: politica,
      lastActivity: "2024-01-01",
      today: "2026-06-01",
      holds: [],
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("plazo");
  });

  it("un turno futuro frena la anonimización", () => {
    const decision = eligibility({
      policy: politica,
      lastActivity: "2010-01-01",
      today: "2026-06-01",
      holds: [],
      hasOpenAppointment: true,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("turno próximo");
  });

  it("cumplido el plazo y sin bloqueo, se permite con la acción de la política", () => {
    const decision = eligibility({
      policy: politica,
      lastActivity: "2010-01-01",
      today: "2026-06-01",
      holds: [],
    });
    expect(decision).toEqual({ allowed: true, action: "anonymize" });
  });
});

describe("anonimización", () => {
  it("reemplaza los datos identificatorios y conserva el vínculo", () => {
    const anonimo = anonymizePatient({
      id: "p1",
      fullName: "Ana Gómez",
      document: "30111222",
      email: "ana@ejemplo.test",
      phone: "1140001001",
      address: "Calle 123",
    });
    expect(anonimo.fullName).toContain("anonimizado");
    expect(anonimo.fullName).toContain("anon-");
    expect(anonimo.document).toBeNull();
    expect(anonimo.email).toBeNull();
    expect(anonimo.phone).toBeNull();
    expect(anonimo.address).toBeNull();
  });

  it("la huella es estable para el mismo dato y distinta para otro", () => {
    expect(anonymizeText("Ana Gómez", "p1")).toBe(anonymizeText("Ana Gómez", "p1"));
    expect(anonymizeText("Ana Gómez", "p1")).not.toBe(anonymizeText("Ana Gómez", "p2"));
  });
});

describe("políticas", () => {
  it("la historia clínica no se puede borrar", () => {
    expect(() =>
      assertPolicy({
        entity: "records",
        retentionMonths: 120,
        action: "purge",
        legalBasis: "x",
      }),
    ).toThrow(/no se elimina/);

    expect(() =>
      assertPolicy({
        entity: "records",
        retentionMonths: 120,
        action: "anonymize",
        legalBasis: "x",
      }),
    ).not.toThrow();
  });

  it("una política sin fundamento legal no se guarda", () => {
    expect(() =>
      assertPolicy({ entity: "documents", retentionMonths: 24, action: "purge", legalBasis: "  " }),
    ).toThrow(/fundamento legal/);
  });
});
