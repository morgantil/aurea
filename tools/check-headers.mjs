#!/usr/bin/env node
/**
 * Verifica que la API mande las cabeceras de seguridad mínimas en toda respuesta (HU-152,
 * `docs/seguridad.md` §2.1/§3 — fila `check-headers`).
 *
 * Levanta el servidor real con `buildServer()` (el mismo que usan las pruebas de la API, ver
 * `apps/api/src/observability.test.ts`) y hace una petición de muestra, sin levantar un puerto
 * de red (usa `app.inject`).
 *
 * Uso: node tools/check-headers.mjs
 */
process.env.NODE_ENV = "test";

const REQUERIDAS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'",
};

async function main() {
  const { buildServer } = await import("../apps/api/src/server.ts");
  const app = buildServer();
  await app.ready();

  try {
    const respuesta = await app.inject({ method: "GET", url: "/health" });
    const problemas = [];

    for (const [cabecera, valorEsperado] of Object.entries(REQUERIDAS)) {
      const valor = respuesta.headers[cabecera];
      if (!valor) {
        problemas.push(`falta la cabecera ${cabecera}`);
      } else if (!String(valor).includes(valorEsperado)) {
        problemas.push(`${cabecera} = "${valor}" (se esperaba que incluyera "${valorEsperado}")`);
      }
    }

    if (!respuesta.headers["strict-transport-security"]) {
      problemas.push("falta la cabecera strict-transport-security (HSTS)");
    }

    if (problemas.length > 0) {
      console.error("check-headers: faltan cabeceras de seguridad");
      for (const problema of problemas) console.error(`  - ${problema}`);
      process.exitCode = 1;
      return;
    }

    console.log("check-headers: todas las cabeceras requeridas están presentes");
  } finally {
    await app.close();
    // ruta relativa, no `@aurea/db`: `tools/` no declara esa dependencia de workspace (no la
    // necesita para nada más), así que el alias del paquete no resuelve desde acá.
    const { closePools } = await import("../packages/db/src/index.ts");
    await closePools();
  }
}

main().catch((error) => {
  console.error("check-headers: error al verificar", error);
  process.exitCode = 1;
});
