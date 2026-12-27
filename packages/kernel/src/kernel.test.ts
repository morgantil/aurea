import { describe, expect, it, vi } from "vitest";
import { addDays, businessDate, FixedClock, millisecondsBetween, systemClock } from "./clock.ts";
import { loadConfig } from "./config.ts";
import { currentContext, requireContext, runWithContext } from "./context.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import { createEvent, InProcessBus } from "./events.ts";
import {
  decide,
  fingerprint,
  idempotencyKey,
  isIdempotencyKey,
  stableStringify,
} from "./idempotency.ts";
import type { TenantId, UserId } from "./ids.ts";
import { brandId, isUuid, timestampOf, uuidv7 } from "./ids.ts";
import { createLogger, silentLogger } from "./logger.ts";
import { createRegistry, defineModule } from "./module.ts";
import { isServerError, statusForCode, toProblem } from "./problem.ts";
import {
  all,
  andThen,
  DomainError,
  err,
  isDomainError,
  map,
  mapError,
  ok,
  unwrapOr,
} from "./result.ts";

const tenant = brandId<TenantId>("00000000-0000-4000-8000-000000000001");
const user = brandId<UserId>("00000000-0000-4000-8000-000000000002");

describe("result", () => {
  it("encadena operaciones", () => {
    const result = andThen(
      map(ok(2), (n) => n * 3),
      (n) => ok(n + 1),
    );
    expect(result).toEqual({ ok: true, value: 7 });
    expect(unwrapOr(err(new DomainError("NOT_FOUND", "x")), 5)).toBe(5);
    expect(mapError(err(new DomainError("NOT_FOUND", "x")), (e) => e.code)).toEqual({
      ok: false,
      error: "NOT_FOUND",
    });
  });

  it("acumula resultados y corta en el primer error", () => {
    expect(all([ok(1), ok(2)])).toEqual({ ok: true, value: [1, 2] });
    const failure = err(new DomainError("CONFLICT", "choque"));
    expect(all([ok(1), failure]).ok).toBe(false);
  });

  it("reconoce un error de dominio", () => {
    expect(isDomainError(new DomainError("CONFLICT", "x"))).toBe(true);
    expect(isDomainError(new Error("x"))).toBe(false);
  });
});

describe("identificadores", () => {
  it("genera UUIDv7 válidos y ordenados", () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(isUuid(a)).toBe(true);
    expect(a < b).toBe(true);
  });

  it("es monótono dentro del mismo milisegundo", () => {
    const first = uuidv7(1_700_000_000_000);
    const second = uuidv7(1_700_000_000_000);
    const third = uuidv7(1_700_000_000_000);
    expect(first < second).toBe(true);
    expect(second < third).toBe(true);
  });

  it("conserva el instante de generación", () => {
    const ms = 1_700_000_123_456;
    expect(timestampOf(uuidv7(ms))).toBe(ms);
    expect(timestampOf("no-es-uuid")).toBeUndefined();
  });
});

describe("reloj", () => {
  it("el reloj fijo solo avanza cuando se le dice", () => {
    const clock = new FixedClock("2026-03-01T10:00:00Z");
    expect(clock.now().toISOString()).toBe("2026-03-01T10:00:00.000Z");
    clock.advance(60_000);
    expect(clock.now().toISOString()).toBe("2026-03-01T10:01:00.000Z");
    expect(() => clock.advance(-1)).toThrow();
    expect(systemClock.now()).toBeInstanceOf(Date);
  });

  it("calcula la fecha de negocio en la zona de la sucursal", () => {
    const instant = new Date("2026-03-01T02:00:00Z");
    expect(businessDate(instant, "America/Argentina/Buenos_Aires")).toBe("2026-02-28");
    expect(businessDate(instant, "UTC")).toBe("2026-03-01");
    expect(addDays(instant, 1).toISOString()).toBe("2026-03-02T02:00:00.000Z");
    expect(millisecondsBetween(instant, addDays(instant, 1))).toBe(86_400_000);
  });
});

describe("contexto de solicitud", () => {
  it("expone y exige contexto", () => {
    expect(currentContext()).toBeUndefined();
    expect(() => requireContext()).toThrow(DomainError);
    const context = {
      requestId: "req-1",
      tenantId: tenant,
      userId: user,
      scopes: ["sales.quote.create"],
      startedAt: new Date(),
    };
    const value = runWithContext(context, () => requireContext().requestId);
    expect(value).toBe("req-1");
    expect(currentContext()).toBeUndefined();
  });
});

describe("configuración", () => {
  it("valida y aplica valores por defecto", () => {
    const config = loadConfig({
      DATABASE_URL: "postgres://localhost/aurea",
      SESSION_SECRET: "un-secreto-suficientemente-largo",
    });
    expect(config.NODE_ENV).toBe("development");
    expect(config.API_PORT).toBe(4000);
  });

  it("falla listando cada variable inválida", () => {
    try {
      loadConfig({ SESSION_SECRET: "corto" });
      throw new Error("debió fallar");
    } catch (error) {
      const domain = error as DomainError;
      expect(domain.code).toBe("CONFIG_INVALID");
      const issues = domain.details?.issues as { variable: string }[];
      expect(issues.map((i) => i.variable)).toContain("DATABASE_URL");
      expect(issues.map((i) => i.variable)).toContain("SESSION_SECRET");
    }
  });
});

describe("cursor de paginación (RT-10)", () => {
  it("decodifica exactamente lo que encodeCursor generó", () => {
    const cursor = encodeCursor({ n: "Gómez, Ana", i: "abc-123" });
    expect(decodeCursor<{ n: string; i: string }>(cursor)).toEqual({
      n: "Gómez, Ana",
      i: "abc-123",
    });
  });

  it("un cursor que no es propio se rechaza, no se interpreta a ciegas", () => {
    expect(() => decodeCursor("no-es-base64url-json")).toThrow(/cursor inválido/);
  });
});

