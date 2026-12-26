#!/usr/bin/env node
/**
 * Verifica dos cosas:
 *
 * 1. Todo endpoint **mutante** (POST/PUT/PATCH/DELETE) de un módulo de negocio declara su permiso
 *    con `requirePermission(...)`, y ese permiso existe en el catálogo de `iam`.
 * 2. Los endpoints de **lectura** que se decidió proteger (datos de salud, archivos, dinero,
 *    auditoría, retención y facturación — ver `GETS_SENSIBLES`) también lo declaran. El resto de
 *    las lecturas (catálogos, agenda, stock) queda abierto a propósito: no todo necesita su propio
 *    permiso, y `DEFAULT_ROLES` ya se diseñó alrededor de esta misma lista.
 *
 * Exentos, con su motivo:
 *  - `iam` y `platform`: tienen su propio esquema de autenticación, ya revisado a mano
 *    (identidad real / operador de plataforma), no el genérico de negocio.
 *  - `portal`: el paciente entra con su propio token (`sesion(request)`), no con un permiso de
 *    negocio — salvo `/v1/portal/tokens*`, que sí es una acción del consultorio.
 *  - `/v1/integrations/webhooks/:provider`: lo llama el proveedor externo con firma, no un
 *    usuario con rol.
 *  - `/v1/payments/webhooks/mercadopago`: mismo motivo — lo llama Mercado Pago, no un usuario con
 *    rol (POR-04, HU-053).
 *  - `/v1/comms/webhooks/twilio/status` y `/v1/comms/webhooks/twilio/inbound`: mismo motivo — los
 *    llama Twilio, con firma propia verificada en la ruta (`verifyTwilioSignature`), no un
 *    usuario con rol (HU-056, HU-061).
 *
 * Escanea **todos** los archivos que terminan en `routes.ts` dentro de `src/interface/` de cada
 * módulo, no solo `routes.ts` a secas. Hasta el 2026-12-04 solo miraba ese único nombre: `finance`
 * reparte sus rutas en un segundo archivo (`collections-routes.ts`) que quedaba completamente
 * invisible para este script — 4 rutas mutantes sin `requirePermission`, incluida anular un
 * cobro, nunca aparecían como problema. Ver `pendientes.md` (hallazgo de `HU-060`).
 *
 * Uso: node tools/check-authz.mjs
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = process.cwd();
const MODULOS_DIR = join(RAIZ, "packages", "modules");

const MODULOS_EXENTOS = new Set(["iam", "platform"]);

/** Lecturas que si o si necesitan permiso: el resto del GET de un módulo queda abierto. */
const GETS_SENSIBLES = new Set([
  "crm:/v1/crm/patients",
  "crm:/v1/crm/patients/:id",
  "crm:/v1/crm/patients/:id/contactable",
  "records:/v1/records/:id",
  "records:/v1/records/patients/:id/records",
  "records:/v1/records/:id/history",
  "records:/v1/records/patients/:id/access",
  "documents:/v1/documents/:id",
  "documents:/v1/documents",
  "documents:/v1/documents/gallery",
  "documents:/v1/documents/:id/versions",
  "finance:/v1/finance/patients/:id/account",
  "finance:/v1/finance/cash/branch/:branchId",
  "finance:/v1/finance/cash/:id",
  "finance:/v1/finance/invariants",
  "finance:/v1/finance/sales/:id/fiscal-invoice",
  "finance:/v1/finance/patients/:id/fiscal-invoices",
  "finance:/v1/collections/payments/:id",
  "finance:/v1/collections/aging",
  "payments:/v1/payments/credentials",
  "payments:/v1/payments/deposit-policies",
  "audit:/v1/audit/entity/:type/:id",
  "audit:/v1/audit/user/:id",
  "audit:/v1/audit/integrity",
  "audit:/v1/audit/log",
  "audit:/v1/audit/export",
  "audit:/v1/support/sessions/active",
  "audit:/v1/quotas/:key",
  "retention:/v1/retention/policies",
  "retention:/v1/retention/expiry",
  "retention:/v1/retention/patients/:id/holds",
  "retention:/v1/retention/patients/:id/export",
  "retention:/v1/retention/log",
  "billing:/v1/billing/subscription",
  "billing:/v1/billing/usage",
  "billing:/v1/billing/invoices",
  "staff:/v1/staff/commissions/report",
  "staff:/v1/staff/targets",
  "hr:/v1/hr/performance-reviews",
  "reports:/v1/reports/dashboard",
  "reports:/v1/reports/revenue",
  "reports:/v1/reports/appointments",
  "reports:/v1/reports/top-services",
  "reports:/v1/reports/retention",
  "reports:/v1/reports/payments",
  "reports:/v1/reports/cash-control",
  "reports:/v1/reports/first-visits",
  "reports:/v1/reports/profitability",
  "reports:/v1/reports/profitability-by-service",
  "reports:/v1/reports/agenda-detail",
  "reports:/v1/reports/no-shows",
  "reports:/v1/reports/professional-production",
  "reports:/v1/reports/payment-method-profitability",
  "reports:/v1/reports/sales",
  "reports:/v1/reports/quotes",
  "integrations:/v1/integrations",
  "integrations:/v1/integrations/history",
  "integrations:/v1/integrations/webhooks/subscriptions",
  "integrations:/v1/integrations/webhooks/subscriptions/:id/deliveries",
  "engagement:/v1/engagement/segments",
  "engagement:/v1/engagement/segments/:id/members",
  "engagement:/v1/engagement/follow-ups",
  "engagement:/v1/engagement/alerts",
  "engagement:/v1/engagement/campaigns",
  "engagement:/v1/engagement/campaigns/:id/metrics",
  "engagement:/v1/engagement/loyalty/rules",
  "engagement:/v1/engagement/loyalty/patients/:id/balance",
  "engagement:/v1/engagement/loyalty/patients/:id/movements",
  "engagement:/v1/engagement/membership/tiers",
  "engagement:/v1/engagement/membership/patients/:id",
  "engagement:/v1/engagement/membership/patients/:id/history",
  "engagement:/v1/engagement/surveys/appointment/:appointmentId",
  "engagement:/v1/engagement/surveys/results",
  "engagement:/v1/engagement/retention-dashboard",
]);

