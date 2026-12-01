import { describe, expect, it } from "vitest";
import { toCsv } from "./export.ts";

describe("exportación a CSV (REP-03)", () => {
  it("usa las claves de la primera fila como encabezado", () => {
    const csv = toCsv([
      { a: "1", b: "2" },
      { a: "3", b: "4" },
    ]);
    expect(csv).toBe("a,b\r\n1,2\r\n3,4");
  });

  it("sin filas, devuelve vacío", () => {
    expect(toCsv([])).toBe("");
  });

  it("escapa comas, comillas y saltos de línea", () => {
    const csv = toCsv([{ nombre: 'Dra. "Pérez", Sofía', nota: "línea 1\nlínea 2" }]);
    expect(csv).toBe('nombre,nota\r\n"Dra. ""Pérez"", Sofía","línea 1\nlínea 2"');
  });

  it("null y undefined se escriben vacíos, no como texto literal", () => {
    const csv = toCsv([{ a: null, b: undefined, c: 0 }]);
    expect(csv).toBe("a,b,c\r\n,,0");
  });
});
