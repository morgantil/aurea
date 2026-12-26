import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertCategoryInput,
  assertPackageInput,
  assertServiceCostsInput,
  assertServiceInput,
  closingDateFor,
  isActiveOn,
  isAvailableInBranch,
  packageDuration,
  packageItemsTotal,
  resolvePrice,
} from "./catalog.ts";

const TODO = "00000000-0000-0000-0000-000000000000";
const SUCURSAL = "aaaaaaaa-0000-4000-8000-00000000000a";

describe("servicios", () => {
  it("valida código, nombre y duración", () => {
    expect(() =>
      assertServiceInput({ code: "limpieza-facial", name: "Limpieza", durationMinutes: 60 }),
    ).not.toThrow();
    expect(() => assertServiceInput({ code: "MAL", name: "X", durationMinutes: 60 })).toThrow(
      /código/,
    );
    expect(() => assertServiceInput({ code: "ok-1", name: "  ", durationMinutes: 60 })).toThrow(
      /nombre/,
    );
    expect(() => assertServiceInput({ code: "ok-1", name: "X", durationMinutes: 0 })).toThrow(
      /duración/,
    );
    expect(() => assertServiceInput({ code: "ok-1", name: "X", durationMinutes: 2000 })).toThrow(
      /24 horas/,
    );
  });
});

describe("precios versionados", () => {
  const precios = [
    {
      branchId: TODO,
      amountMinor: 45_000n,
      currency: "ARS",
      validFrom: "2026-01-01",
      validTo: "2026-05-31",
    },
    {
      branchId: TODO,
      amountMinor: 50_000n,
      currency: "ARS",
      validFrom: "2026-06-01",
      validTo: null,
    },
    {
      branchId: SUCURSAL,
      amountMinor: 55_000n,
      currency: "ARS",
      validFrom: "2026-06-01",
      validTo: null,
    },
  ];

  it("sabe si una versión estaba vigente", () => {
    expect(isActiveOn(precios[1]!, "2026-07-01")).toBe(true);
    expect(isActiveOn(precios[0]!, "2026-07-01")).toBe(false);
    expect(isActiveOn(precios[0]!, "2026-03-15")).toBe(true);
  });

  it("la sucursal gana sobre el negocio", () => {
    expect(resolvePrice(precios, { branchId: SUCURSAL, onDate: "2026-07-01" })).toEqual({
      amountMinor: 55_000n,
      currency: "ARS",
      source: "branch",
    });
  });

  it("sin precio propio, usa el del negocio", () => {
    expect(resolvePrice(precios, { branchId: "otra", onDate: "2026-07-01" })).toEqual({
      amountMinor: 50_000n,
      currency: "ARS",
      source: "tenant",
    });
  });

  it("respeta la fecha histórica: en marzo valía el precio viejo", () => {
    expect(resolvePrice(precios, { branchId: "otra", onDate: "2026-03-15" })).toMatchObject({
      amountMinor: 45_000n,
      source: "tenant",
    });
  });

  it("falla si no hay precio vigente", () => {
    expect(() => resolvePrice(precios, { branchId: "otra", onDate: "2025-01-01" })).toThrow(
      DomainError,
    );
  });

  it("cierra la versión anterior el día previo", () => {
    expect(closingDateFor("2026-06-01")).toBe("2026-05-31");
    expect(closingDateFor("2026-03-01")).toBe("2026-02-28");
  });
});

