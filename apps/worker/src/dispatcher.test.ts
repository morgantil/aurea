import { describe, expect, it } from "vitest";
import { backoffFor } from "./dispatcher.ts";

describe("despachador de eventos", () => {
  it("la espera entre reintentos crece exponencialmente y tiene techo conocido", () => {
    expect(backoffFor(0)).toBe(500);
    expect(backoffFor(1)).toBe(500);
    expect(backoffFor(2)).toBe(1000);
    expect(backoffFor(3)).toBe(2000);
    expect(backoffFor(4)).toBe(4000);
    expect(backoffFor(5)).toBe(8000);
  });
});
