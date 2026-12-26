import { describe, expect, it } from "vitest";
import { type ChainedRow, computeLogHash, verifyChain } from "./integrity.ts";

function fila(parcial: Partial<ChainedRow> & { id: string }): ChainedRow {
  return {
    tenantId: "t1",
    actorUserId: null,
    impersonatedBy: null,
    action: "test.action",
    entityType: null,
    entityId: null,
    outcome: "success",
    detail: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    hash: null,
    prevHash: null,
    ...parcial,
  };
}

function encadenar(filas: ChainedRow[]): ChainedRow[] {
  let prevHash: string | null = null;
  return filas.map((f) => {
    const hash = computeLogHash(prevHash, f);
    const conHash = { ...f, prevHash, hash };
    prevHash = hash;
    return conHash;
  });
}

describe("integridad encadenada de la bitácora (AUD-06)", () => {
  it("una cadena sin alterar no tiene rupturas", () => {
    const filas = encadenar([fila({ id: "1" }), fila({ id: "2" }), fila({ id: "3" })]);
    expect(verifyChain(filas)).toEqual([]);
  });

  it("detecta una fila alterada después de escrita", () => {
    const filas = encadenar([fila({ id: "1" }), fila({ id: "2" }), fila({ id: "3" })]);
    // se cambia el contenido de la fila 2 pero se deja su `hash` guardado intacto (quien altera
    // una fila no sabe que tiene que recalcular la huella para disimularlo)
    const alteradas = filas.map((f) => (f.id === "2" ? { ...f, action: "otra.accion" } : f));
    const rupturas = verifyChain(alteradas);
    expect(rupturas).toEqual([{ id: "2", createdAt: filas[1]?.createdAt, kind: "altered" }]);
  });

  it("si además se recalcula la huella de la fila alterada, la ruptura se traslada a la siguiente", () => {
    const filas = encadenar([fila({ id: "1" }), fila({ id: "2" }), fila({ id: "3" })]);
    const segunda = filas[1] as ChainedRow;
    const contenidoAlterado = { ...segunda, action: "otra.accion" };
    const huellaRecalculada = computeLogHash(contenidoAlterado.prevHash, contenidoAlterado);
    const disimulada = filas.map((f) =>
      f.id === "2" ? { ...contenidoAlterado, hash: huellaRecalculada } : f,
    );
    const rupturas = verifyChain(disimulada);
    // el contenido ahora coincide con su propia huella, pero esa huella ya no es la que la fila
    // 3 esperaba como `prevHash` — la alteración se detecta igual, como un hueco en la cadena
    expect(rupturas).toEqual([{ id: "3", createdAt: filas[2]?.createdAt, kind: "gap" }]);
  });

  it("detecta una fila faltante (borrada entre dos reales)", () => {
    const filas = encadenar([fila({ id: "1" }), fila({ id: "2" }), fila({ id: "3" })]);
    const sinLaDel2 = filas.filter((f) => f.id !== "2");
    const rupturas = verifyChain(sinLaDel2);
    expect(rupturas).toEqual([{ id: "3", createdAt: filas[2]?.createdAt, kind: "gap" }]);
  });

  it("una fila sin hash (de antes de este mecanismo) no se evalúa y cierra la cadena vieja", () => {
    const sinHash = fila({ id: "0" });
    const filas = encadenar([fila({ id: "1" }), fila({ id: "2" })]);
    expect(verifyChain([sinHash, ...filas])).toEqual([]);
  });

  it("la misma huella previa produce la misma huella para el mismo contenido (determinístico)", () => {
    const a = computeLogHash(null, fila({ id: "1" }));
    const b = computeLogHash(null, fila({ id: "1" }));
    expect(a).toBe(b);
  });

  it("cambiar la huella previa cambia la huella resultante", () => {
    const a = computeLogHash(null, fila({ id: "1" }));
    const b = computeLogHash("otra-huella", fila({ id: "1" }));
    expect(a).not.toBe(b);
  });
});
