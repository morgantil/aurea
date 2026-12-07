/**
 * Backfill: cifra el contenido clínico existente (RT-14, HU-096).
 *
 * Paso intermedio entre las migraciones `0064` (agrega `content_cifrado`, nullable) y `0065`
 * (verifica que no quede ningún `NULL`, borra la columna vieja y renombra). Idempotente: solo
 * toca filas con `content_cifrado IS NULL`, así que correrlo de nuevo no cambia nada.
 *
 * Los scripts de `tools/db` no son un módulo con acceso a `@aurea/kernel` (pnpm no resuelve
 * paquetes del workspace fuera de los paquetes que los declaran como dependencia) — por eso el
 * cifrado se repite acá en vez de importarse. Mismo algoritmo y mismo formato que
 * `packages/kernel/src/field-encryption.ts`: si uno cambia, el otro tiene que cambiar igual.
 *
 * Uso: RECORDS_ENCRYPTION_KEY=... node tools/db/cifrar-fichas-clinicas.mjs
 */
import { createCipheriv, randomBytes } from "node:crypto";
import pg from "pg";

const IV_LENGTH = 12;

const config = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

function claveDeCifrado() {
  const cruda = process.env.RECORDS_ENCRYPTION_KEY;
  if (!cruda) throw new Error("falta RECORDS_ENCRYPTION_KEY");
  const buffer = Buffer.from(cruda, "base64");
  if (buffer.length !== 32)
    throw new Error("RECORDS_ENCRYPTION_KEY debe ser de 32 bytes en base64");
  return buffer;
}

function encryptField(texto, clave) {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", clave, iv);
  const cifrado = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, cifrado]).toString("base64");
}

async function backfillTabla(client, clave, tabla) {
  const { rows } = await client.query(
    `SELECT tenant_id, id, content FROM records.${tabla} WHERE content_cifrado IS NULL FOR UPDATE SKIP LOCKED`,
  );
  let migradas = 0;
  for (const fila of rows) {
    const cifrado = encryptField(JSON.stringify(fila.content), clave);
    await client.query(
      `UPDATE records.${tabla} SET content_cifrado = $1 WHERE tenant_id = $2 AND id = $3`,
      [cifrado, fila.tenant_id, fila.id],
    );
    migradas += 1;
  }
  return migradas;
}

async function main() {
  const clave = claveDeCifrado();
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query("BEGIN");
    const record = await backfillTabla(client, clave, "record");

    // `record_version` es de solo inserción (`record_version_immutable`, ver 0013-records.sql):
    // agregar el cifrado a filas que ya existen necesita un UPDATE, así que el disparador se
    // desactiva solo para esta transacción de backfill y se reactiva antes de cerrarla. Es DDL,
    // así que un ROLLBACK lo deshace igual que el resto si algo falla.
    await client.query(
      "ALTER TABLE records.record_version DISABLE TRIGGER record_version_immutable",
    );
    const version = await backfillTabla(client, clave, "record_version");
    await client.query(
      "ALTER TABLE records.record_version ENABLE TRIGGER record_version_immutable",
    );

    await client.query("COMMIT");
    console.log(`cifradas ${record} fila(s) de records.record`);
    console.log(`cifradas ${version} fila(s) de records.record_version`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
