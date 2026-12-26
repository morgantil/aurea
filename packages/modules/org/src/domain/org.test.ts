import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertBranchInput,
  assertCanDeactivateBranch,
  assertCanDeleteBranch,
  assertHolidayInput,
  assertSettingValue,
  canIssueInvoice,
  certificateStatus,
  formatSequence,
  resolveSetting,
  resolveTerminology,
} from "./org.ts";

const BRANCH = {
  name: "Sede Centro",
  legalEntityId: "11111111-1111-4111-8111-111111111111",
  timeZone: "America/Argentina/Buenos_Aires",
};

describe("sucursales", () => {
  it("acepta una sucursal válida", () => {
    expect(() => assertBranchInput(BRANCH)).not.toThrow();
  });

  it("rechaza sin entidad legal, sin nombre o con zona inválida", () => {
    expect(() => assertBranchInput({ ...BRANCH, legalEntityId: "" })).toThrow(/entidad legal/);
    expect(() => assertBranchInput({ ...BRANCH, name: "  " })).toThrow(/nombre/);
    expect(() => assertBranchInput({ ...BRANCH, timeZone: "UTC-3" })).toThrow(/zona horaria/);
  });

  it("no permite borrar una sucursal con datos", () => {
    expect(() => assertCanDeleteBranch(0)).not.toThrow();
    expect(() => assertCanDeleteBranch(3)).toThrow(DomainError);
  });

  it("no permite desactivar una sucursal con turnos futuros (ORG-02)", () => {
    expect(() => assertCanDeactivateBranch(false)).not.toThrow();
    expect(() => assertCanDeactivateBranch(true)).toThrow(DomainError);
    expect(() => assertCanDeactivateBranch(true)).toThrow(/turnos futuros/);
  });
});

describe("configuración en cascada", () => {
  const rows = [
    {
      scopeType: "platform" as const,
      scopeId: "00000000-0000-0000-0000-000000000000",
      key: "agenda.slot_minutes",
      value: 30,
    },
    {
      scopeType: "tenant" as const,
      scopeId: "00000000-0000-0000-0000-000000000000",
      key: "agenda.slot_minutes",
      value: 15,
    },
    { scopeType: "branch" as const, scopeId: "b1", key: "agenda.slot_minutes", value: 10 },
    {
      scopeType: "tenant" as const,
      scopeId: "00000000-0000-0000-0000-000000000000",
      key: "solo.tenant",
      value: "t",
    },
  ];

  it("gana lo más específico y se informa el origen", () => {
    expect(resolveSetting({ key: "agenda.slot_minutes", branchId: "b1", rows })).toEqual({
      key: "agenda.slot_minutes",
      value: 10,
      source: "branch",
    });
    expect(resolveSetting({ key: "agenda.slot_minutes", branchId: "b2", rows })).toEqual({
      key: "agenda.slot_minutes",
      value: 15,
      source: "tenant",
    });
    expect(resolveSetting({ key: "solo.tenant", branchId: "b1", rows })).toEqual({
      key: "solo.tenant",
      value: "t",
      source: "tenant",
    });
  });

  it("cae al valor por defecto y lo dice", () => {
    expect(resolveSetting({ key: "inexistente", rows, defaultValue: 5 })).toEqual({
      key: "inexistente",
      value: 5,
      source: "default",
    });
  });

  it("si no hay valor ni defecto, es un error de dominio", () => {
    expect(() => resolveSetting({ key: "inexistente", rows })).toThrow(DomainError);
  });
});

describe("país y moneda del negocio (HU-127)", () => {
  it("acepta el único valor soportado hoy para cada clave", () => {
    expect(() => assertSettingValue("org.country", "AR")).not.toThrow();
    expect(() => assertSettingValue("finance.currency", "ARS")).not.toThrow();
  });

  it("rechaza un país o moneda no soportados todavía", () => {
    expect(() => assertSettingValue("org.country", "MX")).toThrow(DomainError);
    expect(() => assertSettingValue("finance.currency", "USD")).toThrow(/no es un valor soportado/);
  });

  it("no valida claves que no son país ni moneda", () => {
    expect(() => assertSettingValue("agenda.slot_minutes", 999)).not.toThrow();
  });
});

describe("terminología", () => {
  it("usa el valor del negocio y cae al del núcleo", () => {
    expect(resolveTerminology("party.singular", { "party.singular": "Paciente" })).toBe("Paciente");
    expect(resolveTerminology("party.singular", {})).toBe("Cliente");
    expect(() => resolveTerminology("no.existe", {})).toThrow(DomainError);
  });
});

describe("numeraciones", () => {
  it("formatea con prefijo y relleno", () => {
    expect(formatSequence("T", 7n)).toBe("T-00000007");
    expect(formatSequence("REC", 123n, 5)).toBe("REC-00123");
  });
});

describe("feriados (ORG-03)", () => {
  it("acepta un feriado válido", () => {
    expect(() => assertHolidayInput({ day: "2026-12-25", name: "Navidad" })).not.toThrow();
  });

  it("rechaza sin fecha válida o sin nombre", () => {
    expect(() => assertHolidayInput({ day: "25-12-2026", name: "Navidad" })).toThrow(/fecha/);
    expect(() => assertHolidayInput({ day: "2026-12-25", name: "  " })).toThrow(/nombre/);
  });
});

describe("certificado fiscal (COB-08, HU-120)", () => {
  const HOY = new Date("2026-12-10T00:00:00.000Z");

  it("sin certificado configurado, no se puede emitir", () => {
    expect(certificateStatus(null, 30, HOY)).toBe("sin_certificado");
    expect(canIssueInvoice("sin_certificado")).toBe(false);
  });

  it("vencido, no se puede emitir", () => {
    expect(certificateStatus("2026-12-01", 30, HOY)).toBe("vencido");
    expect(canIssueInvoice("vencido")).toBe(false);
  });

  it("por vencer dentro del aviso previo, todavía se puede emitir", () => {
    expect(certificateStatus("2026-12-20", 30, HOY)).toBe("por_vencer");
    expect(canIssueInvoice("por_vencer")).toBe(true);
  });

  it("vigente, fuera del aviso previo, se puede emitir", () => {
    expect(certificateStatus("2027-06-01", 30, HOY)).toBe("vigente");
    expect(canIssueInvoice("vigente")).toBe(true);
  });

  it("vence al terminar su día: el mismo día todavía es vigente/por vencer, no vencido", () => {
    expect(certificateStatus("2026-12-10", 30, HOY)).not.toBe("vencido");
  });
});
