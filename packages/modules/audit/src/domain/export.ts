/**
 * Exportación a CSV (AUD-08).
 *
 * Mismo criterio que `toCsv` de `@aurea/module-reports` (encabezado desde las claves de la
 * primera fila), repetido acá en vez de importado: `reports` ya depende de `audit` (usa
 * `recordAccess` para dejar registro de sus propias exportaciones), así que lo inverso formaría
 * un ciclo. Es la misma razón, documentada igual, que ya aceptó el proyecto para
 * `tools/audit/verify-integrity.mjs` con el algoritmo de huella.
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
