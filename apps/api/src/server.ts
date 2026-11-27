/**
 * API de AUREA.
 *
 * Registra observabilidad, salud y las rutas de cada módulo. La autenticación de operador y de
 * usuario ya conviven: el token de desarrollo quedó solo para el personal de plataforma.
 */

import { auditRoutes } from "@aurea/module-audit";
import { billingRoutes } from "@aurea/module-billing";
import { catalogRoutes } from "@aurea/module-catalog";
import { commsRoutes } from "@aurea/module-comms";
import { copilotRoutes } from "@aurea/module-copilot";
import { crmRoutes } from "@aurea/module-crm";
import { documentsRoutes } from "@aurea/module-documents";
import { collectionsRoutes, financeRoutes } from "@aurea/module-finance";
import { iamRoutes } from "@aurea/module-iam";
import { integrationsRoutes } from "@aurea/module-integrations";
import { inventoryRoutes } from "@aurea/module-inventory";
import { orgRoutes } from "@aurea/module-org";
import { platformRoutes } from "@aurea/module-platform";
import { portalRoutes } from "@aurea/module-portal";
import { recordsRoutes } from "@aurea/module-records";
import { reportsRoutes } from "@aurea/module-reports";
import { retentionRoutes } from "@aurea/module-retention";
import { salesRoutes } from "@aurea/module-sales";
import { schedulingRoutes } from "@aurea/module-scheduling";
import { staffRoutes } from "@aurea/module-staff";
import Fastify from "fastify";
import { registrarObservabilidad } from "./observability.ts";

export function buildServer() {
  const app = Fastify({ logger: false, disableRequestLogging: true });

  registrarObservabilidad(app);

  // un POST sin cuerpo es válido (por ejemplo, convertir un presupuesto). Fastify lo rechaza por
  // defecto si el cliente declara `content-type: application/json`, así que se acepta como vacío.
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, cuerpo, done) => {
    const texto = (cuerpo as string).trim();
    if (texto === "") {
      done(null, undefined);
      return;
    }
    try {
      done(null, JSON.parse(texto));
    } catch {
      const error = new Error("EMPTY_BODY: JSON inválido") as Error & { statusCode?: number };
      error.statusCode = 400;
      done(error, undefined);
    }
  });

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
  app.register(crmRoutes);
  app.register(catalogRoutes);
  app.register(schedulingRoutes);
  app.register(salesRoutes);
  app.register(financeRoutes);
  app.register(collectionsRoutes);
  app.register(recordsRoutes);
  app.register(documentsRoutes);
  app.register(commsRoutes);
  app.register(reportsRoutes);
  app.register(billingRoutes);
  app.register(staffRoutes);
  app.register(retentionRoutes);
  app.register(inventoryRoutes);
  app.register(portalRoutes);
  app.register(copilotRoutes);
  app.register(integrationsRoutes);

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
