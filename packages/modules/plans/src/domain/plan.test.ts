import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertBranchAllowed,
  assertDefinitionActive,
  assertNotExpired,
  assertReversalReason,
  assertSufficientBalance,
  balanceFromMovements,
} from "./plan.ts";

describe("balanceFromMovements", () => {
  it("suma alta, consumo y reversa", () => {
    expect(balanceFromMovements([{ units: 10 }, { units: -1 }, { units: -1 }, { units: 1 }])).toBe(
      9,
    );
  });

  it("sin movimientos, el saldo es cero", () => {
    expect(balanceFromMovements([])).toBe(0);
  });
});

describe("assertDefinitionActive", () => {
  it("rechaza un plan inactivo", () => {
    expect(() => assertDefinitionActive(false)).toThrow(DomainError);
  });

  it("permite un plan activo", () => {
    expect(() => assertDefinitionActive(true)).not.toThrow();
  });
});

describe("assertNotExpired", () => {
  it("rechaza un plan cuya vigencia ya pasó", () => {
    expect(() => assertNotExpired("2020-01-01T00:00:00Z")).toThrow(DomainError);
  });

  it("permite un plan sin vencimiento", () => {
    expect(() => assertNotExpired(null)).not.toThrow();
  });

  it("permite un plan todavía vigente", () => {
    const futuro = new Date(Date.now() + 86_400_000).toISOString();
    expect(() => assertNotExpired(futuro)).not.toThrow();
  });
});

describe("assertBranchAllowed", () => {
  it("permite cualquier sucursal cuando la lista es null", () => {
    expect(() => assertBranchAllowed(null, "sucursal-1")).not.toThrow();
  });

  it("rechaza una sucursal fuera de la lista habilitada", () => {
    expect(() => assertBranchAllowed(["sucursal-1"], "sucursal-2")).toThrow(DomainError);
  });

  it("permite una sucursal dentro de la lista", () => {
    expect(() => assertBranchAllowed(["sucursal-1", "sucursal-2"], "sucursal-2")).not.toThrow();
  });
});

describe("assertSufficientBalance", () => {
  it("rechaza saldo cero sin la excepción", () => {
    expect(() => assertSufficientBalance(0, false)).toThrow(DomainError);
  });

  it("rechaza saldo negativo sin la excepción", () => {
    expect(() => assertSufficientBalance(-1, false)).toThrow(DomainError);
  });

  it("permite saldo cero con la excepción", () => {
    expect(() => assertSufficientBalance(0, true)).not.toThrow();
  });

  it("permite saldo positivo sin la excepción", () => {
    expect(() => assertSufficientBalance(1, false)).not.toThrow();
  });
});

describe("assertReversalReason", () => {
  it("rechaza una reversa sin motivo", () => {
    expect(() => assertReversalReason(undefined)).toThrow(DomainError);
    expect(() => assertReversalReason("   ")).toThrow(DomainError);
  });

  it("permite una reversa con motivo", () => {
    expect(() => assertReversalReason("turno cancelado por error")).not.toThrow();
  });
});
