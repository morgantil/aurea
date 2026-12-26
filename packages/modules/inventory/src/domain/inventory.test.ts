import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  adjustTo,
  applyMovement,
  assertConsumption,
  assertExpiredConsumptionReason,
  assertLot,
  assertProduct,
  assertProductActive,
  assertSupplier,
  fromScaled,
  isLotExpired,
  isLowStock,
  isProductAvailableInBranch,
  lotStatus,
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

  it("un insumo inactivo no se puede consumir ni comprar (INV-01)", () => {
    expect(() => assertProductActive(false)).toThrow(/inactivo/);
    expect(() => assertProductActive(true)).not.toThrow();
  });
});

describe("lotes y vencimientos (INV-05)", () => {
  const hoy = new Date("2026-06-15T12:00:00.000Z");

  it("un lote vence al pasar su día, no antes", () => {
    expect(isLotExpired("2026-06-14", hoy)).toBe(true);
    expect(isLotExpired("2026-06-15", hoy)).toBe(false);
    expect(isLotExpired("2026-06-16", hoy)).toBe(false);
  });

  it("el estado combina vencimiento y aviso previo configurable", () => {
    expect(lotStatus("2026-06-10", 30, hoy)).toBe("vencido");
    expect(lotStatus("2026-06-20", 30, hoy)).toBe("por_vencer"); // faltan 5 días, aviso a 30
    expect(lotStatus("2026-06-20", 2, hoy)).toBe("vigente"); // faltan 5 días, aviso a solo 2
    expect(lotStatus("2026-12-31", 30, hoy)).toBe("vigente");
  });

  it("sin días de aviso, solo avisa el día mismo del vencimiento", () => {
    expect(lotStatus("2026-06-17", 0, hoy)).toBe("vigente");
    expect(lotStatus("2026-06-15", 0, hoy)).toBe("por_vencer"); // vence hoy, todavía no vencido
    expect(lotStatus("2026-06-14", 0, hoy)).toBe("vencido"); // venció ayer
  });

  it("valida el lote antes de recibirlo", () => {
    expect(() =>
      assertLot({ code: "L-001", expiresAt: "2026-12-31", quantityScaled: 1000 }),
    ).not.toThrow();
    expect(() => assertLot({ code: "", expiresAt: "2026-12-31", quantityScaled: 1000 })).toThrow(
      /código/,
    );
    expect(() =>
      assertLot({ code: "L-001", expiresAt: "31-12-2026", quantityScaled: 1000 }),
    ).toThrow(/vencimiento/);
    expect(() => assertLot({ code: "L-001", expiresAt: "2026-12-31", quantityScaled: 0 })).toThrow(
      /positiva/,
    );
  });

  it("autorizar el consumo de un lote vencido necesita el motivo", () => {
    expect(() => assertExpiredConsumptionReason(undefined)).toThrow(DomainError);
    expect(() => assertExpiredConsumptionReason("  ")).toThrow(/motivo/);
    expect(() => assertExpiredConsumptionReason("autorizado por la directora")).not.toThrow();
  });
});

describe("disponibilidad de un producto por sucursal (CAT-02)", () => {
  it("sin sucursales declaradas, está disponible en cualquiera", () => {
    expect(isProductAvailableInBranch([], "cualquiera")).toBe(true);
  });

  it("con sucursales declaradas, solo está disponible en esas", () => {
    expect(isProductAvailableInBranch(["a"], "a")).toBe(true);
    expect(isProductAvailableInBranch(["a"], "b")).toBe(false);
  });
});

describe("proveedores (INV-07/HU-132)", () => {
  it("necesita un nombre", () => {
    expect(() => assertSupplier({ name: "" })).toThrow(DomainError);
    expect(() => assertSupplier({ name: "  " })).toThrow(/nombre/);
    expect(() => assertSupplier({ name: "Bellesur" })).not.toThrow();
  });
});
