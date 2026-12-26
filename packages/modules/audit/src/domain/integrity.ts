/**
 * Integridad encadenada de la bitácora (AUD-06).
 *
 * Cada fila lleva la huella de su propio contenido y de la huella de la fila anterior del mismo
 * negocio. Alterar el contenido de una fila, o borrarla, rompe la huella de la siguiente — por
 * eso alcanza con recorrer la cadena y comparar, sin ningún campo extra de "no tocar esto".
 */
import { fingerprint } from "@aurea/kernel";

export interface ChainableEntry {
  tenantId: string;
  id: string;
  actorUserId: string | null;
  impersonatedBy: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  outcome: string;
  detail: unknown;
  createdAt: string;
}

/**
 * Huella de una fila, encadenada con la huella de la anterior (o `null` si es la primera).
 *
 * Arma el payload a mano, campo por campo, en vez de un spread de `entry`: si `entry` llegara a
 * traer sus propios `hash`/`prevHash` (como pasa con `ChainedRow`, que extiende esta interfaz),
 * un spread puesto después del parámetro `prevHash` lo pisaría en silencio y la huella dejaría de
 * depender de la huella anterior real.
 */
export function computeLogHash(prevHash: string | null, entry: ChainableEntry): string {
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

export interface ChainedRow extends ChainableEntry {
  hash: string | null;
  prevHash: string | null;
}

export interface IntegrityBreak {
  id: string;
  createdAt: string;
  kind: "altered" | "gap";
}

/**
 * Recorre la cadena en orden y reporta cada ruptura.
 *
 * `kind: "gap"`: la huella anterior que guarda esta fila no coincide con la huella de la fila
 * previa real — falta una fila en el medio, o el orden cambió. `kind: "altered"`: el contenido de
 * la fila no coincide con su propia huella guardada — se editó después de escribirse.
 *
 * Una fila sin `hash` (anterior a que existiera este mecanismo) no se evalúa: cierra la cadena
 * vieja y la que sigue arranca una cadena nueva, sin huella previa que exigirle.
 */
export function verifyChain(rows: ChainedRow[]): IntegrityBreak[] {
  const breaks: IntegrityBreak[] = [];
  let expectedPrevHash: string | null = null;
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