/** true si esta ruta mutante de este módulo no necesita `requirePermission`. */
function mutacionExenta(modulo, metodo, url) {
  if (modulo === "portal") {
    return !url.startsWith("/v1/portal/tokens");
  }
  if (
    modulo === "integrations" &&
    metodo === "post" &&
    url === "/v1/integrations/webhooks/:provider"
  ) {
    return true;
  }
  if (modulo === "payments" && metodo === "post" && url === "/v1/payments/webhooks/mercadopago") {
    return true;
  }
  if (
    modulo === "comms" &&
    metodo === "post" &&
    (url === "/v1/comms/webhooks/twilio/status" || url === "/v1/comms/webhooks/twilio/inbound")
  ) {
    return true;
  }
  return false;
}

if (!existsSync(MODULOS_DIR)) {
  console.error("check-authz: no existe packages/modules");
  process.exit(1);
}

// catálogo de permisos conocidos, para detectar un requirePermission("algo.que.no.existe")
const iamDomainPath = join(MODULOS_DIR, "iam", "src", "domain", "iam.ts");
const permisosConocidos = new Set();
if (existsSync(iamDomainPath)) {
  const textoIam = readFileSync(iamDomainPath, "utf8");
  for (const match of textoIam.matchAll(/"([a-z_]+\.[a-z_.]+)":\s*\{/g)) {
    permisosConocidos.add(match[1]);
  }
}

const problemas = [];
let mutantesConPermiso = 0;
let mutantesRevisados = 0;
let lecturasConPermiso = 0;

const reApp = /app\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g;
const reRequirePermission = /requirePermission\(\s*["'`]([a-z_]+\.[a-z_.]+)["'`]/;

for (const entry of readdirSync(MODULOS_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory() || MODULOS_EXENTOS.has(entry.name)) continue;
  const interfaceDir = join(MODULOS_DIR, entry.name, "src", "interface");
  if (!existsSync(interfaceDir)) continue;

  const archivosDeRutas = readdirSync(interfaceDir, { withFileTypes: true })
    .filter((archivo) => archivo.isFile() && archivo.name.endsWith("routes.ts"))
    .map((archivo) => join(interfaceDir, archivo.name));

  for (const rutaArchivo of archivosDeRutas) {
    const texto = readFileSync(rutaArchivo, "utf8");
    const matches = [...texto.matchAll(reApp)];

    for (let i = 0; i < matches.length; i += 1) {
      const actual = matches[i];
      const metodo = actual[1];
      const url = actual[2];
      const inicio = actual.index + actual[0].length;
      const fin = i + 1 < matches.length ? matches[i + 1].index : texto.length;
      const cuerpo = texto.slice(inicio, fin);
      const conPermiso = cuerpo.match(reRequirePermission);

      if (metodo === "get") {
        if (!GETS_SENSIBLES.has(`${entry.name}:${url}`)) continue;
        if (!conPermiso) {
          problemas.push(
            `${entry.name}: GET ${url} está en la lista de lecturas sensibles pero no declara requirePermission(...)`,
          );
          continue;
        }
        lecturasConPermiso += 1;
      } else {
        mutantesRevisados += 1;
        if (mutacionExenta(entry.name, metodo, url)) continue;
        if (!conPermiso) {
          problemas.push(
            `${entry.name}: ${metodo.toUpperCase()} ${url} no declara requirePermission(...)`,
          );
          continue;
        }
        mutantesConPermiso += 1;
      }

      const permiso = conPermiso[1];
      if (permisosConocidos.size > 0 && !permisosConocidos.has(permiso)) {
        problemas.push(
          `${entry.name}: ${metodo.toUpperCase()} ${url} usa "${permiso}", que no está en el catálogo de iam`,
        );
      }
    }
  }
}

if (problemas.length > 0) {
  console.error("check-authz: hay endpoints sin permiso declarado o mal declarado\n");
  for (const problema of problemas) console.error(`  ${problema}`);
  console.error(
    `\n${problemas.length} problema(s). Declará el permiso con requirePermission("módulo.acción")` +
      " antes de dar la ruta por hecha.",
  );
  process.exit(1);
}

console.log(
  `check-authz: ${mutantesConPermiso} ruta(s) mutante(s) de ${mutantesRevisados} y ` +
    `${lecturasConPermiso} lectura(s) sensible(s) con permiso declarado`,
);
