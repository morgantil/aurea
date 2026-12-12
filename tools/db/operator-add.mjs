/**
 * Da de alta un superadmin y muestra su contraseña una sola vez.
 *
 * Uso: node tools/db/operator-add.mjs "Nombre" correo@dominio.com
 *
 * La contraseña no se puede recuperar después: solo queda su hash. Si se pierde, correr de
 * nuevo (mismo correo) genera y guarda una contraseña nueva.
 *
 * Desde HU-117 (ADR-014) el ingreso a la consola de superadmin es por contraseña
 * (`POST /v1/platform/auth/login`), no por el viejo token estático — este script antes
 * generaba ese token y quedó roto en silencio cuando esa historia cambió el backend sin tocarlo
 * (HU-123 lo corrige).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { hash as argonHash } from "@node-rs/argon2";
import pg from "pg";

const conexion = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
  ...(process.env.POSTGRES_SSL === "require" ? { ssl: { rejectUnauthorized: false } } : {}),
};
const [nombre, email] = process.argv.slice(2);

if (!nombre || !email) {
  console.error('uso: node tools/db/operator-add.mjs "Nombre" correo@dominio.com');
  process.exit(1);
}

// mismos parámetros que hashPassword de @aurea/module-iam: no se reinventa el algoritmo, se
// replica porque este script corre con `node` plano, sin paso de compilación, y no puede
// importar un módulo TypeScript de otro paquete del workspace.
const clave = randomBytes(18).toString("base64url");
const hash = await argonHash(clave, {
  algorithm: 2, // argon2id
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
});
const cliente = new pg.Client(conexion);

await cliente.connect();
try {
  const { rows } = await cliente.query(
    `INSERT INTO platform.operator (id, email, name, password_hash, active)
     VALUES ($1, $2, $3, $4, true)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, active = true
     RETURNING id, email`,
    [randomUUID(), email, nombre, hash],
  );
  console.log(`superadmin: ${rows[0].email} (${rows[0].id})`);
  console.log(`contraseña (se muestra una sola vez): ${clave}`);
} finally {
  await cliente.end();
}
