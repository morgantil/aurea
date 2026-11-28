/**
 * Da de alta un superadmin y muestra su token una sola vez.
 *
 * Uso: node tools/db/operator-add.mjs "Nombre" correo@dominio.com
 *
 * El token no se puede recuperar después: solo queda su hash. Si se pierde, se genera otro.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

const conexion = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};
const [nombre, email] = process.argv.slice(2);

if (!nombre || !email) {
  console.error('uso: node tools/db/operator-add.mjs "Nombre" correo@dominio.com');
  process.exit(1);
}

const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const cliente = new pg.Client(conexion);

await cliente.connect();
try {
  const { rows } = await cliente.query(
    `INSERT INTO platform.operator (id, email, name, token_hash, active)
     VALUES ($1, $2, $3, $4, true)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, token_hash = EXCLUDED.token_hash, active = true
     RETURNING id, email`,
    [randomUUID(), email, nombre, hash],
  );
  console.log(`superadmin: ${rows[0].email} (${rows[0].id})`);
  console.log(`token (se muestra una sola vez): ${token}`);
} finally {
  await cliente.end();
}
