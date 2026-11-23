/**
 * Eventos de dominio y bus en proceso.
 *
 * La persistencia en outbox llega en el paso 0.4; esto es solo el contrato y el reparto
 * dentro del proceso. Los eventos son inmutables y llevan siempre el negocio.
 */
import type { EventId, TenantId } from "./ids.ts";
import { uuidv7 } from "./ids.ts";
import { DomainError, err, ok, type Result } from "./result.ts";

export interface DomainEvent<T = unknown> {
  readonly id: EventId;
  readonly type: string;
  readonly occurredAt: Date;
  readonly tenantId: TenantId;
  readonly payload: T;
  /** Clave de idempotencia del hecho que lo originó, si la hay. */
  readonly idempotencyKey?: string;
}

export function createEvent<T>(input: {
  type: string;
  tenantId: TenantId;
  payload: T;
  occurredAt?: Date;
  idempotencyKey?: string;
}): DomainEvent<T> {
  if (!input.type.includes(".")) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "el tipo de evento debe tener la forma modulo.hecho",
      {
        type: input.type,
      },
    );
  }
  return {
    id: uuidv7() as EventId,
    type: input.type,
    occurredAt: input.occurredAt ?? new Date(),
    tenantId: input.tenantId,
    payload: input.payload,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  };
}

export type EventHandler<T = unknown> = (event: DomainEvent<T>) => void | Promise<void>;

export interface Subscription {
  unsubscribe(): void;
}

/**
 * Bus en proceso: entrega a los suscriptores del tipo exacto y de `*`.
 *
 * Si un manejador falla, se devuelve el error con el detalle y se detiene la entrega:
 * un evento a medio procesar es peor que un evento no procesado.
 */
export class InProcessBus {
  private readonly handlers = new Map<string, Set<EventHandler>>();

  subscribe<T>(type: string, handler: EventHandler<T>): Subscription {
    const set = this.handlers.get(type) ?? new Set<EventHandler>();
    set.add(handler as EventHandler);
    this.handlers.set(type, set);
    return {
      unsubscribe: () => {
        set.delete(handler as EventHandler);
        if (set.size === 0) this.handlers.delete(type);
      },
    };
  }

  subscriberCount(type: string): number {
    return (this.handlers.get(type)?.size ?? 0) + (this.handlers.get("*")?.size ?? 0);
  }

  async publish(event: DomainEvent): Promise<Result<number>> {
    const targets = [...(this.handlers.get(event.type) ?? []), ...(this.handlers.get("*") ?? [])];
    let delivered = 0;
    for (const handler of targets) {
      try {
        await handler(event);
        delivered += 1;
      } catch (cause) {
        return err(
          new DomainError("INTERNAL", `falló un manejador de ${event.type}`, {
            eventId: event.id,
            cause: String(cause),
          }),
        );
      }
    }
    return ok(delivered);
  }
}
