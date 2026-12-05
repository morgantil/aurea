import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { assertNotResponded, assertScore } from "./survey.ts";

describe("assertScore", () => {
  it("rechaza fuera de 1 a 5", () => {
    expect(() => assertScore(0)).toThrow(DomainError);
    expect(() => assertScore(6)).toThrow(DomainError);
    expect(() => assertScore(2.5)).toThrow(DomainError);
  });

  it("acepta cualquier entero de 1 a 5", () => {
    for (const puntaje of [1, 2, 3, 4, 5]) {
      expect(() => assertScore(puntaje)).not.toThrow();
    }
  });
});

describe("assertNotResponded", () => {
  it("rechaza si ya tiene fecha de respuesta", () => {
    expect(() => assertNotResponded("2026-01-01T00:00:00.000Z")).toThrow(DomainError);
  });

  it("permite responder si todavía no tiene", () => {
    expect(() => assertNotResponded(null)).not.toThrow();
  });
});
