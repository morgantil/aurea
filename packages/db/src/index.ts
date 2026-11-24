/**
 * @aurea/db — capa de datos con multi-tenencia.
 *
 * No exporta pools: toda lectura y escritura pasa por `withTenantTx` o `withPlatformTx`,
 * que son las que fijan el contexto que RLS necesita.
 */

export {
  type IdempotencyLookup,
  lookupIdempotency,
  type StoredResponse,
  saveIdempotency,
  withIdempotency,
} from "./idempotency.ts";
export {
  claimBatch,
  claimInbox,
  markFailed,
  markProcessed,
  type OutboxRow,
  publishEvent,
} from "./outbox.ts";
export {
  closePools,
  type PoolConfig,
  poolConfigFromEnv,
  type TenantContext,
  type Tx,
  withPlatformTx,
  withTenantTx,
} from "./pool.ts";
export {
  buildScopedSelect,
  quoteIdent,
  type Scope,
  type ScopedQueryOptions,
  type ScopeFilter,
  scopedSelect,
  scopeFilter,
} from "./scoped-repository.ts";
export {
  CONTEXT_FUNCTIONS_SQL,
  defineTenantTable,
  type TenantTableOptions,
  tenantPolicySql,
} from "./tenant-table.ts";
