/**
 * API de AUREA.
 *
 * En este paso solo registra las rutas de plataforma y un endpoint de salud. La autenticación
 * real de usuarios llega en el paso 0.7; hoy opera un token de desarrollo para el personal.
 */

import { auditRoutes } from "@aurea/module-audit";
import { iamRoutes } from "@aurea/module-iam";
import { orgRoutes } from "@aurea/module-org";
import { platformRoutes } from "@aurea/module-platform";
import Fastify from "fastify";

export function buildServer() {
  const app = Fastify({ logger: false, disableRequestLogging: true });

  app.get("/health", async () => ({ ok: true, service: "api" }));

  app.get("/health/ready", async (_request, reply) => {
    try {
      const { resolveTenantByHost: _probe } = await import("@aurea/module-platform");
      reply.send({ ready: true });
    } catch {
      reply.code(503).send({ ready: false });
    }
  });

  app.register(platformRoutes);
  app.register(orgRoutes);
  app.register(iamRoutes);
  app.register(auditRoutes);

  return app;
}

if (process.env.NODE_ENV !== "test") {
  const port = Number(process.env.API_PORT ?? 4000);
  const app = buildServer();
  app
    .listen({ port, host: "127.0.0.1" })
    .then(() => console.log(`api escuchando en http://127.0.0.1:${port}`))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
