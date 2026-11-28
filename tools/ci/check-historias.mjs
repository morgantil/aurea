/**
 * Verifica que toda pantalla tenga historia de usuario.
 *
 * La deuda de documentación se reabre sola: se agrega una pantalla, se olvida la historia y nadie lo
 * nota hasta que alguien intenta probarla. Este chequeo convierte ese olvido en una verificación que
 * falla.
 *
 * Qué comprueba:
 *   1. `docs/historias/cobertura.md` no tiene filas con ❌ en la columna «Historia»;
 *   2. cada `HU-###` citado existe como archivo.
 *
 * Uso: node tools/ci/check-historias.mjs
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = process.cwd();
const HISTORIAS = join(RAIZ, "docs", "historias");
const COBERTURA = join(HISTORIAS, "cobertura.md");

if (!existsSync(COBERTURA)) {
  console.error("check-historias: falta docs/historias/cobertura.md");
  process.exit(1);
}

const lineas = readFileSync(COBERTURA, "utf8").split(/\r?\n/);
const problemas = [];
let filasDePantalla = 0;

for (const linea of lineas) {
  if (!linea.trim().startsWith("|")) continue;
  const celdas = linea
    .split("|")
    .slice(1, -1)
    .map((celda) => celda.trim());
  if (celdas.length < 4) continue;

  const [pantalla, historia] = celdas;
  if (/^-+$/.test(pantalla) || pantalla === "Pantalla") continue;
  // las filas de la tabla de cobertura citan historias o marcan ❌
  if (!/HU-\d{3}/.test(historia) && !historia.includes("❌")) continue;

  filasDePantalla += 1;
  if (historia.includes("❌") || historia === "") {
    problemas.push(`sin historia: ${pantalla}`);
    continue;
  }

  for (const referencia of historia.match(/HU-\d{3}/g) ?? []) {
    const archivos = readdirSync(HISTORIAS).filter((archivo) => archivo.startsWith(referencia));
    if (archivos.length === 0) {
      problemas.push(`${pantalla} cita ${referencia}, pero no existe el archivo`);
    }
  }
}

if (filasDePantalla === 0) {
  console.error("check-historias: no se encontró ninguna fila de pantalla; revisá el formato");
  process.exit(1);
}

if (problemas.length > 0) {
  console.error("check-historias: hay pantallas sin historia\n");
  for (const problema of problemas) console.error(`  ${problema}`);
  console.error(
    `\n${problemas.length} problema(s). Escribí la historia antes de dar la pantalla por hecha.`,
  );
  process.exit(1);
}

console.log(`check-historias: ${filasDePantalla} flujos documentados y sin huecos`);
