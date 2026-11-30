/**
 * Prueba sistemática del permiso fino por acción.
 *
 * Un usuario autenticado pero sin ningún rol asignado no puede ejecutar ninguna de las acciones
 * sensibles de negocio: todas tienen que rechazar con 403. No alcanza con tener sesión válida
 * (eso ya lo prueba cada suite por su lado); acá se prueba la capa de arriba, la que decide si
 * *esta* sesión puede hacer *esta* acción.
 *
 * La lista de rutas espeja la que usó el codemod que las conectó (`scripts/_codemod-permisos.mjs`,
 * ya borrado): si se agrega una ruta mutante nueva sin su `requirePermission`, esta prueba no la
 * detecta sola — para eso está `tools/check-authz.mjs`, que sí recorre el código.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "./server.ts";
import { crearSesionDePrueba, crearUsuarioSinPermisos } from "./test-helpers.ts";

const app = buildServer();
const tenantId = `a0000000-1111-4111-8111-${Date.now().toString().slice(-12)}`;
let headersSinPermisos: Record<string, string>;

const ID = "00000000-0000-4000-8000-000000000000";

const RUTAS: { method: "post" | "put" | "patch" | "delete"; url: string; permiso: string }[] = [
  { method: "post", url: "/v1/crm/patients", permiso: "crm.patient.write" },
  { method: "patch", url: `/v1/crm/patients/${ID}`, permiso: "crm.patient.write" },
  { method: "post", url: `/v1/crm/patients/${ID}/status`, permiso: "crm.patient.write" },
  { method: "post", url: `/v1/crm/patients/${ID}/consents`, permiso: "crm.patient.write" },
  { method: "post", url: "/v1/crm/tags", permiso: "crm.tag.write" },
  { method: "post", url: `/v1/crm/patients/${ID}/tags`, permiso: "crm.patient.write" },

  { method: "post", url: "/v1/scheduling/professionals", permiso: "scheduling.professional.write" },
  {
    method: "patch",
    url: `/v1/scheduling/professionals/${ID}`,
    permiso: "scheduling.professional.write",
  },
  { method: "post", url: "/v1/scheduling/appointments", permiso: "scheduling.appointment.write" },
  {
    method: "post",
    url: `/v1/scheduling/appointments/${ID}/status`,
    permiso: "scheduling.appointment.write",
  },
  {
    method: "post",
    url: `/v1/scheduling/appointments/${ID}/reschedule`,
    permiso: "scheduling.appointment.write",
  },

  { method: "post", url: "/v1/sales/quotes", permiso: "sales.quote.create" },
  { method: "post", url: `/v1/sales/quotes/${ID}/lines`, permiso: "sales.quote.create" },
  { method: "post", url: `/v1/sales/quotes/${ID}/convert`, permiso: "sales.quote.convert" },
  { method: "post", url: `/v1/sales/sales/${ID}/cancel`, permiso: "sales.sale.cancel" },

  { method: "post", url: "/v1/finance/charges", permiso: "finance.charge.write" },
  { method: "post", url: "/v1/finance/payments", permiso: "finance.payment.write" },
  { method: "post", url: "/v1/finance/cash/open", permiso: "finance.cash.open" },
  { method: "post", url: `/v1/finance/cash/${ID}/close`, permiso: "finance.cash.close" },

  { method: "post", url: "/v1/records/templates", permiso: "records.template.write" },
  { method: "post", url: "/v1/records", permiso: "records.record.write" },
  { method: "put", url: `/v1/records/${ID}`, permiso: "records.record.write" },
  { method: "post", url: `/v1/records/${ID}/sign`, permiso: "records.record.sign" },
  { method: "post", url: `/v1/records/${ID}/amend`, permiso: "records.record.amend" },

  { method: "post", url: "/v1/documents", permiso: "documents.document.write" },
  { method: "delete", url: `/v1/documents/${ID}`, permiso: "documents.document.delete" },

  { method: "post", url: "/v1/comms/templates", permiso: "comms.template.write" },
  { method: "post", url: "/v1/comms/messages", permiso: "comms.message.send" },
  { method: "post", url: "/v1/comms/dispatch", permiso: "comms.message.send" },
  { method: "post", url: `/v1/comms/appointments/${ID}/reminder`, permiso: "comms.message.send" },

  { method: "post", url: "/v1/catalog/services", permiso: "catalog.service.write" },
  { method: "post", url: `/v1/catalog/services/${ID}/prices`, permiso: "catalog.price.write" },
  { method: "post", url: "/v1/catalog/packages", permiso: "catalog.package.write" },

  { method: "put", url: "/v1/retention/policies", permiso: "retention.policy.write" },
  { method: "post", url: `/v1/retention/patients/${ID}/holds`, permiso: "retention.hold.write" },
  { method: "post", url: `/v1/retention/holds/${ID}/release`, permiso: "retention.hold.write" },
  {
    method: "post",
    url: `/v1/retention/patients/${ID}/anonymize`,
    permiso: "retention.anonymize",
  },

  { method: "post", url: "/v1/staff/rules", permiso: "staff.rule.write" },
  {
    method: "post",
    url: `/v1/staff/appointments/${ID}/accrue`,
    permiso: "staff.commission.accrue",
  },
  {
    method: "post",
    url: `/v1/staff/professionals/${ID}/settle`,
    permiso: "staff.settlement.settle",
  },
  { method: "post", url: `/v1/staff/settlements/${ID}/pay`, permiso: "staff.settlement.pay" },

  { method: "post", url: "/v1/billing/subscribe", permiso: "billing.subscription.write" },
  { method: "post", url: "/v1/billing/change-plan", permiso: "billing.subscription.write" },
  { method: "post", url: "/v1/billing/invoices", permiso: "billing.invoice.write" },

  { method: "post", url: "/v1/inventory/products", permiso: "inventory.product.write" },
  { method: "post", url: "/v1/inventory/movements", permiso: "inventory.movement.write" },
  { method: "post", url: "/v1/inventory/adjust", permiso: "inventory.movement.write" },
  {
    method: "delete",
    url: `/v1/inventory/services/${ID}/consumption/${ID}`,
    permiso: "inventory.consumption.write",
  },
  {
    method: "post",
    url: `/v1/inventory/services/${ID}/consumption`,
    permiso: "inventory.consumption.write",
  },
  { method: "post", url: `/v1/inventory/appointments/${ID}/consume`, permiso: "inventory.consume" },

  { method: "post", url: "/v1/integrations", permiso: "integrations.connection.write" },
  { method: "delete", url: "/v1/integrations/mercadopago", permiso: "integrations.connection.write" },
  {
    method: "post",
    url: `/v1/integrations/calendar/appointments/${ID}`,
    permiso: "integrations.operate",
  },
  {
    method: "post",
    url: `/v1/integrations/payments/sales/${ID}/charge`,
    permiso: "integrations.operate",
  },
  { method: "post", url: "/v1/integrations/whatsapp/send", permiso: "integrations.operate" },
  {
    method: "post",
    url: `/v1/integrations/fiscal/sales/${ID}/invoice`,
    permiso: "integrations.operate",
  },

  { method: "post", url: "/v1/audit/events", permiso: "audit.event.write" },
  { method: "post", url: "/v1/support/sessions", permiso: "audit.support.manage" },
  { method: "delete", url: `/v1/support/sessions/${ID}`, permiso: "audit.support.manage" },
  { method: "put", url: "/v1/quotas/some-key", permiso: "audit.quota.write" },
  { method: "post", url: "/v1/quotas/some-key/consume", permiso: "audit.quota.write" },

  { method: "post", url: "/v1/org/legal-entities", permiso: "org.legal_entity.write" },
  { method: "post", url: "/v1/org/branches", permiso: "org.branch.write" },
  { method: "delete", url: `/v1/org/branches/${ID}`, permiso: "org.branch.write" },
  { method: "put", url: "/v1/org/settings", permiso: "org.setting.write" },
  { method: "put", url: "/v1/org/terminology", permiso: "org.setting.write" },

  { method: "post", url: "/v1/portal/tokens", permiso: "portal.token.write" },
  { method: "post", url: `/v1/portal/tokens/${ID}/revoke`, permiso: "portal.token.write" },

  { method: "post", url: "/v1/copilot/ask", permiso: "copilot.ask" },
];

beforeAll(async () => {
  await app.ready();
  const admin = await crearSesionDePrueba(app, tenantId);
  headersSinPermisos = (await crearUsuarioSinPermisos(app, tenantId, admin)).headers;
});

afterAll(async () => {
  await app.close();
  const { closePools } = await import("@aurea/db");
  await closePools();
});

describe("permiso fino por acción: usuario autenticado sin rol asignado", () => {
  it.each(RUTAS)("rechaza $method $url sin el permiso $permiso", async ({ method, url }) => {
    const response = await app.inject({
      method: method.toUpperCase() as "POST" | "PUT" | "PATCH" | "DELETE",
      url,
      headers: headersSinPermisos,
      payload: {},
    });
    expect(response.statusCode, JSON.stringify(response.json())).toBe(403);
  });
});
