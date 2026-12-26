#!/usr/bin/env node
/**
 * verify-integrity — AUD-06: ¿la bitácora de auditoría tiene filas alteradas o faltantes?
 *
 * Recorre cada negocio por separado (la cadena de huellas es por negocio, no global) y reporta
 * cualquier ruptura. Sale con código 1 si encuentra al menos una — pensado para correr
 * periódicamente (cron) y para disparar una alerta si falla.
 *
 * Los scripts de `tools/` no son un módulo con acceso a `@aurea/kernel` ni `@aurea/module-audit`
 * (pnpm no resuelve paquetes del workspace fuera de los paquetes que los declaran como
 * dependencia — mismo motivo que `tools/db/cifrar-fichas-clinicas.mjs`). Por eso la huella y la
 * verificación de la cadena se repiten acá: mismo algoritmo que
 * `packages/kernel/src/idempotency.ts` (`stableStringify`/`fingerprint`) y
 * `packages/modules/audit/src/domain/integrity.ts` (`computeLogHash`/`verifyChain`) — si uno
 * cambia, el otro tiene que cambiar igual.
 *
 * Uso: node tools/audit/verify-integrity.mjs
 */
import { createHash } from "node:crypto";
import pg from "pg";

function stableStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${entries.join(",")}}`;
}

function fingerprint(payload) {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

function computeLogHash(prevHash, entry) {
  return fingerprint({
    prevHash,
    tenantId: entry.tenantId,
    id: entry.id,
    actorUserId: entry.actorUserId,
    impersonatedBy: entry.impersonatedBy,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    outcome: entry.outcome,
    detail: entry.detail,
    createdAt: entry.createdAt,
  });
}

function verifyChain(rows) {
  const breaks = [];
  let expectedPrevHash = null;
  let cadenaIniciada = false;

  for (const row of rows) {
    if (row.hash === null) {
      cadenaIniciada = false;
      continue;
    }
    if (cadenaIniciada && row.prevHash !== expectedPrevHash) {
      breaks.push({ id: row.id, createdAt: row.createdAt, kind: "gap" });
    }
    if (computeLogHash(row.prevHash, row) !== row.hash) {
      breaks.push({ id: row.id, createdAt: row.createdAt, kind: "altered" });
    }
    expectedPrevHash = row.hash;
    cadenaIniciada = true;
  }

  return breaks;
}

const config = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

async function main() {
  const client = new pg.Client(config);
  await client.connect();
  try {
    const { rows } = await client.query(`
      SELECT tenant_id, id, actor_user_id, impersonated_by, action, entity_type, entity_id,
             outcome, detail, created_at, prev_hash, hash
        FROM audit.log
       ORDER BY tenant_id, id ASC
    `);

    const porNegocio = new Map();
    for (const row of rows) {
      const lista = porNegocio.get(row.tenant_id) ?? [];
      lista.push({
        tenantId: row.tenant_id,
        id: row.id,
        actorUserId: row.actor_user_id,
        impersonatedBy: row.impersonated_by,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        outcome: row.outcome,
        detail: row.detail,
        createdAt: new Date(row.created_at).toISOString(),
        prevHash: row.prev_hash,
        hash: row.hash,
      });
      porNegocio.set(row.tenant_id, lista);
    }

    let totalRupturas = 0;
    for (const [tenantId, filas] of porNegocio) {
      const rupturas = verifyChain(filas);
      totalRupturas += rupturas.length;
      if (rupturas.length > 0) {
        console.error(`verify-integrity: negocio ${tenantId} — ${rupturas.length} ruptura(s):`);
        for (const rotura of rupturas) {
          console.error(`  - ${rotura.kind} en fila ${rotura.id} (${rotura.createdAt})`);
        }
      }
    }

    if (totalRupturas > 0) {
      console.error(
        `verify-integrity: ${totalRupturas} ruptura(s) en ${porNegocio.size} negocio(s), ${rows.length} fila(s) revisadas`,
      );
      process.exitCode = 1;
    } else {
      console.log(
        `verify-integrity: sin rupturas en ${porNegocio.size} negocio(s), ${rows.length} fila(s) revisadas`,
      );
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("verify-integrity: error inesperado", error);
  process.exitCode = 1;
});
