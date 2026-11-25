/**
 * Instalador local.
 *
 * Deja el sistema funcionando en una máquina limpia: verifica Docker, genera secretos, levanta los
 * servicios, aplica migraciones y muestra la dirección.
 *
 * Uso: node scripts/instalar.mjs
 */
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const VERDE = "\u001b[32m";
const ROJO = "\u001b[31m";
const AMARILLO = "\u001b[33m";
const FIN = "\u001b[0m";

const ok = (texto) => console.log(`${VERDE}ok${FIN}    ${texto}`);
const falla = (texto) => console.error(`${ROJO}falla${FIN} ${texto}`);
const aviso = (texto) => console.log(`${AMARILLO}aviso${FIN} ${texto}`);

function correr(comando, opciones = {}) {
  return execSync(comando, { stdio: opciones.silencio ? "pipe" : "inherit", encoding: "utf8" });
}

function secreto(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

function verificarDocker() {
  try {
    correr("docker compose version", { silencio: true });
    ok("Docker y Compose disponibles");
  } catch {
    falla("Docker no está disponible o no está iniciado");
    console.error("  Instalá Docker Desktop y volvé a ejecutar este script.");
    process.exit(1);
  }
}

function prepararEntorno() {
  const archivo = ".env";
  if (existsSync(archivo)) {
    aviso("ya existe .env: se conserva tal como está");
    return;
  }

  const contenido = [
    "# Generado por scripts/instalar.mjs — no subir al repositorio.",
    "NODE_ENV=development",
    "API_PORT=4000",
    "WEB_PORT=3000",
    "",
    "POSTGRES_HOST=127.0.0.1",
    "POSTGRES_PORT=5432",
    "POSTGRES_DB=aurea",
    "POSTGRES_USER=aurea_migrator",
    `POSTGRES_PASSWORD=${secreto(24)}`,
    "APP_DB_USER=aurea_app",
    `APP_DB_PASSWORD=${secreto(24)}`,
    "RO_DB_USER=aurea_ro",
    `RO_DB_PASSWORD=${secreto(24)}`,
    "PLATFORM_DB_USER=aurea_platform",
    `PLATFORM_DB_PASSWORD=${secreto(24)}`,
    "",
    "S3_ENDPOINT=http://127.0.0.1:9000",
    "S3_BUCKET=aurea-files",
    "S3_ACCESS_KEY=dev_minio",
    `S3_SECRET_KEY=${secreto(24)}`,
    "",
    "SMTP_HOST=127.0.0.1",
    "SMTP_PORT=1025",
    "",
    `SESSION_SECRET=${secreto(32)}`,
    `COOKIE_SECRET=${secreto(32)}`,
    `PLATFORM_DEV_TOKEN=${secreto(24)}`,
    "",
  ].join("\n");

  writeFileSync(archivo, contenido, "utf8");
  ok("entorno generado con secretos aleatorios");
}

function levantarServicios() {
  correr("docker compose --env-file .env -f infra/docker-compose.yml up -d");
  ok("servicios arriba (Postgres, MinIO, Mailpit)");
}

function migrar() {
  correr("node tools/db/migrate.mjs");
  ok("base de datos al día");
}

function main() {
  console.log("\nAUREA — instalación local\n");

  verificarDocker();
  prepararEntorno();
  levantarServicios();

  console.log("\nesperando a que Postgres acepte conexiones…");
  correr(
    "node -e \"const{Client}=require('pg');const c=new Client({host:'127.0.0.1',port:5432,database:'aurea',user:'aurea_migrator',password:require('fs').readFileSync('.env','utf8').match(/POSTGRES_PASSWORD=(.*)/)[1].trim()});(async()=>{for(let i=0;i<30;i++){try{await c.connect();await c.end();process.exit(0)}catch{await new Promise(r=>setTimeout(r,1000))}}process.exit(1)})()\"",
  );

  migrar();

  console.log(`
${VERDE}listo${FIN}

  Interfaz   http://localhost:3000
  API        http://localhost:4000
  Correo     http://localhost:8025  (Mailpit)

  Primer paso: crear el negocio y el administrador con

    pnpm --filter @aurea/api dev
    curl -X POST http://127.0.0.1:4000/v1/iam/users \\
      -H "x-tenant-id: <uuid del negocio>" -H "content-type: application/json" \\
      -d '{"email":"admin@ejemplo.test","fullName":"Admin","password":"<clave larga>"}'

  Después: pnpm --filter @aurea/web dev
`);
}

main();
