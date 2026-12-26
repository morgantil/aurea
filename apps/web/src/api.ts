/**
 * Cliente de la API.
 *
 * Un solo lugar para: cabeceras de sesión, lectura de errores en formato problema y conversión de
 * importes. Si esto se repite en cada pantalla, alguna se olvida del manejo de errores.
 */
import type { Sesion } from "./sesion.ts";

export interface Problema {
  title?: string;
  detail?: string;
  status?: number;
}

export class ErrorApi extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ErrorApi";
  }
}

export async function pedir<T>(sesion: Sesion, ruta: string, init: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(`/api${ruta}`, {
    ...init,
    headers: {
      // sin cuerpo no se declara JSON: un POST vacío con content-type es rechazado por el servidor
      ...(init.body ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${sesion.token}`,
      "x-tenant-id": sesion.tenant,
      "x-user-id": sesion.userId,
      ...(init.headers ?? {}),
    },
  });

  if (!respuesta.ok) {
    const problema = (await respuesta.json().catch(() => null)) as Problema | null;
    throw new ErrorApi(problema?.detail ?? "No pudimos completar la operación.", respuesta.status);
  }

  if (respuesta.status === 204) return undefined as T;
  return (await respuesta.json()) as T;
}

/** Importe en centavos (texto) a pesos legibles. Sin decimales si son cero. */
export function pesos(minor: string | number | undefined): string {
  if (minor === undefined || minor === null || minor === "") return "—";
  const centavos = BigInt(String(minor));
  const entero = centavos / 100n;
  const resto = centavos % 100n;
  const signo = entero < 0n ? "-" : "";
  const absoluto = entero < 0n ? -entero : entero;
  const miles = absoluto.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (resto === 0n) return `${signo}$ ${miles}`;
  return `${signo}$ ${miles},${resto.toString().padStart(2, "0")}`;
}

export function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Arma el instante ISO de un formulario de fecha + hora separados.
 *
 * Un campo de hora nativo puede quedar vacío si el navegador rechaza un valor mal formado (sin
 * cero a la izquierda, por ejemplo): sin esta validación, `toISOString()` revienta con un
 * `RangeError` críptico en vez de un aviso que la persona entienda.
 */
export function instanteDesde(dia: string, horaDelDia: string): string {
  const candidato = new Date(`${dia}T${horaDelDia}:00`);
  if (Number.isNaN(candidato.getTime())) {
    throw new Error("Elegí una fecha y una hora válidas.");
  }
  return candidato.toISOString();
}

export function hoy(): string {
  const ahora = new Date();
  const local = new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- agenda

export interface Turno {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  patient_id: string;
  patient_name: string;
  service_name: string;
  professional_name: string;
  resource_name: string | null;
}

export function agenda(sesion: Sesion, branchId: string, day: string) {
  return pedir<{ appointments: Turno[] }>(
    sesion,
    `/v1/scheduling/agenda?branchId=${branchId}&day=${day}`,
  );
}

export function cambiarEstadoTurno(sesion: Sesion, id: string, status: string, reason?: string) {
  return pedir<{ appointmentId: string; status: string }>(
    sesion,
    `/v1/scheduling/appointments/${id}/status`,
    {
      method: "POST",
      body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
    },
  );
}

// ---------------------------------------------------------------- caja

export interface ResumenCaja {
  cashSessionId: string;
  status: string;
  currency: string;
  openingMinor: string;
  byMethod: Record<string, string>;
  expectedCashMinor: string;
}

export function cajasAbiertas(sesion: Sesion, branchId: string) {
  return pedir<{ cashSessionId: string } | null>(
    sesion,
    `/v1/finance/cash/branch/${branchId}`,
  ).catch(() => null);
}

export function resumenCaja(sesion: Sesion, id: string) {
  return pedir<ResumenCaja>(sesion, `/v1/finance/cash/${id}`);
}

export function abrirCaja(sesion: Sesion, branchId: string, opening: string) {
  return pedir<{ cashSessionId: string }>(sesion, "/v1/finance/cash/open", {
    method: "POST",
    body: JSON.stringify({ branchId, opening }),
  });
}

export function cerrarCaja(sesion: Sesion, id: string, counted: string, reason?: string) {
  return pedir<{ differenceMinor: string; kind: string }>(sesion, `/v1/finance/cash/${id}/close`, {
    method: "POST",
    body: JSON.stringify({ counted, ...(reason ? { reason } : {}) }),
  });
}

/** Última caja cerrada de la sucursal (HU-131): null si no hay ninguna. */
export function ultimaCajaCerrada(sesion: Sesion, branchId: string) {
  return pedir<{ cashSessionId: string; closedAt: string } | null>(
    sesion,
    `/v1/finance/cash/branch/${branchId}/last-closed`,
  ).catch(() => null);
}

/** Reabrir la última caja cerrada (HU-131): exige motivo. */
export function reabrirCaja(sesion: Sesion, id: string, reason: string) {
  return pedir<{ cashSessionId: string; status: string }>(sesion, `/v1/finance/cash/${id}/reopen`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function cobro(
  sesion: Sesion,
  input: { patientId: string; branchId: string; method: string; amount: string },
) {
  return pedir<{ paymentId: string; entryId: string }>(sesion, "/v1/finance/payments", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function sucursales(sesion: Sesion) {
  return pedir<{ branches: { id: string; name: string; legal_name: string; active: boolean }[] }>(
    sesion,
    "/v1/org/branches",
  );
}

export interface EntidadLegal {
  id: string;
  legal_name: string;
  tax_id: string;
  tax_condition: string;
  active: boolean;
}

export function entidadesLegales(sesion: Sesion) {
  return pedir<{ legalEntities: EntidadLegal[] }>(sesion, "/v1/org/legal-entities");
}

export function crearEntidadLegal(
  sesion: Sesion,
  input: { legalName: string; taxId: string; taxCondition: string },
) {
  return pedir<{ id: string }>(sesion, "/v1/org/legal-entities", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function crearSucursal(
  sesion: Sesion,
  input: {
    name: string;
    legalEntityId: string;
    timeZone: string;
    fiscalPoint?: string;
    address?: string;
  },
) {
  return pedir<{ id: string }>(sesion, "/v1/org/branches", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function desactivarSucursal(sesion: Sesion, branchId: string) {
  return pedir<{ id: string; active: boolean; deleted: boolean }>(
    sesion,
    `/v1/org/branches/${branchId}`,
    { method: "DELETE" },
  );
}

export interface Categoria {
  id: string;
  name: string;
  sort_order: number;
}

export function categorias(sesion: Sesion) {
  return pedir<{ categories: Categoria[] }>(sesion, "/v1/catalog/categories");
}

export function crearCategoria(sesion: Sesion, input: { name: string; sortOrder?: number }) {
  return pedir<{ categoryId: string }>(sesion, "/v1/catalog/categories", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Costos y comisiones de procedimiento (HU-130, CAT-07): sin versión, un valor por procedimiento. */
export interface CostosTratamiento {
  costProfessionalFixedMinor: string;
  costProfessionalPercent: number;
  commissionFixedMinor: string;
  commissionPercent: number;
}

export interface Tratamiento {
  id: string;
  code: string;
  name: string;
  category_id: string | null;
  duration_minutes: number;
  active: boolean;
  price: { amountMinor: string; currency: string; source: string } | null;
  costs: CostosTratamiento;
}

export function tratamientos(sesion: Sesion, branchId?: string) {
  const query = branchId ? `?branchId=${branchId}` : "";
  return pedir<{ services: Tratamiento[] }>(sesion, `/v1/catalog/services${query}`);
}

export interface CostosTratamientoInput {
  costProfessionalFixed?: string;
  costProfessionalPercent?: number;
  commissionFixed?: string;
  commissionPercent?: number;
}

export function crearTratamiento(
  sesion: Sesion,
  input: {
    code: string;
    name: string;
    durationMinutes: number;
    categoryId?: string;
    price?: string;
  } & CostosTratamientoInput,
) {
  return pedir<{ id: string }>(sesion, "/v1/catalog/services", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function actualizarCostos(sesion: Sesion, serviceId: string, input: CostosTratamientoInput) {
  return pedir<void>(sesion, `/v1/catalog/services/${serviceId}/costs`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function fijarPrecio(
  sesion: Sesion,
  serviceId: string,
  input: { amount: string; branchId?: string; validFrom?: string },
) {
  return pedir<{ id: string }>(sesion, `/v1/catalog/services/${serviceId}/prices`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function habilitarEnSucursal(sesion: Sesion, serviceId: string, branchId: string) {
  return pedir<{ serviceId: string; branchId: string }>(
    sesion,
    `/v1/catalog/services/${serviceId}/branches`,
    { method: "POST", body: JSON.stringify({ branchId }) },
  );
}

export function deshabilitarEnSucursal(sesion: Sesion, serviceId: string, branchId: string) {
  return pedir<void>(sesion, `/v1/catalog/services/${serviceId}/branches/${branchId}`, {
    method: "DELETE",
  });
}

// --------------------------------------------- actualización masiva de precios (CAT-06)

export type TipoAjuste = "fixed" | "percent";
export type ModoRedondeo = "none" | "integer" | "tens" | "hundreds" | "thousands";

export interface AjustePrecio {
  kind: TipoAjuste;
  /** Monto fijo (string, ej. "100.00") si kind es "fixed". */
  amount?: string;
  /** Porcentaje (ej. 10 = 10%) si kind es "percent". */
  value?: number;
}

export interface FilaAjustePrecioServicio {
  serviceId: string;
  serviceName: string;
  categoryName: string | null;
  branchId: string;
  currentAmountMinor: string;
  newAmountMinor: string;
  currency: string;
}

export interface VistaPreviaAjusteServicios {
  rows: FilaAjustePrecioServicio[];
  totalCurrentMinor: string;
  totalNewMinor: string;
}

export function previsualizarAjusteServicios(
  sesion: Sesion,
  input: {
    categoryId?: string;
    branchId?: string;
    adjustment: AjustePrecio;
    rounding: ModoRedondeo;
  },
) {
  return pedir<VistaPreviaAjusteServicios>(sesion, "/v1/catalog/price-updates/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function aplicarAjusteServicios(
  sesion: Sesion,
  input: {
    categoryId?: string;
    branchId?: string;
    adjustment: AjustePrecio;
    rounding: ModoRedondeo;
  },
) {
  return pedir<{ updated: number }>(sesion, "/v1/catalog/price-updates/apply", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface FilaAjustePrecioProducto {
  productId: string;
  productName: string;
  categoryName: string | null;
  currentAmountMinor: string;
  newAmountMinor: string;
}

export interface VistaPreviaAjusteProductos {
  rows: FilaAjustePrecioProducto[];
  totalCurrentMinor: string;
  totalNewMinor: string;
}

export function previsualizarAjusteProductos(
  sesion: Sesion,
  input: { categoryId?: string; adjustment: AjustePrecio; rounding: ModoRedondeo },
) {
  return pedir<VistaPreviaAjusteProductos>(sesion, "/v1/inventory/price-updates/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function aplicarAjusteProductos(
  sesion: Sesion,
  input: { categoryId?: string; adjustment: AjustePrecio; rounding: ModoRedondeo },
) {
  return pedir<{ updated: number }>(sesion, "/v1/inventory/price-updates/apply", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------- paquetes / protocolos (CAT-03)

export interface PaqueteItem {
  serviceId?: string;
  productId?: string;
  quantity: number;
  unitPrice?: string;
}

export interface PaqueteFila {
  id: string;
  code: string;
  name: string;
  validFrom: string;
  validTo: string | null;
  active: boolean;
  itemsCount: number;
  price: { amountMinor: string; currency: string };
}

export interface PaqueteItemDetalle {
  id: string;
  type: "service" | "product";
  conceptId: string;
  conceptName: string | null;
  quantity: number;
  unitPrice: { amountMinor: string; currency: string };
}

export interface PaqueteDetalle {
  id: string;
  code: string;
  name: string;
  validFrom: string;
  validTo: string | null;
  active: boolean;
  detail: string | null;
  price: { amountMinor: string; currency: string };
  items: PaqueteItemDetalle[];
}

export function paquetes(sesion: Sesion) {
  return pedir<{ packages: PaqueteFila[] }>(sesion, "/v1/catalog/packages");
}

export function paquete(sesion: Sesion, id: string) {
  return pedir<PaqueteDetalle>(sesion, `/v1/catalog/packages/${id}`);
}

export function crearPaquete(
  sesion: Sesion,
  input: {
    code: string;
    name: string;
    price: string;
    validFrom?: string;
    validTo?: string;
    detail?: string;
    items: PaqueteItem[];
  },
) {
  return pedir<{ packageId: string }>(sesion, "/v1/catalog/packages", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function editarPaquete(
  sesion: Sesion,
  id: string,
  input: {
    name: string;
    price: string;
    validFrom?: string;
    validTo?: string;
    detail?: string;
    items: PaqueteItem[];
  },
) {
  return pedir<{ id: string }>(sesion, `/v1/catalog/packages/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------- pacientes

export interface Branch {
  id: string;
  name: string;
  legal_name: string;
  active: boolean;
}

export interface Paciente {
  id: string;
  full_name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  created_at: string;
}

export interface FichaPaciente extends Paciente {
  tags: { id: string; name: string; color: string; clinical: boolean }[];
  consents: { kind: string; granted: boolean; source: string }[];
}

export function buscarPacientes(sesion: Sesion, consulta: string) {
  return pedir<{ patients: Paciente[] }>(
    sesion,
    `/v1/crm/patients?q=${encodeURIComponent(consulta)}&limit=25`,
  );
}

export function crearPaciente(
  sesion: Sesion,
  input: { fullName: string; document?: string; phone?: string; email?: string },
) {
  return pedir<{
    patientId: string;
    duplicates: { id: string; motivo: string; confianza: string }[];
  }>(sesion, "/v1/crm/patients", { method: "POST", body: JSON.stringify(input) });
}

export function fichaPaciente(sesion: Sesion, id: string) {
  return pedir<FichaPaciente>(sesion, `/v1/crm/patients/${id}`);
}

export function cuentaPaciente(sesion: Sesion, id: string) {
  return pedir<{
    balanceMinor: string;
    movements: { kind: string; debitMinor: string; creditMinor: string; occurred_at: string }[];
  }>(sesion, `/v1/finance/patients/${id}/account`);
}

export function ventasDelPaciente(sesion: Sesion, id: string) {
  return pedir<{
    sales: { id: string; total_minor: string; status: string; converted_at: string }[];
  }>(sesion, `/v1/sales/patients/${id}/sales`);
}

export interface LineaDeTiempo {
  events: { kind: string; occurredAt: string; summary: string }[];
}

/** Línea de tiempo unificada del cliente (CLI-09): paginada en el servidor. */
export function lineaDeTiempoDelPaciente(sesion: Sesion, id: string, offset = 0, limit = 10) {
  return pedir<LineaDeTiempo>(
    sesion,
    `/v1/crm/patients/${id}/timeline?limit=${limit}&offset=${offset}`,
  );
}

/** Texto legible del tipo de evento de la línea de tiempo. */
export function textoTipoEventoTimeline(kind: string): string {
  switch (kind) {
    case "turno":
      return "Turno";
    case "venta":
      return "Venta";
    case "pago":
      return "Pago";
    case "comunicacion":
      return "Comunicación";
    case "documento":
      return "Documento";
    case "acceso":
      return "Acceso al portal";
    default:
      return kind;
  }
}

/** Texto legible del estado del cliente. */
export function textoEstadoPaciente(status: string): string {
  const mapa: Record<string, string> = {
    active: "Activo",
    inactive: "Inactivo",
    deceased: "Fallecido",
    legal: "En legales",
    do_not_contact: "No contactar",
    dissatisfied: "Disconforme",
  };
  return mapa[status] ?? status;
}
