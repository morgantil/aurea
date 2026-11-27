import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  adjustTo,
  applyMovement,
  assertConsumption,
  assertProduct,
  fromScaled,
  isLowStock,
  marginBps,
  stockValue,
  toScaled,
} from "./inventory.ts";

describe("escala de cantidades", () => {
  it("convierte a milésimas sin punto flotante", () => {
    expect(toScaled(1)).toBe(1000);
    expect(toScaled("2.5")).toBe(2500);
    expect(toScaled("0,125")).toBe(125);
    expect(toScaled(0.1 + 0.2)).toBe(300);
  });

  it("vuelve a texto con tres decimales", () => {
    expect(fromScaled(2500)).toBe("2.500");
    expect(fromScaled(0)).toBe("0.000");
  });

  it("rechaza valores inválidos", () => {
    expect(() => toScaled("no-es-numero")).toThrow(DomainError);
  });
});

describe("movimientos", () => {
  it("suma y resta según el tipo", () => {
    expect(applyMovement(1000, { kind: "in", quantityScaled: 500 })).toBe(1500);
    expect(applyMovement(1000, { kind: "out", quantityScaled: 400 })).toBe(600);
  });

  it("no deja el stock negativo", () => {
    expect(() => applyMovement(1000, { kind: "out", quantityScaled: 1500 })).toThrow(/negativo/);
  });

  it("permite negativo solo si se autoriza", () => {
    expect(
      applyMovement(1000, { kind: "out", quantityScaled: 1500 }, { allowNegative: true }),
    ).toBe(-500);
  });

  it("rechaza cantidades no positivas", () => {
    expect(() => applyMovement(0, { kind: "in", quantityScaled: 0 })).toThrow(DomainError);
    expect(() => applyMovement(0, { kind: "in", quantityScaled: -5 })).toThrow(DomainError);
  });
});

describe("ajustes por conteo", () => {
  it("calcula la diferencia y su dirección", () => {
    expect(adjustTo(1000, 1500)).toEqual({ direction: "in", quantityScaled: 500 });
    expect(adjustTo(1000, 600)).toEqual({ direction: "out", quantityScaled: 400 });
  });

  it("sin diferencia no hay movimiento", () => {
    expect(adjustTo(1000, 1000)).toBeNull();
  });

  it("rechaza conteos negativos", () => {
    expect(() => adjustTo(1000, -1)).toThrow(/negativo/);
  });
});

describe("valor y mínimo", () => {
  it("valora el stock a costo", () => {
    expect(stockValue(1_000n, 2500)).toBe(2_500n);
    expect(stockValue(1_000n, 0)).toBe(0n);
  });

  it("avisa cuando está en el mínimo o por debajo", () => {
    expect(isLowStock(500, 500)).toBe(true);
    expect(isLowStock(600, 500)).toBe(false);
    // sin mínimo definido no se avisa
    expect(isLowStock(0, 0)).toBe(false);
  });

  it("calcula el margen en puntos básicos", () => {
    expect(marginBps(1_000n, 2_000n)).toBe(5_000);
    expect(marginBps(1_000n, 0n)).toBe(0);
  });
});

describe("productos y consumos", () => {
  it("valida el producto", () => {
    expect(() =>
      assertProduct({ code: "crema-1", name: "Crema", costMinor: 100n, priceMinor: 200n }),
    ).not.toThrow();
    expect(() =>
      assertProduct({ code: "MAL", name: "Crema", costMinor: 100n, priceMinor: 200n }),
    ).toThrow(/código/);
    expect(() =>
      assertProduct({ code: "ok-1", name: " ", costMinor: 100n, priceMinor: 200n }),
    ).toThrow(/nombre/);
    expect(() =>
      assertProduct({ code: "ok-1", name: "X", costMinor: -1n, priceMinor: 200n }),
    ).toThrow(/negativos/);
  });

  it("el consumo debe ser positivo", () => {
    expect(() => assertConsumption(0)).toThrow(/mayor que cero/);
    expect(() => assertConsumption(500)).not.toThrow();
  });
});