describe("paquetes", () => {
  it("rechaza paquetes vacíos, sin precio o con cantidades inválidas", () => {
    expect(() => assertPackageInput({ code: "p", name: "P", priceMinor: 100n, items: [] })).toThrow(
      /al menos un ítem/,
    );
    expect(() =>
      assertPackageInput({
        code: "p",
        name: "P",
        priceMinor: 0n,
        items: [{ serviceId: "s", quantity: 1 }],
      }),
    ).toThrow(/precio/);
    expect(() =>
      assertPackageInput({
        code: "p",
        name: "P",
        priceMinor: 100n,
        items: [{ serviceId: "s", quantity: 0 }],
      }),
    ).toThrow(/cantidad/);
  });

  it("un ítem es un servicio o un producto, nunca los dos ni ninguno (CAT-02)", () => {
    expect(() =>
      assertPackageInput({ code: "p", name: "P", priceMinor: 100n, items: [{ quantity: 1 }] }),
    ).toThrow(/servicio o un producto/);
    expect(() =>
      assertPackageInput({
        code: "p",
        name: "P",
        priceMinor: 100n,
        items: [{ serviceId: "s", productId: "pr", quantity: 1 }],
      }),
    ).toThrow(/servicio o un producto/);
    expect(() =>
      assertPackageInput({
        code: "p",
        name: "P",
        priceMinor: 100n,
        items: [{ productId: "pr", quantity: 2 }],
      }),
    ).not.toThrow();
  });

  it("suma la duración total del paquete", () => {
    expect(
      packageDuration([
        { durationMinutes: 60, quantity: 2 },
        { durationMinutes: 30, quantity: 1 },
      ]),
    ).toBe(150);
  });

  it("rechaza un valor unitario negativo (CAT-03)", () => {
    expect(() =>
      assertPackageInput({
        code: "p",
        name: "P",
        priceMinor: 100n,
        items: [{ serviceId: "s", quantity: 1, unitPriceMinor: -1n }],
      }),
    ).toThrow(/valor/);
  });

  it("acepta un valor unitario en cero: el valor del ítem todavía no se definió (CAT-03)", () => {
    expect(() =>
      assertPackageInput({
        code: "p",
        name: "P",
        priceMinor: 100n,
        items: [{ serviceId: "s", quantity: 1, unitPriceMinor: 0n }],
      }),
    ).not.toThrow();
  });
});

describe("totales de ítems de un paquete (CAT-03)", () => {
  it("suma cantidad y valor de los ítems, sin tocar el precio cerrado del paquete", () => {
    expect(
      packageItemsTotal([
        { quantity: 2, unitPriceMinor: 1_000n },
        { quantity: 1, unitPriceMinor: 500n },
      ]),
    ).toEqual({ totalQuantity: 3, totalValueMinor: 2_500n });
  });

  it("sin ítems, el total es cero", () => {
    expect(packageItemsTotal([])).toEqual({ totalQuantity: 0, totalValueMinor: 0n });
  });
});

describe("categorías (CAT-10)", () => {
  it("valida el nombre", () => {
    expect(() => assertCategoryInput({ name: "Faciales" })).not.toThrow();
    expect(() => assertCategoryInput({ name: "  " })).toThrow(/nombre/);
  });
});

describe("disponibilidad por sucursal (CAT-09)", () => {
  it("sin sucursales declaradas, está disponible en cualquiera", () => {
    expect(isAvailableInBranch([], SUCURSAL)).toBe(true);
  });

  it("con sucursales declaradas, solo está disponible en esas", () => {
    expect(isAvailableInBranch([SUCURSAL], SUCURSAL)).toBe(true);
    expect(isAvailableInBranch([SUCURSAL], "bbbbbbbb-0000-4000-8000-00000000000b")).toBe(false);
  });
});

describe("costos y comisiones de procedimiento (CAT-07)", () => {
  it("acepta valores válidos, incluyendo los límites 0 y 100", () => {
    expect(() =>
      assertServiceCostsInput({
        costProfessionalFixedMinor: 1000n,
        costProfessionalPercent: 15.5,
        commissionFixedMinor: 500n,
        commissionPercent: 0,
      }),
    ).not.toThrow();
    expect(() => assertServiceCostsInput({ costProfessionalPercent: 100 })).not.toThrow();
    expect(() => assertServiceCostsInput({})).not.toThrow();
  });

  it("rechaza un costo profesional fijo negativo", () => {
    expect(() => assertServiceCostsInput({ costProfessionalFixedMinor: -1n })).toThrow(/costo/);
  });

  it("rechaza una comisión por importe negativa", () => {
    expect(() => assertServiceCostsInput({ commissionFixedMinor: -1n })).toThrow(/comisión/);
  });

  it("rechaza un costo profesional porcentual fuera de 0–100", () => {
    expect(() => assertServiceCostsInput({ costProfessionalPercent: -1 })).toThrow(/entre 0 y 100/);
    expect(() => assertServiceCostsInput({ costProfessionalPercent: 101 })).toThrow(
      /entre 0 y 100/,
    );
  });

  it("rechaza una comisión porcentual fuera de 0–100", () => {
    expect(() => assertServiceCostsInput({ commissionPercent: -1 })).toThrow(/entre 0 y 100/);
    expect(() => assertServiceCostsInput({ commissionPercent: 101 })).toThrow(/entre 0 y 100/);
  });
});