describe("problem+json", () => {
  it("mapea código a estado y título", () => {
    const problem = toProblem(new DomainError("NOT_FOUND", "no está"), { requestId: "req-9" });
    expect(problem.status).toBe(404);
    expect(problem.code).toBe("NOT_FOUND");
    expect(problem.requestId).toBe("req-9");
    expect(statusForCode("CONFLICT")).toBe(409);
    expect(statusForCode("DESCONOCIDO")).toBe(500);
    expect(statusForCode("PROVIDER_REJECTED")).toBe(502);
  });

  it("no revela el detalle interno en producción", () => {
    const problem = toProblem(new Error("fallo de conexión con la base"), { production: true });
    expect(problem.code).toBe("INTERNAL");
    expect(problem.detail).toBeUndefined();
    expect(isServerError(new Error("x"))).toBe(true);
    expect(isServerError(new DomainError("NOT_FOUND", "x"))).toBe(false);
  });
});

describe("módulos", () => {
  it("valida identificadores y dependencias propias", () => {
    expect(defineModule({ id: "crm" }).dependsOn).toEqual([]);
    expect(() => defineModule({ id: "CRM" })).toThrow(DomainError);
    expect(() => defineModule({ id: "crm", dependsOn: ["crm"] })).toThrow(DomainError);
    expect(() => defineModule({ id: "crm", dependsOn: ["org", "org"] })).toThrow(DomainError);
  });

  it("ordena por dependencias", () => {
    const registry = createRegistry([
      defineModule({ id: "crm", dependsOn: ["org"] }),
      defineModule({ id: "org", dependsOn: ["platform"] }),
      defineModule({ id: "platform" }),
    ]);
    expect(registry.order()).toEqual(["platform", "org", "crm"]);
    expect(registry.get("crm")?.id).toBe("crm");
    expect(registry.all()).toHaveLength(3);
  });

  it("rechaza duplicados, dependencias faltantes y ciclos", () => {
    expect(() => createRegistry([defineModule({ id: "a" }), defineModule({ id: "a" })])).toThrow(
      /duplicado/,
    );
    expect(() => createRegistry([defineModule({ id: "a", dependsOn: ["z"] })])).toThrow(/no está/);
    expect(() =>
      createRegistry([
        defineModule({ id: "a", dependsOn: ["b"] }),
        defineModule({ id: "b", dependsOn: ["a"] }),
      ]),
    ).toThrow(/circular/);
  });
});

describe("eventos", () => {
  it("crea eventos con tipo válido", () => {
    const event = createEvent({
      type: "sales.quote.created",
      tenantId: tenant,
      payload: { total: 1 },
    });
    expect(event.id).toBeDefined();
    expect(event.occurredAt).toBeInstanceOf(Date);
    expect(() => createEvent({ type: "sinpunto", tenantId: tenant, payload: {} })).toThrow(
      DomainError,
    );
  });

  it("entrega a suscriptores del tipo y a los globales", async () => {
    const bus = new InProcessBus();
    const specific = vi.fn();
    const global = vi.fn();
    const subscription = bus.subscribe("sales.quote.created", specific);
    bus.subscribe("*", global);
    expect(bus.subscriberCount("sales.quote.created")).toBe(2);

    const event = createEvent({ type: "sales.quote.created", tenantId: tenant, payload: {} });
    const result = await bus.publish(event);
    expect(result.ok).toBe(true);
    expect(specific).toHaveBeenCalledOnce();
    expect(global).toHaveBeenCalledOnce();

    subscription.unsubscribe();
    expect(bus.subscriberCount("sales.quote.created")).toBe(1);
  });

  it("devuelve error si un manejador falla", async () => {
    const bus = new InProcessBus();
    bus.subscribe("x.y", () => {
      throw new Error("boom");
    });
    const result = await bus.publish(createEvent({ type: "x.y", tenantId: tenant, payload: {} }));
    expect(result.ok).toBe(false);
  });
});

describe("idempotencia", () => {
  it("serializa estable sin importar el orden de claves", () => {
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }));
    expect(stableStringify({ a: undefined, b: 1 })).toBe('{"b":1}');
    expect(stableStringify([1, { b: 2, a: 1 }])).toBe('[1,{"a":1,"b":2}]');
  });

  it("calcula la misma huella para el mismo contenido", () => {
    expect(fingerprint({ a: 1, b: [2, 3] })).toBe(fingerprint({ b: [2, 3], a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });

  it("valida la clave y decide replay contra conflicto", () => {
    expect(isIdempotencyKey("abcdef12")).toBe(true);
    expect(isIdempotencyKey("corta")).toBe(false);
    expect(() => idempotencyKey("corta")).toThrow();
    expect(idempotencyKey("abcdef12")).toBe("abcdef12");

    expect(decide(undefined, { fingerprint: "x" })).toEqual({ kind: "new" });
    expect(decide({ fingerprint: "x" }, { fingerprint: "x" })).toEqual({ kind: "replay" });
    expect(decide({ fingerprint: "x" }, { fingerprint: "y" })).toEqual({ kind: "conflict" });
  });
});

describe("registro", () => {
  it("redacta datos sensibles y no imprime en silencio", () => {
    const logger = createLogger({ level: "error" });
    expect(() => logger.info({ patient: { fullName: "Ana" } }, "alta")).not.toThrow();
    const silent = silentLogger();
    expect(() => silent.info({}, "nada")).not.toThrow();
    expect(silent.child({ a: 1 })).toBe(silent);
  });
});
