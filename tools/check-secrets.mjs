#!/usr/bin/env node
/**
 * Escanea el árbol de trabajo (archivos rastreados por git, no el historial — eso es un trabajo
 * aparte) buscando patrones que parezcan credenciales reales (HU-152, `docs/seguridad.md`
 * §2.6/§3 — fila `check-secrets`).
 *
 * Qué busca:
 *   1. claves de AWS (`AKIA[0-9A-Z]{16}`);
 *   2. cabeceras de clave privada (`-----BEGIN ... PRIVATE KEY-----`);
 *   3. asignaciones a variables con nombre de credencial (`apiKey`, `secret`, `password`,
 *      `token`, etc.) cuyo valor "parece real" — ver `pareceValorReal`;
 *   4. cualquier archivo `.env*` rastreado por git que no sea `.env.example`.
 *
 * Qué NO busca (a propósito, por costo/alcance — ver la historia):
 *   - el historial de git (commits anteriores, ramas borradas);
 *   - archivos binarios o ignorados por git.
 *
 * Calibración contra falsos positivos: los fixtures de prueba del repo usan valores obviamente
 * ficticios (`"una-clave-larga-2026"`, `"token-de-prueba-1234"`, `"test-secret"`, UUIDs de
 * negocio de prueba como `"dddddddd-dddd-4ddd-8ddd-dddddddddddd"`) — `pareceValorReal` los
 * descarta por contener palabras de "es de prueba" o por tener la forma de un UUID/placeholder.
 *
 * Uso: node tools/check-secrets.mjs
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RAIZ = process.cwd();

const EXTENSIONES_BINARIAS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".pdf",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".zip",
  ".gz",
]);

/**
 * Palabras que delatan un valor de prueba/placeholder, no una credencial real. `ueba` (en vez de
 * `prueba`) a propósito: varias contraseñas de prueba llevan un símbolo en el medio para cumplir
 * la política de complejidad (`"Pr#ueba-..."`), y eso rompe una coincidencia literal de `prueba`.
 */
const MARCAS_DE_PRUEBA =
  /xxx|changeme|cambiar|your[_-]|example|ejemplo|demo|ueba|test|clave-larga|clave-nueva|clave-que-no|dummy|fake|placeholder|secreto|<.*>|localhost|sample|no-existe/i;

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Credenciales de demostración publicadas a propósito en la documentación (`docs/runbook.md`,
 * `docs/qa/protocolo.md`): si ya están ahí, documentadas para cualquiera que siga el runbook, no
 * son un secreto que este chequeo deba bloquear — lo contrario sería pedirle a `docs/` que mienta.
 */
function credencialesDocumentadas() {
  const archivos = ["docs/runbook.md", "docs/qa/protocolo.md"];
  let texto = "";
  for (const archivo of archivos) {
    try {
      texto += readFileSync(`${RAIZ}/${archivo}`, "utf8");
    } catch {
      // documento ausente: no aporta exenciones, no es un error de este chequeo
    }
  }
  return texto;
}

const DOCUMENTADAS = credencialesDocumentadas();

function pareceValorReal(valor) {
  if (valor.length < 16 || valor.length > 200) return false;
  if (MARCAS_DE_PRUEBA.test(valor)) return false;
  if (PATRON_UUID.test(valor)) return false;
  if (DOCUMENTADAS.includes(valor)) return false;
  // tiene que combinar letras y dígitos (o ser base64/hex largo) para parecer una credencial,
  // no una frase descriptiva
  const tieneLetra = /[a-zA-Z]/.test(valor);
  const tieneDigito = /[0-9]/.test(valor);
  if (!tieneLetra) return false;
  // una frase en español con espacios y guiones de prueba no es una credencial
  if (/\s/.test(valor)) return false;
  return tieneDigito || /^[A-Za-z0-9+/=_-]{24,}$/.test(valor);
}

const PATRONES = [
  {
    nombre: "clave de AWS",
    regex: /AKIA[0-9A-Z]{16}/g,
    extraer: (coincidencia) => coincidencia[0],
  },
  {
    nombre: "clave privada",
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
    extraer: (coincidencia) => coincidencia[0],
  },
  {
    nombre: "credencial asignada a variable sospechosa",
    regex:
      /\b(api[_-]?key|apikey|secret|password|passwd|token|access[_-]?key)\s*[:=]\s*["'`]([^"'`]+)["'`]/gi,
    extraer: (coincidencia) => coincidencia[2],
    validar: (valor) => pareceValorReal(valor),
  },
];

function archivosRastreados() {
  const salida = execFileSync("git", ["ls-files"], { cwd: RAIZ, encoding: "utf8" });
  return salida.split("\n").filter(Boolean);
}

function esBinario(ruta) {
  const punto = ruta.lastIndexOf(".");
  if (punto === -1) return false;
  return EXTENSIONES_BINARIAS.has(ruta.slice(punto).toLowerCase());
}

function main() {
  const archivos = archivosRastreados();
  const problemas = [];

  // 4) archivos .env rastreados que no sean .env.example
  for (const archivo of archivos) {
    const base = archivo.split("/").pop() ?? archivo;
    const esEnv = base === ".env" || (base.startsWith(".env.") && base !== ".env.example");
    if (esEnv) {
      problemas.push(`${archivo}: archivo de entorno rastreado por git (debería ser .env.example)`);
    }
  }

  for (const archivo of archivos) {
    if (esBinario(archivo)) continue;

    let contenido;
    try {
      contenido = readFileSync(`${RAIZ}/${archivo}`, "utf8");
    } catch {
      continue; // no es texto legible (o fue borrado entre `ls-files` y la lectura)
    }

    const lineas = contenido.split(/\r?\n/);
    for (let i = 0; i < lineas.length; i++) {
      const linea = lineas[i];
      for (const patron of PATRONES) {
        patron.regex.lastIndex = 0;
        for (const coincidencia of linea.matchAll(patron.regex)) {
          const valor = patron.extraer(coincidencia);
          if (patron.validar && !patron.validar(valor)) continue;
          problemas.push(`${archivo}:${i + 1}: posible ${patron.nombre}`);
        }
      }
    }
  }

  if (problemas.length > 0) {
    console.error("check-secrets: se encontraron posibles credenciales en el repositorio");
    for (const problema of problemas) console.error(`  - ${problema}`);
    process.exitCode = 1;
    return;
  }

  console.log(`check-secrets: sin hallazgos (${archivos.length} archivos rastreados)`);
}

main();
