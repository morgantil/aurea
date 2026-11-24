/**
 * Conexión y transacciones con contexto de negocio.
 *
 * Este archivo **no exporta los pools**: la única forma de tocar datos es `withTenantTx` o
 * `withPlatformTx`. Sin transacción no hay contexto, y sin contexto RLS no devuelve filas.
 */

import type { BranchId, TenantId, UserId } from "@aurea/kernel";
import pg from "pg";

export interface PoolConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  max?: number;
}

export interface TenantContext {
  tenantId: TenantId;
  /** Puede no haber usuario: tareas del sistema y arranque inicial. */
  userId?: UserId | undefined;
  branchIds?: BranchId[];
}

/** Cliente de una transacción en curso. Solo existe dentro del callback. */
export type Tx = pg.PoolClient;

const pools = new Map<string, pg.Pool>();

function poolFor(config: PoolConfig): pg.Pool {
  const key = `${config.user}@${config.host}:${config.port}/${config.database}`;
  const existing = pools.get(key);
  if (existing) return existing;
  const pool = new pg.Pool({ ...config, max: config.max ?? 10 });
  pools.set(key, pool);
  return pool;
}

const ROLE_DEFAULTS = {
  rw: { prefix: "APP_DB", user: "aurea_app", password: "dev_app_cambiar" },
  ro: { prefix: "RO_DB", user: "aurea_ro", password: "dev_ro_cambiar" },
  platform: { prefix: "PLATFORM_DB", user: "aurea_platform", password: "dev_platform_cambiar" },
} as const;

export function poolConfigFromEnv(role: "rw" | "ro" | "platform" = "rw"): PoolConfig {
  const defaults = ROLE_DEFAULTS[role];
  const usePooler = process.env.USE_PGBOUNCER === "1";
  return {
    host: process.env.POSTGRES_HOST ?? "127.0.0.1",
    port: Number(
      usePooler ? (process.env.PGBOUNCER_PORT ?? 6432) : (process.env.POSTGRES_PORT ?? 5432),
    ),
    database: process.env.POSTGRES_DB ?? "aurea",
    user: process.env[`${defaults.prefix}_USER`] ?? defaults.user,
    password: process.env[`${defaults.prefix}_PASSWORD`] ?? defaults.password,
  };
}

/**
 * Abre una transacción con el contexto del negocio.
 *
 * `set_config(..., true)` es local a la transacción: al terminar, la conexión vuelve al pool
 * sin contexto. Es lo que impide que un cliente vea los datos del anterior (ADR-006).
 */
export async function withTenantTx<T>(
  context: TenantContext,
  fn: (tx: Tx) => Promise<T>,
  config: PoolConfig = poolConfigFromEnv("rw"),
): Promise<T> {
  const client = await poolFor(config).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [context.tenantId]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [context.userId ?? ""]);
    await client.query("SELECT set_config('app.branch_ids', $1, true)", [
      (context.branchIds ?? []).join(","),
    ]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Transacción de plataforma: sin negocio, con la marca que habilita las políticas.
 * Solo para operaciones de operación: despachar eventos, tareas de mantenimiento.
 */
export async function withPlatformTx<T>(
  fn: (tx: Tx) => Promise<T>,
  config: PoolConfig = poolConfigFromEnv("platform"),
): Promise<T> {
  const client = await poolFor(config).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.platform', 'on', true)");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Cierra todos los pools. Solo para pruebas y apagado ordenado. */
export async function closePools(): Promise<void> {
  const all = [...pools.values()];
  pools.clear();
  await Promise.all(all.map((pool) => pool.end().catch(() => undefined)));
}
