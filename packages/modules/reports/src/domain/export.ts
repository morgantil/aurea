/**
 * Exportación a CSV (REP-03).
 *
 * El encabezado sale de las claves de la primera fila: todas las filas de un mismo reporte tienen
 * la misma forma, así que no hace falta declarar las columnas aparte.
 */

function escapar(valor: unknown): string {
  const texto = valor === null || valor === undefined ? "" : String(valor);
  return /[",\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const columnas = Object.keys(rows[0] as Record<string, unknown>);
  const encabezado = columnas.join(",");
  const filas = rows.map((fila) => columnas.map((columna) => escapar(fila[columna])).join(","));
  return [encabezado, ...filas].join("\r\n");
}
