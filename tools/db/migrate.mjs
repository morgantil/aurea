/**
 * Ejecutor de migraciones.
 *
 * - SQL versionado en packages/db/migrations, aplicado en orden.
 * - Registro en public.schema_migration con la huella de cada archivo.
 * - `lock_timeout` corto: si otra sesión bloquea la tabla, falla rápido en lugar de colgarse.
 * - Una migración ya aplicada no se puede editar: si cambia la huella, se detiene.
 *
 * Uso: node tools/db/migrate.mjs [--rollback-last]
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const MIGRATIONS_DIR = join(process.cwd(), "packages", "db", "migrations");

const config = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

const checksum = (text) => createHash("sha256").update(text).digest("hex");

async function main() {
  const client = new pg.Client(config);
  await client.connect();

  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migration (
      name        text PRIMARY KEY,
      checksum    text NOT NULL,
      applied_at  timestamptz NOT NULL DEFAULT now(),
      duration_ms integer NOT NULL
    )
  `);

  const applied = new Map(
    (await client.query("SELECT name, checksum FROM public.schema_migration")).rows.map((row) => [
      row.name,
      row.checksum,
    ]),
  );

  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.log("no hay migraciones");
    await client.end();
    return;
  }

  let pending = 0;

  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    const hash = checksum(sql);
    const previous = applied.get(file);

    if (previous !== undefined) {
      if (previous !== hash) {
        throw new Error(
          `${file} ya fue aplicada y su contenido cambió. Las migraciones aplicadas no se editan: creá una nueva.`,
        );
      }
      continue;
    }

    const started = Date.now();
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL lock_timeout = '5s'");
      await client.query("SET LOCAL statement_timeout = '120s'");
      await client.query(sql);
      await client.query(
        "INSERT INTO public.schema_migration (name, checksum, duration_ms) VALUES ($1, $2, $3)",
        [file, hash, Date.now() - started],
      );
      await client.query("COMMIT");
      pending += 1;
      console.log(`aplicada ${file} en ${Date.now() - started} ms`);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw new Error(`falló ${file}: ${error.message}`);
    }
  }

  console.log(pending === 0 ? "base al día" : `${pending} migración(es) aplicada(s)`);
  await client.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
