/**
 * Cliente de la Consola de AUREA (superadmin).
 *
 * Vive separado del cliente de la aplicación del cliente a propósito: la consola usa un token de
 * superadmin, no una sesión de negocio, y no debe poder confundirse con ella.
 */
const CLAVE = "aurea.superadmin";

export interface ConsumoCentro {
  metric: string;
  used: number;
  limit: number | null;
}

export interface Centro {
  id: string;
  name: string;
  status: string;
  host: string | null;
  created_at: string | null;
  plan_id?: string | null;
  plan_name?: string | null;
  plan_price_minor?: string | null;
  last_access_at?: string | null;
  usage?: ConsumoCentro[];
}

export type OrdenCentros = "created_at" | "mrr" | "last_access";

export interface DetalleCentro {
  id: string;
  name: string;
  status: string;
  host: string | null;
  plan_id: string | null;
  closes_at?: string | null;
}

export interface ModuloCatalogo {
  key: string;
  dependsOn: string[];
}

/** Detalle del centro junto con sus módulos habilitados (`tenant_module`). */
export async function detalleCentroCompleto(
  token: string,
  id: string,
): Promise<{ tenant: DetalleCentro; modules: string[] }> {
  return pedir<{ tenant: DetalleCentro; modules: string[] }>(token, `/v1/platform/tenants/${id}`);
}

/** Catálogo completo de módulos con sus dependencias (HU-156). */
export function catalogoModulos(token: string): Promise<{ modules: ModuloCatalogo[] }> {
  return pedir<{ modules: ModuloCatalogo[] }>(token, "/v1/platform/modules");
}

/** Activa o desactiva un módulo para todo el negocio (sin distinguir sucursal). */
export function alternarModulo(
  token: string,
  tenantId: string,
  moduleKey: string,
  enabled: boolean,
): Promise<{ moduleKey: string; enabled: boolean }> {
  return pedir<{ moduleKey: string; enabled: boolean }>(
    token,
    `/v1/platform/tenants/${tenantId}/modules`,
    {
      method: "POST",
      body: JSON.stringify({ module: moduleKey, enabled }),
    },
  );
}

export interface ResumenCentro {
  tenants: number;
  activos: number;
  suspendidos: number;
}

export function guardarToken(token: string): void {
  sessionStorage.setItem(CLAVE, token);
}

export function leerToken(): string | null {
  return sessionStorage.getItem(CLAVE);
}

export function olvidarToken(): void {
  sessionStorage.removeItem(CLAVE);
}

export class ErrorAdmin extends Error {
  readonly status: number;

  constructor(mensaje: string, status: number) {
    super(mensaje);
    this.status = status;
  }
}

/**
 * Sesión real por contraseña (HU-117, ADR-014): reemplaza al viejo token estático que se pegaba
 * a mano. Misma ruta que ya usa el login real desde esa historia.
 */
export async function loginOperador(email: string, password: string): Promise<string> {
  const respuesta = await fetch("/api/v1/platform/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!respuesta.ok) {
    throw new ErrorAdmin("Correo o contraseña inválidos.", respuesta.status);
  }
  const datos = (await respuesta.json()) as { token: string };
  return datos.token;
}

