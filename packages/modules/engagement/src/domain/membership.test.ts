import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { assertMinPoints, assertTierName, type MembershipTier, pickTier } from "./membership.ts";

describe("assertTierName", () => {
  it("rechaza vacío", () => {
    expect(() => assertTierName("")).toThrow(DomainError);
    expect(() => assertTierName("   ")).toThrow(DomainError);
  });

  it("acepta un nombre con contenido", () => {
    expect(() => assertTierName("Oro")).not.toThrow();
  });
});

describe("assertMinPoints", () => {
  it("rechaza negativos y no enteros", () => {
    expect(() => assertMinPoints(-1)).toThrow(DomainError);
    expect(() => assertMinPoints(1.5)).toThrow(DomainError);
  });

  it("acepta cero y positivos", () => {
    expect(() => assertMinPoints(0)).not.toThrow();
    expect(() => assertMinPoints(500)).not.toThrow();
  });
});

describe("pickTier", () => {
  const niveles: MembershipTier[] = [
    { id: "bronce", name: "Bronce", minPoints: 0 },
    { id: "plata", name: "Plata", minPoints: 200 },
    { id: "oro", name: "Oro", minPoints: 500 },
  ];

  it("elige el nivel más alto cuyo umbral no supera el saldo", () => {
    expect(pickTier(niveles, 0)?.id).toBe("bronce");
    expect(pickTier(niveles, 199)?.id).toBe("bronce");
    expect(pickTier(niveles, 200)?.id).toBe("plata");
    expect(pickTier(niveles, 499)?.id).toBe("plata");
    expect(pickTier(niveles, 500)?.id).toBe("oro");
    expect(pickTier(niveles, 10_000)?.id).toBe("oro");
  });

  it("no elige ninguno si no alcanza el umbral más bajo", () => {
    const sinBronceGratis = niveles.slice(1); // plata y oro, ninguno en 0
    expect(pickTier(sinBronceGratis, 0)).toBeNull();
  });

  it("no se confunde con el orden de la lista", () => {
    const desordenados = [niveles[2], niveles[0], niveles[1]].filter(
      (nivel): nivel is MembershipTier => nivel !== undefined,
    );
    expect(pickTier(desordenados, 250)?.id).toBe("plata");
  });
});
