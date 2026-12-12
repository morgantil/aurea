/**
 * Ejecutor de migraciones.
 *
 * - SQL versionado **por módulo**: `packages/db/migrations` y `packages/modules/<m>/migrations`.
 * - Registro en public.schema_migration con la huella de cada archivo.
 * - `lock_timeout` corto: si otra sesión bloquea la tabla, falla rápido en lugar de colgarse.
 * - Una migración ya aplicada no se puede editar: si cambia la huella, se detiene.
 *
 * Uso: node tools/db/migrate.mjs
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const ROOT = process.cwd();

/**
 * Recolecta el SQL de todas las fuentes. La clave es `<origen>/<archivo>` para que dos módulos
 * puedan numerar desde 0001 sin chocar, y el orden lo fija el prefijo numérico del archivo.
 */
function collectMigrations() {
  const sources = [{ origin: "db", dir: join(ROOT, "packages", "db", "migrations") }];

  const modulesDir = join(ROOT, "packages", "modules");
  if (existsSync(modulesDir)) {
    for (const entry of readdirSync(modulesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = join(modulesDir, entry.name, "migrations");
      if (existsSync(dir)) sources.push({ origin: entry.name, dir });
    }
  }

  const migrations = [];
  for (const source of sources) {
    for (const file of readdirSync(source.dir).filter((name) => name.endsWith(".sql"))) {
      migrations.push({
        name: `${source.origin}/${file}`,
        order: file.slice(0, 4),
        path: join(source.dir, file),
      });
    }
  }

  return migrations.sort((a, b) => a.order.localeCompare(b.order) || a.name.localeCompare(b.name));
}

const config = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
  // una base administrada (Neon, RDS) exige TLS; el Postgres de desarrollo local no lo pide.
  ...(process.env.POSTGRES_SSL === "require" ? { ssl: { rejectUnauthorized: false } } : {}),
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

  // Compatibilidad: los registros anteriores no llevaban el origen en el nombre.
  await client.query(
    "UPDATE public.schema_migration SET name = 'db/' || name WHERE position('/' in name) = 0",
  );

  const applied = new Map(
    (await client.query("SELECT name, checksum FROM public.schema_migration")).rows.map((row) => [
      row.name,
      row.checksum,
    ]),
  );

  const files = collectMigrations();

  if (files.length === 0) {
    console.log("no hay migraciones");
    await client.end();
    return;
  }

  let pending = 0;

  for (const file of files) {
    const sql = readFileSync(file.path, "utf8");
    const hash = checksum(sql);
    const previous = applied.get(file.name);

    if (previous !== undefined) {
      if (previous !== hash) {
        throw new Error(
          `${file.name} ya fue aplicada y su contenido cambió. Las migraciones aplicadas no se editan: creá una nueva.`,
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
        [file.name, hash, Date.now() - started],
      );
      await client.query("COMMIT");
      pending += 1;
      console.log(`aplicada ${file.name} en ${Date.now() - started} ms`);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw new Error(`falló ${file.name}: ${error.message}`);
    }
  }

  console.log(pending === 0 ? "base al día" : `${pending} migración(es) aplicada(s)`);
  await client.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
