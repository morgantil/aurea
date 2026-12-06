import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { buildImportPreview, parseCsv } from "./import.ts";

describe("parseCsv", () => {
  it("parsea filas y columnas separadas por coma", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("respeta un campo entre comillas que contiene una coma", () => {
    expect(parseCsv('fullName,document\n"Pérez, Juan",123')).toEqual([
      ["fullName", "document"],
      ["Pérez, Juan", "123"],
    ]);
  });

  it('entiende una comilla escapada ("") dentro de un campo entre comillas', () => {
    expect(parseCsv('a\n"dijo ""hola"""')).toEqual([["a"], ['dijo "hola"']]);
  });

  it("ignora líneas vacías al final", () => {
    expect(parseCsv("a,b\n1,2\n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("buildImportPreview", () => {
  it("rechaza un archivo vacío", () => {
    expect(() => buildImportPreview("")).toThrow(DomainError);
  });

  it("no encuentra ningún error en filas válidas, sin importar el orden de las columnas", () => {
    const csv = "document,fullName\n111,Ana García\n222,Juan Pérez";
    const preview = buildImportPreview(csv);
    expect(preview.totalRows).toBe(2);
    expect(preview.validRows).toBe(2);
    expect(preview.invalidRows).toBe(0);
    expect(preview.rows[0]).toMatchObject({
      line: 2,
      data: { document: "111", fullName: "Ana García" },
      errors: [],
    });
  });

  it("marca con su error la fila sin nombre y apellido, sin tocar las demás", () => {
    const csv = "fullName,document\nAna García,111\nSoloUnNombre,222\nJuan Pérez,333";
    const preview = buildImportPreview(csv);
    expect(preview.totalRows).toBe(3);
    expect(preview.validRows).toBe(2);
    expect(preview.invalidRows).toBe(1);
    const invalida = preview.rows.find((f) => f.errors.length > 0);
    expect(invalida?.line).toBe(3);
    expect(invalida?.errors[0]).toMatch(/nombre y apellido/);
  });

  it("marca un correo inválido", () => {
    const csv = "fullName,email\nAna García,no-es-un-correo";
    const preview = buildImportPreview(csv);
    expect(preview.invalidRows).toBe(1);
    expect(preview.rows[0]?.errors[0]).toMatch(/correo/);
  });
});
