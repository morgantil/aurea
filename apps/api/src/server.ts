/**
 * API de AUREA.
 *
 * Registra observabilidad, salud, el guardián de sesión y las rutas de cada módulo.
 */

import { type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { auditRoutes } from "@aurea/module-audit";
import { assertCanAdd, billingRoutes } from "@aurea/module-billing";
import { catalogRoutes } from "@aurea/module-catalog";
import { commsRoutes } from "@aurea/module-comms";
import { copilotRoutes } from "@aurea/module-copilot";
import { crmRoutes } from "@aurea/module-crm";
import { documentsRoutes } from "@aurea/module-documents";
import {
  campaignRoutes,
  engagementRoutes,
  followUpRoutes,
  loyaltyRoutes,
  membershipRoutes,
  retentionDashboardRoutes,
  surveyRoutes,
} from "@aurea/module-engagement";
import { collectionsRoutes, financeRoutes } from "@aurea/module-finance";
import { hrRoutes } from "@aurea/module-hr";
import {
  assertTotpNotOverdue,
  countUsers,
  iamRoutes,
  serviceCredentialFor,
  sessionUser,
} from "@aurea/module-iam";
import { integrationsRoutes } from "@aurea/module-integrations";
import { inventoryRoutes } from "@aurea/module-inventory";
import { orgRoutes, resolveSettings } from "@aurea/module-org";
import { paymentsRoutes } from "@aurea/module-payments";
import { planRoutes, catalogRoutes as plansCatalogRoutes } from "@aurea/module-plans";
import { platformRoutes, resolveTenantByHost } from "@aurea/module-platform";
import { portalRoutes } from "@aurea/module-portal";
import { recordsRoutes } from "@aurea/module-records";
import { reportsRoutes } from "@aurea/module-reports";
import { retentionRoutes } from "@aurea/module-retention";
import { salesRoutes } from "@aurea/module-sales";
import { schedulingRoutes } from "@aurea/module-scheduling";
import { staffRoutes } from "@aurea/module-staff";
import Fastify from "fastify";
import { registrarObservabilidad } from "./observability.ts";
import { registrarLimiteDeAutenticacion } from "./rate-limit.ts";

/**
 * Rutas que resuelven su propia identidad y no pasan por el guardián de sesión de negocio:
 * login (todavía no hay sesión), el alta del primer usuario (bootstrap sin sesión, el resto de
 * `/v1/iam/*` sí exige sesión adentro de la ruta), el operador de plataforma (token propio,
 * distinto de una sesión de negocio) y el portal del paciente (token propio del paciente) salvo
 * la emisión/revocación del enlace, que es una acción del consultorio.
 */
const RUTAS_SIN_GUARDIAN: readonly { method: string; url: string }[] = [
  { method: "GET", url: "/health" },
  { method: "GET", url: "/health/ready" },
  { method: "GET", url: "/health/deps" },
  { method: "GET", url: "/metrics" },
  { method: "POST", url: "/v1/auth/login" },
  { method: "POST", url: "/v1/iam/users" },
  // login con passkey (IAM-04): todavía no hay sesión, es justamente lo que reemplaza
  { method: "POST", url: "/v1/auth/passkey/options" },
  { method: "POST", url: "/v1/auth/passkey/verify" },
  // invitaciones y recuperación de contraseña (IAM-08/09, HU-081): es justamente cómo alguien
  // sin sesión consigue acceso, o lo recupera
  { method: "POST", url: "/v1/auth/invite/redeem" },
  { method: "POST", url: "/v1/auth/password-reset/request" },
  { method: "POST", url: "/v1/auth/password-reset/redeem" },
];

function tieneAutenticacionPropia(url: string): boolean {
  if (url.startsWith("/v1/platform/")) return true;
  if (url === "/v1/tenant/resolve") return true;
  if (url.startsWith("/v1/portal/") && !url.startsWith("/v1/portal/tokens")) return true;
  // webhook de Mercado Pago (POR-04): sin sesión, lo llama el proveedor, no un usuario
  if (url.startsWith("/v1/payments/webhooks/")) return true;
  // conciliación con Mercado Pago (COB-07, HU-059): es de operador de plataforma, no de un
  // negocio — la credencial es un token de operador (`requireOperator`), no una sesión de tenant
  if (url === "/v1/payments/reconcile") return true;
  // webhooks de Twilio (HU-056, HU-061): sin sesión, lo llama Twilio — la firma la verifica la
  // ruta misma
  if (url.startsWith("/v1/comms/webhooks/")) return true;
  // enlace firmado de archivos (DOC-06): la firma es la credencial, no una sesión — se abre en
  // una pestaña nueva, sin cabeceras de sesión
  if (url.startsWith("/v1/documents/content/")) return true;
  // pantalla pública de llamado (AGE-11): sin sesión, por diseño — solo devuelve números de
  // turno, nunca datos del paciente, así que no necesita autenticar a quien la mira
  if (url === "/v1/scheduling/checkins/public") return true;
  return false;
}

export function buildServer() {
  // el enlace firmado de archivos (DOC-06) codifica la clave de almacenamiento completa
  // (negocio/dueño/documento.extensión, con sus barras como %2F) en un solo segmento de ruta,
  // que supera el límite por defecto de find-my-way (100).
  const app = Fastify({ logger: false, disableRequestLogging: true, maxParamLength: 300 });

  registrarObservabilidad(app);
  registrarLimiteDeAutenticacion(app);

  /**
   * Cabeceras de seguridad (HU-152, `docs/seguridad.md` §2.1/§3 `check-headers`).
   *
   * Esto es una API JSON pura, nunca sirve HTML: por eso el CSP puede ser el más estricto posible
   * (`default-src 'none'`) en vez de la lista habitual de orígenes de script/estilo que necesita
   * una página. No se usa `@fastify/helmet` por no estar disponible sin acceso a red en este
   * entorno — el equivalente mínimo se escribe acá a mano; si el paquete se puede instalar más
   * adelante, reemplaza esto sin cambiar el contrato (las mismas cabeceras).
   */
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Content-Security-Policy", "default-src 'none'");
    // HSTS solo tiene efecto detrás de TLS (directo o proxy reverso), pero mandarla siempre no
    // tiene costo ni riesgo: un cliente HTTP plano simplemente la ignora.
    reply.header("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    return payload;
  });

  /**
   * Guardián de sesión.
   *
   * Hasta acá, cada módulo de negocio confiaba en `x-tenant-id`/`x-user-id` como si fueran un
   * hecho dado: cualquiera que mandara esos dos headers entraba como cualquier usuario de
   * cualquier negocio, sin contraseña ni sesión. RLS aísla negocios *entre sí* asumiendo que el
   * `tenant_id` es confiable — no alcanza si el atacante elige el `tenant_id`.
   *
   * Esto exige una sesión real (`iam.session`, la misma que ya valida `requireSession` en las
   * rutas de IAM) para todo lo demás, y pisa el `x-user-id` que haya mandado el cliente con el
   * que surge de la sesión verificada: ya no se puede mentir sobre quién sos.
   */
  app.addHook("preHandler", async (request, reply) => {
    const url = request.url.split("?")[0] ?? request.url;
    const method = request.method;

    if (RUTAS_SIN_GUARDIAN.some((ruta) => ruta.method === method && ruta.url === url)) return;
    if (tieneAutenticacionPropia(url)) return;

    const tenantId = request.headers["x-tenant-id"];
    const autorizacion = request.headers.authorization ?? "";
    const token = autorizacion.startsWith("Bearer ") ? autorizacion.slice(7) : undefined;

    if (typeof tenantId !== "string" || !tenantId || !token) {
      reply.code(401).type("application/problem+json").send({
        title: "No autenticado",
        detail: "falta una sesión válida (x-tenant-id y Authorization: Bearer <token>)",
        status: 401,
      });
      return;
    }

    /**
     * PLT-03 (resolución por host): si el host de la petición tiene una ruta registrada, el
     * negocio que indica esa ruta tiene que coincidir con el `x-tenant-id` declarado — ya no
     * alcanza con mandar el header de cualquier negocio para entrar a otro. Un host sin ruta
     * (API llamada directo, por IP, o un negocio de prueba sin subdominio asignado) no permite
     * cruzar nada: se sigue confiando en el header, igual que antes.
     */
    const host = request.headers.host;
    if (host) {
      try {
        const tenantPorHost = await resolveTenantByHost(host);
        if (tenantPorHost.tenantId !== tenantId) {
          reply.code(403).type("application/problem+json").send({
            title: "Negocio incorrecto",
            detail: "el negocio indicado no corresponde al host de la petición",
            status: 403,
          });
          return;
        }
      } catch {
        // host sin ruta registrada (NOT_FOUND) u otro error de resolución: no hay nada contra qué
        // cruzar, se sigue el camino de siempre.
      }
    }

    const usuario = await sessionUser({ tenantId: tenantId as TenantId }, token);
    if (usuario) {
      request.headers["x-user-id"] = usuario.userId;
      return;
    }

    // credencial de servicio (IAM-13, HU-082): no hay una persona detrás, así que no hay
    // `x-user-id` que fijar — la ruta misma, vía `requirePermission`, valida su alcance exacto.
    const credencial = await serviceCredentialFor({ tenantId: tenantId as TenantId }, token);
    if (credencial) return;

    reply.code(401).type("application/problem+json").send({
      title: "No autenticado",
      detail: "la sesión no existe, expiró o fue revocada",
      status: 401,
    });
  });

  /**
   * TOTP obligatorio para roles administrativos, vencido el margen de gracia (IAM-03, ADR-015,
   * HU-118). Exime inscribirse/confirmar (es justamente el camino de salida) y salir de sesión
   * (no hay motivo para dejar a alguien sin poder cerrar una sesión bloqueada) — deliberadamente
   * no exime apagar el segundo factor: eso sería la forma trivial de evitar la regla.
   */
  const RUTAS_EXENTAS_DE_TOTP_OBLIGATORIO = new Set([
    "/v1/iam/mfa/enroll",
    "/v1/iam/mfa/confirm",
    "/v1/auth/logout",
  ]);
  app.addHook("preHandler", async (request, reply) => {
    const url = request.url.split("?")[0] ?? request.url;
    if (RUTAS_EXENTAS_DE_TOTP_OBLIGATORIO.has(url)) return;
    if (RUTAS_SIN_GUARDIAN.some((ruta) => ruta.url === url) || tieneAutenticacionPropia(url)) {
      return;
    }
    const tenantId = request.headers["x-tenant-id"];
    const userId = request.headers["x-user-id"];
    if (typeof tenantId !== "string" || !tenantId || typeof userId !== "string" || !userId) {
      return; // sin usuario resuelto (ej. credencial de servicio): el guardián de arriba ya decidió
    }
    try {
      await assertTotpNotOverdue({ tenantId: tenantId as TenantId }, userId);
    } catch (error) {
      const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
      reply.code(problema.status).type("application/problem+json").send(problema);
    }
  });

  /**
   * Cupo de usuarios del plan (métrica `seats`, pendiente desde el cierre de `PLN` del
   * 2026-11-30).
   *
   * `billing.assertCanAdd` no puede vivir dentro de `iam` sin cerrar un ciclo: `billing` ya
   * depende de `iam` para `requirePermission`. El cruce se resuelve aquí arriba, donde ya conviven
   * las dos dependencias sin problema. No se aplica al primer usuario del negocio (`isFirst`): ese
   * alta es el arranque, no una invitación de más que pueda exceder un cupo.
   */
  app.addHook("preHandler", async (request, reply) => {
    if (request.method !== "POST" || request.url.split("?")[0] !== "/v1/iam/users") return;
    const tenantId = request.headers["x-tenant-id"];
    if (typeof tenantId !== "string" || !tenantId) return; // el guardián de abajo ya lo rechaza

    const context = { tenantId: tenantId as TenantId };
    const esPrimero = (await countUsers(context)) === 0;
    if (esPrimero) return;

    try {
      await assertCanAdd(context, "seats");
    } catch (error) {
      const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
      reply.code(problema.status).type("application/problem+json").send(problema);
    }
  });

  /**
   * Moneda del negocio (HU-127, `AGENTS.md`: nada de hardcodear configuración de negocio).
   *
   * Cada módulo necesitaba la moneda al parsear un importe, pero hacer que `billing` o
   * `scheduling` importaran `org` para resolverla cerraría un ciclo (`org` ya depende de ambos).
   * Se resuelve una sola vez acá, igual que `assertCanAdd` más arriba, y se propaga por
   * `x-tenant-currency`: cada módulo la lee con `monedaDelTenant(request.headers)` en vez de
   * hardcodear `"ARS"`.
   */
  app.addHook("preHandler", async (request) => {
    const tenantId = request.headers["x-tenant-id"];
    const userId = request.headers["x-user-id"];
    if (typeof tenantId !== "string" || !tenantId) return; // el guardián de sesión ya lo rechaza
    if (typeof userId !== "string" || !userId) return; // credencial de servicio: sin usuario resuelto

    const [resuelto] = await resolveSettings(
      { tenantId: tenantId as TenantId, userId: userId as UserId },
      ["finance.currency"],
    );
    if (typeof resuelto?.value === "string") {
      request.headers["x-tenant-currency"] = resuelto.value;
    }
  });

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
  app.register(engagementRoutes);
  app.register(followUpRoutes);
  app.register(campaignRoutes);
  app.register(loyaltyRoutes);
  app.register(membershipRoutes);
  app.register(surveyRoutes);
  app.register(retentionDashboardRoutes);
  app.register(commsRoutes);
  app.register(reportsRoutes);
  app.register(billingRoutes);
  app.register(staffRoutes);
  app.register(retentionRoutes);
  app.register(hrRoutes);
  app.register(inventoryRoutes);
  app.register(portalRoutes);
  app.register(paymentsRoutes);
  app.register(copilotRoutes);
  app.register(integrationsRoutes);
  app.register(plansCatalogRoutes);
  app.register(planRoutes);

  return app;
}

if (process.env.NODE_ENV !== "test") {
  // 0.0.0.0 por defecto: un contenedor (Render, Docker) solo expone el puerto si el proceso
  // escucha en todas las interfaces, no solo en loopback. PORT es la variable que Render asigna.
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  const host = process.env.HOST ?? "0.0.0.0";
  const app = buildServer();
  app
    .listen({ port, host })
    .then(() => console.log(`api escuchando en http://${host}:${port}`))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