async function pedir<T>(token: string, ruta: string, init: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(`/api${ruta}`, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${token}`,
    },
  });

  if (respuesta.status === 401) {
    throw new ErrorAdmin("El token no es válido o el superadmin está inactivo.", 401);
  }
  if (!respuesta.ok) {
    const problema = (await respuesta.json().catch(() => null)) as { detail?: string } | null;
    throw new ErrorAdmin(
      problema?.detail ?? "No pudimos completar la operación.",
      respuesta.status,
    );
  }
  return (await respuesta.json()) as T;
}

/** La API puede devolver un arreglo o un objeto con `tenants`: se aceptan las dos formas. */
function aLista<T>(datos: unknown, campo: string): T[] {
  if (Array.isArray(datos)) return datos as T[];
  const objeto = datos as Record<string, unknown> | null;
  const valor = objeto?.[campo];
  return Array.isArray(valor) ? (valor as T[]) : [];
}

export async function centros(
  token: string,
  opciones: { limit?: number; offset?: number; sort?: OrdenCentros } = {},
): Promise<{ tenants: Centro[]; total: number }> {
  const parametros = new URLSearchParams();
  if (opciones.limit) parametros.set("limit", String(opciones.limit));
  if (opciones.offset) parametros.set("offset", String(opciones.offset));
  if (opciones.sort) parametros.set("sort", opciones.sort);
  const cadena = parametros.toString();
  const datos = await pedir<unknown>(token, `/v1/platform/tenants${cadena ? `?${cadena}` : ""}`);
  const objeto = datos as { total?: number } | null;
  return { tenants: aLista<Centro>(datos, "tenants"), total: objeto?.total ?? 0 };
}

/** Cancela un alta que quedó en «Falló»: libera el subdominio. */
export function cancelarAlta(token: string, tenantId: string): Promise<{ tenantId: string }> {
  return pedir<{ tenantId: string }>(token, `/v1/platform/tenants/${tenantId}`, {
    method: "DELETE",
  });
}

export interface AltaCentroResponse {
  tenantId: string;
  host: string;
  status: string;
  admin: { email: string; temporaryPassword: string };
}

export function altaCentro(
  token: string,
  input: {
    name: string;
    subdomain: string;
    adminEmail: string;
    adminName: string;
    planId?: string;
  },
): Promise<AltaCentroResponse> {
  return pedir<AltaCentroResponse>(token, "/v1/platform/tenants", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface ResumenNegocio {
  tenants: number;
  activos: number;
  suspendidos: number;
  enPreparacion: number;
  fallidos: number;
  altasDelMes: number;
  enRiesgo: number;
  mrrMinor: string;
  moneda: string | null;
}

export function resumenNegocio(token: string): Promise<ResumenNegocio> {
  return pedir<ResumenNegocio>(token, "/v1/platform/summary");
}

export interface PlanPlataforma {
  id: string;
  code: string;
  name: string;
  priceMinor: string;
  currency: string;
  active: boolean;
  centros: number;
  limites: { metric: string; value: number }[];
  modules: string[];
}

export function planes(token: string): Promise<{ planes: PlanPlataforma[] }> {
  return pedir<{ planes: PlanPlataforma[] }>(token, "/v1/platform/plans");
}

export function crearPlan(
  token: string,
  input: {
    code: string;
    name: string;
    priceMinor: string;
    currency: string;
    limits?: { metric: string; value: number | null }[];
  },
): Promise<{ id: string }> {
  return pedir<{ id: string }>(token, "/v1/platform/plans", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface ProrrateoCambioPlan {
  hasSubscription: boolean;
  toPlanCode: string;
  toPriceMinor: string;
  fromPlanCode?: string;
  prorated?: { amountMinor: string; kind: "charge" | "credit" | "none"; daysRemaining: number };
}

/** Qué pasaría si se asigna este plan, sin confirmarlo todavía (HU-005.3). */
export function previsualizarCambioPlan(
  token: string,
  tenantId: string,
  planId: string,
): Promise<ProrrateoCambioPlan> {
  return pedir<ProrrateoCambioPlan>(
    token,
    `/v1/platform/tenants/${tenantId}/plan/preview?planId=${planId}`,
  );
}

export function asignarPlan(token: string, tenantId: string, planId: string) {
  return pedir<{ id: string; planId: string; prorated?: ProrrateoCambioPlan["prorated"] }>(
    token,
    `/v1/platform/tenants/${tenantId}/plan`,
    {
      method: "POST",
      body: JSON.stringify({ planId }),
    },
  );
}

export function cambiarEstadoPlan(token: string, planId: string, active: boolean) {
  return pedir<{ id: string; active: boolean }>(token, `/v1/platform/plans/${planId}/status`, {
    method: "POST",
    body: JSON.stringify({ active }),
  });
}

export interface FacturaSaaS {
  id: string;
  tenantName: string;
  number: string;
  periodStart: string;
  periodEnd: string;
  amountMinor: string;
  status: string;
  paidAt: string | null;
}

export function facturasDelSaas(token: string): Promise<{ facturas: FacturaSaaS[] }> {
  return pedir<{ facturas: FacturaSaaS[] }>(token, "/v1/platform/invoices");
}

export function emitirFacturas(
  token: string,
): Promise<{ emitidas: number; omitidas: number; sinPlan: number; totalMinor: string }> {
  return pedir(token, "/v1/platform/invoices/run", { method: "POST", body: JSON.stringify({}) });
}

export function cambiarEstadoFactura(
  token: string,
  id: string,
  action: "pagar" | "anular",
  reason?: string,
) {
  return pedir<{ id: string; status: string }>(token, `/v1/platform/invoices/${id}/status`, {
    method: "POST",
    body: JSON.stringify({ action, ...(reason ? { reason } : {}) }),
  });
}

export interface SesionSoporte {
  sessionId: string;
  expiresAt: string;
  tenantId: string;
  userId: string;
  userEmail: string;
}

/**
 * Abre una sesión de soporte sobre un centro.
 *
 * No se envía ningún identificador de usuario: el servidor resuelve al administrador del centro.
 */
export function abrirSoporte(
  token: string,
  tenantId: string,
  reason: string,
  minutes: number,
): Promise<SesionSoporte> {
  return pedir<SesionSoporte>(token, `/v1/platform/tenants/${tenantId}/support-sessions`, {
    method: "POST",
    body: JSON.stringify({ reason, minutes }),
  });
}

export function cerrarSoporte(token: string, tenantId: string, sessionId: string) {
  return pedir<{ ok: true }>(
    token,
    `/v1/platform/tenants/${tenantId}/support-sessions/${sessionId}`,
    {
      method: "DELETE",
    },
  );
}

export async function detalleCentro(token: string, id: string): Promise<DetalleCentro> {
  // la API envuelve el detalle: `{ tenant, modules }`
  const datos = await pedir<{ tenant: DetalleCentro }>(token, `/v1/platform/tenants/${id}`);
  return datos.tenant;
}

export function cambiarEstado(
  token: string,
  id: string,
  status: "active" | "suspended",
  reason: string,
): Promise<{ id: string; status: string }> {
  return pedir<{ id: string; status: string }>(token, `/v1/platform/tenants/${id}/status`, {
    method: "POST",
    body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
  });
}

export interface FeatureFlag {
  key: string;
  enabled: boolean;
  tenantId: string | null;
}

/** Catálogo completo de flags, globales y por negocio (HU-157). */
export function flags(token: string): Promise<{ flags: FeatureFlag[] }> {
  return pedir<{ flags: FeatureFlag[] }>(token, "/v1/platform/flags");
}

/** Crea o actualiza un flag: global si no se manda `tenantId`. */
export function crearFlag(
  token: string,
  input: { key: string; enabled: boolean; tenantId?: string },
): Promise<{ key: string; enabled: boolean }> {
  return pedir<{ key: string; enabled: boolean }>(token, "/v1/platform/flags", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Pide el cierre de cuenta con período de gracia (PLT-11, HU-037): nunca cierra de una. */
export function solicitarCierre(
  token: string,
  tenantId: string,
  graceDays?: number,
): Promise<{ tenantId: string; status: "closing"; closesAt: string }> {
  return pedir(token, `/v1/platform/tenants/${tenantId}/request-closure`, {
    method: "POST",
    body: JSON.stringify(graceDays !== undefined ? { graceDays } : {}),
  });
}

/** Cancela un cierre pedido mientras sigue dentro del plazo de gracia. */
export function cancelarCierre(
  token: string,
  tenantId: string,
): Promise<{ tenantId: string; status: "active" }> {
  return pedir(token, `/v1/platform/tenants/${tenantId}/cancel-closure`, { method: "POST" });
}

/** Descarga la exportación completa de los datos del negocio (PLT-11), en formato abierto. */
export function exportarCentro(
  token: string,
  tenantId: string,
): Promise<{ tenantId: string; exportedAt: string; tables: Record<string, unknown[]> }> {
  return pedir(token, `/v1/platform/tenants/${tenantId}/export`);
}

export interface ErrorDeNegocio {
  id: string;
  occurredAt: string;
  method: string;
  route: string;
  status: number;
  code: string;
  message: string | null;
  requestId: string | null;
}

/** Errores (5xx) de un negocio, paginados por cursor (PLT-09, HU-159). */
export function erroresDeCentro(
  token: string,
  tenantId: string,
  opciones: { limit?: number; cursor?: string } = {},
): Promise<{ rows: ErrorDeNegocio[]; nextCursor: string | null }> {
  const parametros = new URLSearchParams();
  if (opciones.limit) parametros.set("limit", String(opciones.limit));
  if (opciones.cursor) parametros.set("cursor", opciones.cursor);
  const cadena = parametros.toString();
  return pedir(token, `/v1/platform/tenants/${tenantId}/errors${cadena ? `?${cadena}` : ""}`);
}

export function textoEstado(status: string): string {
  const mapa: Record<string, string> = {
    active: "Activo",
    suspended: "Suspendido",
    trial: "En prueba",
    cancelled: "Cancelado",
    failed: "Falló",
    provisioning: "Creando",
  };
  return mapa[status] ?? status;
}
