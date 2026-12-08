import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertCanAuthorize,
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
  assertNotSelfAuthorized,
  buildSaleLines,
  discountPercent,
  exceedsDiscountCap,
  type QuoteLine,
  quoteTotal,
} from "./quote.ts";

function linea(overrides: Partial<QuoteLine> & { totalMinor: bigint }): QuoteLine {
  return {
    id: overrides.id ?? "l1",
    kind: overrides.kind ?? "service",
    description: overrides.description ?? "Servicio",
    quantity: overrides.quantity ?? 1,
    unitMinor: overrides.unitMinor ?? overrides.totalMinor,
    totalMinor: overrides.totalMinor,
    reason: overrides.reason ?? null,
  };
}

describe("líneas", () => {
  it("el descuento exige motivo y debe ser negativo", () => {
    expect(() =>
      assertLine("discount", { quantity: 1, totalMinor: -1000n, description: "Descuento" }),
    ).toThrow(/motivo/);
    expect(() =>
      assertLine("discount", { quantity: 1, totalMinor: 1000n, description: "D", reason: "x" }),
    ).toThrow(/negativa/);
    expect(() =>
      assertLine("service", { quantity: 1, totalMinor: -1000n, description: "S" }),
    ).toThrow(/negativo/);
  });

  it("rechaza cantidades y descripciones inválidas", () => {
    expect(() =>
      assertLine("service", { quantity: 0, totalMinor: 100n, description: "S" }),
    ).toThrow(/cantidad/);
    expect(() =>
      assertLine("service", { quantity: 1, totalMinor: 100n, description: " " }),
    ).toThrow(/descripción/);
  });
});

describe("totales y descuento", () => {
  const lineas = [
    linea({ id: "a", totalMinor: 45_000n }),
    linea({ id: "b", totalMinor: 30_000n }),
    linea({ id: "d", kind: "discount", totalMinor: -7_500n, reason: "Promoción" }),
  ];

  it("suma algebraica de líneas", () => {
    expect(quoteTotal(lineas)).toBe(67_500n);
  });

  it("el descuento no puede superar el subtotal", () => {
    expect(() => assertDiscountWithinSubtotal(lineas)).not.toThrow();
    expect(() =>
      assertDiscountWithinSubtotal([
        linea({ id: "a", totalMinor: 10_000n }),
        linea({ id: "d", kind: "discount", totalMinor: -20_000n, reason: "x" }),
      ]),
    ).toThrow(/supera el subtotal/);
  });

  it("calcula el porcentaje descontado", () => {
    expect(discountPercent(lineas)).toBeCloseTo(10, 2);
  });
});

describe("conversión con prorrateo", () => {
  it("la suma de las partes es exactamente el total, con centavos", () => {
    const lineas = [
      linea({ id: "a", totalMinor: 10_000n }),
      linea({ id: "b", totalMinor: 10_000n }),
      linea({ id: "c", totalMinor: 10_000n }),
    ];
    const partes = buildSaleLines(lineas, 10_000n);
    expect(partes.reduce((total, parte) => total + parte.assignedMinor, 0n)).toBe(10_000n);
  });

  it("reparte el total descontado, no el subtotal", () => {
    const lineas = [
      linea({ id: "a", totalMinor: 45_000n }),
      linea({ id: "b", totalMinor: 30_000n }),
      linea({ id: "d", kind: "discount", totalMinor: -7_500n, reason: "Promo" }),
    ];
    const partes = buildSaleLines(lineas, quoteTotal(lineas));
    expect(partes).toHaveLength(2);
    expect(partes.reduce((total, parte) => total + parte.assignedMinor, 0n)).toBe(67_500n);
  });

  it("rechaza presupuestos sin líneas o solo con descuentos", () => {
    expect(() => buildSaleLines([], 0n)).toThrow(/no tiene líneas/);
    expect(() =>
      buildSaleLines([linea({ id: "d", kind: "discount", totalMinor: -100n, reason: "x" })], 0n),
    ).toThrow(/solo tiene descuentos/);
  });
});

describe("estados", () => {
  it("permite convertir borrador y enviado, no convertido", () => {
    expect(() => assertCanConvert("draft")).not.toThrow();
    expect(() => assertCanConvert("sent")).not.toThrow();
    expect(() => assertCanConvert("converted")).toThrow(/ya fue convertido/);
    expect(() => assertCanConvert("cancelled")).toThrow(DomainError);
  });

  it("rechaza un presupuesto vencido", () => {
    expect(() => assertCanConvert("draft", "2026-01-01", "2026-06-01")).toThrow(/vencido/);
    expect(() => assertCanConvert("draft", "2026-12-31", "2026-06-01")).not.toThrow();
  });

  it("solo autoriza lo que está pendiente (CA-03)", () => {
    expect(() => assertCanAuthorize("pending_authorization")).not.toThrow();
    expect(() => assertCanAuthorize("draft")).toThrow(/no está pendiente/);
  });

  it("quien pidió el descuento no puede autorizarlo él mismo (VTA-04)", () => {
    expect(() => assertNotSelfAuthorized("u1", "u1")).toThrow(/no puede autorizar/);
    expect(() => assertNotSelfAuthorized("u1", "u2")).not.toThrow();
    expect(() => assertNotSelfAuthorized(null, "u2")).not.toThrow();
    expect(() => assertNotSelfAuthorized("u1", undefined)).not.toThrow();
  });
});

describe("tope de descuento (CA-03)", () => {
  it("un descuento exactamente en el tope no lo supera", () => {
    const lineas = [
      linea({ id: "a", totalMinor: 1_000n }),
      linea({ id: "d", kind: "discount", totalMinor: -100n, reason: "x" }),
    ];
    expect(exceedsDiscountCap(lineas, 10)).toBe(false);
  });

  it("un descuento por encima del tope sí lo supera", () => {
    const lineas = [
      linea({ id: "a", totalMinor: 1_000n }),
      linea({ id: "d", kind: "discount", totalMinor: -150n, reason: "x" }),
    ];
    expect(exceedsDiscountCap(lineas, 10)).toBe(true);
  });
});
