import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { assertCanClose, assertNotClosed, assertType, FOLLOW_UP_TYPES } from "./follow-up.ts";

describe("assertType", () => {
  it("acepta cada tipo conocido", () => {
    for (const tipo of FOLLOW_UP_TYPES) {
      expect(() => assertType(tipo)).not.toThrow();
    }
  });

  it("rechaza un tipo desconocido", () => {
    expect(() => assertType("telepatía")).toThrow(DomainError);
  });
});

describe("assertCanClose", () => {
  it("rechaza cerrar sin resultado (RET-03)", () => {
    expect(() => assertCanClose(undefined)).toThrow(/necesita un resultado/);
    expect(() => assertCanClose("")).toThrow(/necesita un resultado/);
    expect(() => assertCanClose("   ")).toThrow(/necesita un resultado/);
  });

  it("acepta un resultado con contenido", () => {
    expect(() => assertCanClose("contactado, reprograma para el lunes")).not.toThrow();
  });
});

describe("assertNotClosed", () => {
  it("rechaza cerrar algo ya cerrado", () => {
    expect(() => assertNotClosed("closed")).toThrow(/ya está cerrado/);
  });

  it("permite cerrar algo abierto", () => {
    expect(() => assertNotClosed("open")).not.toThrow();
  });
});
