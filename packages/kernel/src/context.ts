/**
 * Contexto de solicitud con AsyncLocalStorage.
 *
 * Permite que cualquier capa sepa en qué negocio, sucursal y usuario está trabajando,
 * sin pasarlo de mano en mano por cada función.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { BranchId, TenantId, UserId } from "./ids.ts";
import { DomainError } from "./result.ts";

export interface RequestContext {
  requestId: string;
  tenantId: TenantId;
  userId: UserId;
  /** Sucursal activa; puede no haber ninguna en operaciones de negocio. */
  branchId?: BranchId;
  /** Alcance efectivo: qué puede ver y hacer este usuario. */
  scopes: string[];
  idempotencyKey?: string;
  startedAt: Date;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}

export function requireContext(): RequestContext {
  const context = storage.getStore();
  if (!context) {
    throw new DomainError("PRECONDITION_FAILED", "no hay contexto de solicitud activo");
  }
  return context;
}

/** Campos listos para el registro, sin datos personales. */
export function contextForLog(): Record<string, string | undefined> {
  const context = storage.getStore();
  if (!context) return {};
  return {
    requestId: context.requestId,
    tenantId: context.tenantId,
    userId: context.userId,
    branchId: context.branchId,
  };
}
