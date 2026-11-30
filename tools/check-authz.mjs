#!/usr/bin/env node
/**
 * Verifica que todo endpoint mutante (POST/PUT/PATCH/DELETE) de un módulo de negocio declare su
 * permiso con `requirePermission(...)`, y que el permiso exista en el catálogo de `iam`.
 *
 * No chequea los endpoints de lectura (GET): ese es el siguiente paso, no este.
 *
 * Exentos, con su motivo:
 *  - `iam` y `platform`: tienen su propio esquema de autenticación, ya revisado a mano
 *    (identidad real / operador de plataforma), no el genérico de negocio.
 *  - `portal`: el paciente entra con su propio token (`sesion(request)`), no con un permiso de
 *    negocio — salvo `/v1/portal/tokens*`, que sí es una acción del consultorio.
 *  - `/v1/integrations/webhooks/:provider`: lo llama el proveedor externo con firma, no un
 *    usuario con rol.
 *
 * Uso: node tools/check-authz.mjs
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = process.cwd();
const MODULOS_DIR = join(RAIZ, "packages", "modules");

const MODULOS_EXENTOS = new Set(["iam", "platform"]);

/** true si esta ruta de este módulo no necesita `requirePermission`. */
function rutaExenta(modulo, metodo, url) {
  if (modulo === "portal") {
    return !url.startsWith("/v1/portal/tokens");
  }
  if (modulo === "integrations" && metodo === "post" && url.startsWith("/v1/integrations/webhooks/")) {
    return true;
  }
  return false;
}

if (!existsSync(MODULOS_DIR)) {
  console.error("check-authz: no existe packages/modules");
  process.exit(1);
}

// catálogo de permisos conocidos, para detectar un requirePermission("algo.que.no.existe")
const iamDomainPath = join(MODULOS_DIR, "iam", "src", "domain", "iam.ts");
let permisosConocidos = new Set();
if (existsSync(iamDomainPath)) {
  const textoIam = readFileSync(iamDomainPath, "utf8");
  for (const match of textoIam.matchAll(/"([a-z_]+\.[a-z_.]+)":\s*\{/g)) {
    permisosConocidos.add(match[1]);
  }
}

const problemas = [];
let rutasRevisadas = 0;
let rutasConPermiso = 0;

const reApp = /app\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g;
const reRequirePermission = /requirePermission\(\s*["'`]([a-z_]+\.[a-z_.]+)["'`]/;

for (const entry of readdirSync(MODULOS_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory() || MODULOS_EXENTOS.has(entry.name)) continue;
  const rutaArchivo = join(MODULOS_DIR, entry.name, "src", "interface", "routes.ts");
  if (!existsSync(rutaArchivo)) continue;

  const texto = readFileSync(rutaArchivo, "utf8");
  const matches = [...texto.matchAll(reApp)].filter((m) => m[1] !== "get");

  for (let i = 0; i < matches.length; i += 1) {
    const actual = matches[i];
    const metodo = actual[1];
    const url = actual[2];
    const inicio = actual.index + actual[0].length;
    const fin = i + 1 < matches.length ? matches[i + 1].index : texto.length;
    const cuerpo = texto.slice(inicio, fin);

    rutasRevisadas += 1;

    if (rutaExenta(entry.name, metodo, url)) continue;

    const conPermiso = cuerpo.match(reRequirePermission);
    if (!conPermiso) {
      problemas.push(
        `${entry.name}: ${metodo.toUpperCase()} ${url} no declara requirePermission(...)`,
      );
      continue;
    }
    rutasConPermiso += 1;

    const permiso = conPermiso[1];
    if (permisosConocidos.size > 0 && !permisosConocidos.has(permiso)) {
      problemas.push(
        `${entry.name}: ${metodo.toUpperCase()} ${url} usa "${permiso}", que no está en el catálogo de iam`,
      );
    }
  }
}

if (problemas.length > 0) {
  console.error("check-authz: hay endpoints mutantes sin permiso declarado o mal declarado\n");
  for (const problema of problemas) console.error(`  ${problema}`);
  console.error(
    `\n${problemas.length} problema(s). Declará el permiso con requirePermission("módulo.acción")` +
      " antes de dar la ruta por hecha.",
  );
  process.exit(1);
}

console.log(
  `check-authz: ${rutasConPermiso} ruta(s) mutante(s) con permiso declarado, de ${rutasRevisadas} revisadas`,
);
