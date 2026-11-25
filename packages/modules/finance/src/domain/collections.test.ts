import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  agingBucket,
  agingReport,
  allocatePayment,
  daysBetween,
  type OpenSale,
  outstandingOf,
  receiptNumber,
} from "./collections.ts";

function venta(id: string, total: bigint, pagado: bigint, fecha: string): OpenSale {
  return { saleId: id, totalMinor: total, paidMinor: pagado, convertedAt: fecha };
}

describe("imputación", () => {
  const ventas = [
    venta("v2", 30_000n, 0n, "2026-03-10T10:00:00Z"),
    venta("v1", 20_000n, 0n, "2026-03-01T10:00:00Z"),
    venta("v3", 40_000n, 0n, "2026-04-01T10:00:00Z"),
  ];

  it("aplica a la venta más vieja primero", () => {
    const resultado = allocatePayment(25_000n, ventas);
    expect(resultado.allocations).toEqual([
      { saleId: "v1", amountMinor: 20_000n },
      { saleId: "v2", amountMinor: 5_000n },
    ]);
    expect(resultado.unappliedMinor).toBe(0n);
  });

  it("el excedente queda a favor y no se imputa", () => {
    const resultado = allocatePayment(100_000n, ventas);
    expect(resultado.allocations.reduce((t, a) => t + a.amountMinor, 0n)).toBe(90_000n);
    expect(resultado.unappliedMinor).toBe(10_000n);
  });

  it("respeta el orden indicado por el operador", () => {
    const resultado = allocatePayment(25_000n, ventas, { preferSaleIds: ["v3"] });
    expect(resultado.allocations[0]).toEqual({ saleId: "v3", amountMinor: 25_000n });
  });

  it("ignora ventas ya pagadas", () => {
    const pagadas = [venta("v0", 10_000n, 10_000n, "2026-02-01T10:00:00Z"), ...ventas];
    const resultado = allocatePayment(15_000n, pagadas);
    expect(resultado.allocations.map((a) => a.saleId)).toEqual(["v1"]);
  });

  it("calcula lo pendiente de una venta", () => {
    expect(outstandingOf(venta("x", 1000n, 300n, "2026-01-01T00:00:00Z"))).toBe(700n);
  });

  it("rechaza pagos no positivos", () => {
    expect(() => allocatePayment(0n, ventas)).toThrow(DomainError);
  });
});

describe("antigüedad", () => {
  it("clasifica por tramos", () => {
    expect(agingBucket(0)).toBe("d0_30");
    expect(agingBucket(30)).toBe("d0_30");
    expect(agingBucket(31)).toBe("d31_60");
    expect(agingBucket(75)).toBe("d61_90");
    expect(agingBucket(200)).toBe("d90_plus");
  });

  it("cuenta los días entre fechas", () => {
    expect(daysBetween("2026-03-01T00:00:00Z", "2026-03-31T00:00:00Z")).toBe(30);
  });

  it("agrupa la deuda por tramo y suma el total", () => {
    const resumen = agingReport(
      [
        { patientId: "a", convertedAt: "2026-03-01T00:00:00Z", outstandingMinor: 10_000n },
        { patientId: "b", convertedAt: "2026-01-01T00:00:00Z", outstandingMinor: 5_000n },
        { patientId: "c", convertedAt: "2026-03-01T00:00:00Z", outstandingMinor: 0n },
      ],
      "2026-03-31T00:00:00Z",
    );
    expect(resumen.d0_30).toBe(10_000n);
    // 89 días desde 2026-01-01: cae en el tramo 61-90, no en el de más de 90
    expect(resumen.d61_90).toBe(5_000n);
    expect(resumen.total).toBe(15_000n);
  });
});

describe("recibos", () => {
  it("numera con seis dígitos", () => {
    expect(receiptNumber("ABCD", 1)).toBe("ABCD-000001");
    expect(receiptNumber("ABCD", 1234)).toBe("ABCD-001234");
  });

  it("rechaza secuencias inválidas", () => {
    expect(() => receiptNumber("ABCD", 0)).toThrow(DomainError);
  });
});
