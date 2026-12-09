import { randomUUID } from "node:crypto";
import type { TenantId } from "@aurea/kernel";
import { recordError } from "@aurea/module-platform";
import type { FastifyInstance } from "fastify";

/**
 * Observabilidad mínima: identificador de solicitud, registro con contexto y métricas.
 *
 * Sin esto, cuando algo falla en producción solo queda "no anda". Con esto queda una línea por
 * solicitud con la ruta, el estado y la duración, y contadores para ver tendencia.
 */

interface Metricas {
  solicitudes: number;
  errores: number;
  duracionTotalMs: number;
  porRuta: Map<string, { n: number; errores: number; ms: number }>;
}

const metricas: Metricas = {
  solicitudes: 0,
  errores: 0,
  duracionTotalMs: 0,
  porRuta: new Map(),
};

const SENSIBLES = new Set(["authorization", "cookie", "x-api-key", "password", "token"]);

export function registrarObservabilidad(app: FastifyInstance): void {
  // identificador por solicitud, disponible en cualquier capa
  app.addHook("onRequest", async (request, reply) => {
    const entrante = request.headers["x-request-id"];
    const id = typeof entrante === "string" && entrante ? entrante : randomUUID();
    (request as { requestId?: string }).requestId = id;
    reply.header("x-request-id", id);
  });

  app.addHook("onResponse", async (request, reply) => {
    const duracion = reply.elapsedTime;
    const ruta = request.routeOptions?.url ?? request.url;
    const estado = reply.statusCode;

    metricas.solicitudes += 1;
    metricas.duracionTotalMs += duracion;
    if (estado >= 500) metricas.errores += 1;

    const acumulado = metricas.porRuta.get(ruta) ?? { n: 0, errores: 0, ms: 0 };
    acumulado.n += 1;
    acumulado.ms += duracion;
    if (estado >= 500) acumulado.errores += 1;
    metricas.porRuta.set(ruta, acumulado);

    if (process.env.LOG_REQUESTS !== "0") {
      // Un 500 sin causa obliga a adivinar: se registra el mensaje y la traza, nunca el cuerpo.
      const fallo = (reply as { error?: Error }).error;
      console.log(
        JSON.stringify({
          nivel: estado >= 500 ? "error" : "info",
          requestId: (request as { requestId?: string }).requestId,
          metodo: request.method,
          ruta,
          estado,
          ms: Math.round(duracion),
          ...(estado >= 500 && fallo
            ? {
                causa: fallo.message,
                traza: (fallo.stack ?? "").split("\n").slice(0, 6).join(" | "),
              }
            : {}),
        }),
      );
    }

    // Registro de errores por negocio (PLT-09, ADR-020, HU-116): solo 5xx/excepciones no
    // capturadas, nunca un rechazo de negocio esperable (eso ya no llega como `estado >= 500`).
    // Sin `x-tenant-id` no hay a quién atribuirlo, así que no se registra.
    if (estado >= 500) {
      const tenantId = request.headers["x-tenant-id"];
      if (typeof tenantId === "string" && tenantId) {
        const fallo = (reply as { error?: { code?: string; message?: string } }).error;
        try {
          await recordError(tenantId as TenantId, {
            method: request.method,
            route: ruta,
            status: estado,
            code: fallo?.code ?? "INTERNAL",
            ...(fallo?.message ? { message: fallo.message } : {}),
            ...(typeof (request as { requestId?: string }).requestId === "string"
              ? { requestId: (request as { requestId?: string }).requestId as string }
              : {}),
          });
        } catch (error) {
          // un fallo al registrar el error nunca debe impedir que la respuesta ya mandada siga
          // su curso: esto corre después de enviarla.
          console.error(
            JSON.stringify({
              nivel: "error",
              mensaje: "no se pudo registrar el error en platform.error_log (PLT-09)",
              causa: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      }
    }
  });

  /** Métricas en texto plano, formato Prometheus. */
  app.get("/metrics", async (_request, reply) => {
    const lineas: string[] = [
      "# HELP aurea_solicitudes_total Solicitudes atendidas",
      "# TYPE aurea_solicitudes_total counter",
      `aurea_solicitudes_total ${metricas.solicitudes}`,
      "# HELP aurea_errores_total Respuestas con estado 5xx",
      "# TYPE aurea_errores_total counter",
      `aurea_errores_total ${metricas.errores}`,
      "# HELP aurea_duracion_promedio_ms Duración promedio por solicitud",
      "# TYPE aurea_duracion_promedio_ms gauge",
      `aurea_duracion_promedio_ms ${metricas.solicitudes === 0 ? 0 : (metricas.duracionTotalMs / metricas.solicitudes).toFixed(2)}`,
    ];

    for (const [ruta, datos] of metricas.porRuta) {
      const etiqueta = ruta.replace(/[^a-zA-Z0-9/_:.-]/g, "");
      lineas.push(`aurea_ruta_solicitudes{ruta="${etiqueta}"} ${datos.n}`);
      lineas.push(`aurea_ruta_errores{ruta="${etiqueta}"} ${datos.errores}`);
    }

    reply.type("text/plain; version=0.0.4").send(`${lineas.join("\n")}\n`);
  });

  /** Estado de salud con dependencias. */
  app.get("/health/deps", async (_request, reply) => {
    const dependencias: Record<string, string> = {};

    dependencias.api = "ok";

    try {
      const { withPlatformTx } = await import("@aurea/db");
      await withPlatformTx(async (tx) => {
        await tx.query("SELECT 1");
      });
      dependencias.base = "ok";
    } catch {
      dependencias.base = "falla";
    }

    const sano = Object.values(dependencias).every((estado) => estado === "ok");
    reply.code(sano ? 200 : 503).send({ sano, dependencias });
  });
}

/** Expone si una cabecera es sensible. Se usa en pruebas de filtración. */
export function esCabeceraSensible(nombre: string): boolean {
  return SENSIBLES.has(nombre.toLowerCase());
}
