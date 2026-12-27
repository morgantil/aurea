/**
 * Dominio de identidad: política de contraseñas, permisos con alcance y reglas de rol.
 *
 * Ninguna de estas funciones toca la base ni depende de una librería de criptografía:
 * las decisiones se pueden probar en milisegundos.
 */
import { DomainError } from "@aurea/kernel";

// ---------------------------------------------------------------- contraseñas

export const PASSWORD_MIN_LENGTH = 12;

/**
 * Contraseñas filtradas de ejemplo. En producción se consulta un servicio (k-anonimato);
 * acá alcanza con una lista local para que la regla exista y se pruebe.
 */
const BREACHED = new Set([
  "password1234",
  "contraseña123",
  "123456789012",
  "qwertyuiop12",
  "administrador1",
  "aurea1234567",
]);

export interface PasswordPolicyResult {
  ok: boolean;
  reasons: string[];
}

/**
 * Política por longitud y no por composición: exigir símbolos produce contraseñas peores.
 * Se rechazan las filtradas conocidas y las que repiten el correo.
 */
export function checkPassword(password: string, email?: string): PasswordPolicyResult {
  const reasons: string[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) {
    reasons.push(`debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`);
  }
  if (BREACHED.has(password.toLowerCase())) {
    reasons.push("está en la lista de contraseñas filtradas");
  }
  if (email && password.toLowerCase().includes(email.split("@")[0]!.toLowerCase())) {
    reasons.push("no puede contener el correo");
  }
  if (/^(.)\1+$/.test(password)) {
    reasons.push("no puede ser un solo carácter repetido");
  }

  return { ok: reasons.length === 0, reasons };
}

export function assertPassword(password: string, email?: string): void {
  const result = checkPassword(password, email);
  if (!result.ok) {
    throw new DomainError("VALIDATION_FAILED", "la contraseña no cumple la política", {
      reasons: result.reasons,
    });
  }
}

// ---------------------------------------------------------------- permisos

export const SCOPES = ["self", "cartera", "branch", "branches", "tenant"] as const;
export type Scope = (typeof SCOPES)[number];

export interface PermissionGrant {
  permission: string;
  scope: Scope;
  branchId?: string;
  needsReauth?: boolean;
}

export type Decision =
  | { allowed: true; scope: Scope; needsReauth: boolean }
  | { allowed: false; reason: string };

/**
 * Decide si un usuario puede ejecutar una acción sobre un recurso.
 *
 * Regla de oro: si el permiso no está, se niega. No hay "permitido por defecto" en ninguna parte.
 */
export function authorize(input: {
  grants: PermissionGrant[];
  permission: string;
  /** Sucursal del recurso que se quiere tocar. */
  resourceBranchId?: string | undefined;
  /** Sucursal activa de la sesión. */
  sessionBranchId?: string | undefined;
}): Decision {
  const { grants, permission, resourceBranchId, sessionBranchId } = input;
  const matching = grants.filter((grant) => grant.permission === permission);

  if (matching.length === 0) {
    return { allowed: false, reason: "sin permiso" };
  }

  // alcance de negocio: todo
  const tenantWide = matching.find((grant) => grant.scope === "tenant");
  if (tenantWide) {
    return { allowed: true, scope: "tenant", needsReauth: tenantWide.needsReauth ?? false };
  }

  // alcance por sucursales asignadas
  const branchGrants = matching.filter((grant) => grant.scope === "branch");
  if (branchGrants.length > 0) {
    const target = resourceBranchId ?? sessionBranchId;
    if (!target) {
      return { allowed: false, reason: "no se indicó la sucursal del recurso" };
    }
    const match = branchGrants.find((grant) => grant.branchId === target);
    if (match) {
      return { allowed: true, scope: "branch", needsReauth: match.needsReauth ?? false };
    }
    return { allowed: false, reason: "el recurso es de otra sucursal" };
  }

  // alcances personales: se resuelven en el repositorio con el alcance devuelto
  const personal = matching.find((grant) => grant.scope === "cartera" || grant.scope === "self");
  if (personal) {
    return { allowed: true, scope: personal.scope, needsReauth: personal.needsReauth ?? false };
  }

  return { allowed: false, reason: "sin alcance aplicable" };
}

/** Catálogo declarado en código: cada módulo declara sus permisos. */
export const PERMISSIONS: Record<
  string,
  { description: string; scope: Scope; sensitive?: boolean }
> = {
  "org.legal_entity.read": { description: "Ver entidades legales", scope: "tenant" },
  "org.legal_entity.write": { description: "Crear y editar entidades legales", scope: "tenant" },
  "org.branch.read": { description: "Ver sucursales", scope: "tenant" },
  "org.branch.write": { description: "Crear y editar sucursales", scope: "tenant" },
  "org.setting.read": { description: "Ver configuración", scope: "tenant" },
  "org.setting.write": { description: "Cambiar configuración", scope: "tenant" },
  "org.holiday.write": { description: "Crear y borrar feriados del negocio", scope: "tenant" },
  "iam.user.read": { description: "Ver usuarios", scope: "tenant" },
  "iam.user.write": { description: "Invitar y editar usuarios", scope: "tenant" },
  "iam.role.write": { description: "Crear y asignar roles", scope: "tenant", sensitive: true },
  "iam.user.offboard": {
    description: "Dar de baja a un usuario: corta su acceso y revoca sus sesiones",
    scope: "tenant",
    sensitive: true,
  },
  "iam.service_credential.write": {
    description: "Crear, listar y revocar credenciales de servicio",
    scope: "tenant",
    sensitive: true,
  },
  "iam.approval.decide": {
    description: "Aprobar o rechazar una acción sensible pedida por otra persona",
    scope: "tenant",
    sensitive: true,
  },
  "finance.cash.close": { description: "Cerrar caja", scope: "branch" },
  "finance.cash.reopen": { description: "Reabrir caja", scope: "branch", sensitive: true },
  "finance.payment.reverse": { description: "Anular un cobro", scope: "branch", sensitive: true },
  "finance.payment.refund": {
    description: "Reembolsar, total o parcialmente, un cobro",
    scope: "branch",
    sensitive: true,
  },
  "payments.refund.write": {
    description: "Reembolsar, total o parcialmente, un pago online",
    scope: "branch",
    sensitive: true,
  },
  "payments.credential.write": {
    description: "Configurar la credencial de la pasarela de pagos del negocio",
    scope: "tenant",
    sensitive: true,
  },
  "payments.deposit_policy.write": {
    description: "Configurar la seña requerida al reservar un turno",
    scope: "tenant",
    sensitive: true,
  },
  "sales.quote.create": { description: "Crear presupuestos", scope: "cartera" },
  "sales.quote.convert": { description: "Convertir presupuesto en venta", scope: "cartera" },
  "sales.sale.cancel": { description: "Anular una venta", scope: "cartera", sensitive: true },
  "sales.sale.return": {
    description: "Registrar una devolución total o parcial de una venta",
    scope: "cartera",
    sensitive: true,
  },
  "sales.discount.override": {
    description: "Aplicar descuentos por encima del tope, y autorizar presupuestos pendientes",
    scope: "tenant",
    sensitive: true,
  },
  "sales.discount.policy.write": {
    description: "Configurar el tope de descuento del negocio",
    scope: "tenant",
    sensitive: true,
  },
  "reporting.export": { description: "Exportar reportes", scope: "tenant", sensitive: true },

  // ---- ampliación 2026-11-29: permiso fino por acción (antes solo existía en iam) ----
  "crm.patient.write": { description: "Crear y editar pacientes", scope: "cartera" },
  "crm.tag.write": { description: "Crear etiquetas de pacientes", scope: "tenant" },
  "crm.consent_document.write": {
    description: "Publicar una versión de un consentimiento para firmar",
    scope: "tenant",
  },

  "scheduling.professional.write": {
    description: "Crear y editar profesionales",
    scope: "tenant",
  },
  "scheduling.appointment.write": {
    description: "Agendar, cambiar estado y reprogramar turnos",
    scope: "cartera",
  },
  "scheduling.hours.write": {
    description: "Configurar el horario de atención de una sucursal",
    scope: "tenant",
  },
  "scheduling.block.write": {
    description: "Crear bloqueos y feriados de agenda",
    scope: "tenant",
  },
  "scheduling.overbook": {
    description: "Agendar sobre un bloqueo, feriado o fuera de horario",
    scope: "tenant",
    sensitive: true,
  },
  "scheduling.service_override": {
    description: "Agendar un servicio no habilitado para el profesional",
    scope: "tenant",
    sensitive: true,
  },
  "scheduling.resource.write": {
    description: "Crear recursos de agenda (salas, camillas, equipos)",
    scope: "tenant",
  },
  "scheduling.checkin.write": {
    description: "Registrar, llamar y cerrar un check-in de sala de espera",
    scope: "tenant",
  },
  "scheduling.cancellation_policy.write": {
    description: "Configurar plazo mínimo y penalidad de cancelación",
    scope: "tenant",
  },
  "finance.charge.write": {
    description: "Cargar una venta a la cuenta corriente",
    scope: "tenant",
  },
  "finance.payment.write": { description: "Registrar un cobro", scope: "branch" },
  "finance.payment_method.write": {
    description: "Configurar el costo financiero y la disponibilidad de un medio de pago",
    scope: "tenant",
  },
  "finance.payment_method.read": {
    description: "Ver la configuración de los medios de pago",
    scope: "tenant",
  },
  "finance.cash.open": { description: "Abrir un turno de caja", scope: "branch" },
  "finance.fiscal_invoice.write": {
    description: "Emitir el comprobante fiscal de una venta",
    scope: "branch",
  },
  "finance.fiscal_invoice.read": {
    description: "Ver los comprobantes fiscales emitidos",
    scope: "tenant",
  },

  "records.template.write": {
    description: "Crear plantillas de ficha clínica",
    scope: "tenant",
  },
  "records.record.write": {
    description: "Crear y editar el borrador de una ficha",
    scope: "cartera",
  },
  "records.record.sign": {
    description: "Firmar una ficha clínica",
    scope: "cartera",
    sensitive: true,
  },
  "records.record.amend": {
    description: "Enmendar una ficha ya firmada",
    scope: "cartera",
    sensitive: true,
  },

  "documents.document.write": { description: "Subir un archivo", scope: "cartera" },
  "documents.document.delete": {
    description: "Borrar un archivo",
    scope: "cartera",
    sensitive: true,
  },

  "comms.template.write": { description: "Crear plantillas de mensaje", scope: "tenant" },
  "comms.message.send": {
    description: "Enviar un mensaje o recordatorio",
    scope: "cartera",
  },
  "comms.automation_rule.write": {
    description: "Configurar automatizaciones por evento",
    scope: "tenant",
  },

  "catalog.service.write": { description: "Crear y editar servicios", scope: "tenant" },
  "catalog.category.write": { description: "Crear categorías del catálogo", scope: "tenant" },
  "catalog.price.write": {
    description: "Cambiar precios de servicios",
    scope: "tenant",
    sensitive: true,
  },
  "catalog.package.write": { description: "Crear paquetes", scope: "tenant" },

  "retention.policy.write": {
    description: "Cambiar políticas de retención",
    scope: "tenant",
    sensitive: true,
  },
  "retention.hold.write": {
    description: "Bloquear o liberar el borrado de un paciente",
    scope: "tenant",
    sensitive: true,
  },
  "retention.anonymize": {
    description: "Anonimizar los datos de un paciente",
    scope: "tenant",
    sensitive: true,
  },

  "staff.rule.write": { description: "Crear reglas de comisión", scope: "tenant" },
  "staff.commission.accrue": {
    description: "Forzar el devengo de una comisión",
    scope: "tenant",
  },
  "staff.settlement.settle": {
    description: "Emitir una liquidación de comisiones",
    scope: "tenant",
  },
  "staff.settlement.pay": {
    description: "Pagar una liquidación de comisiones",
    scope: "tenant",
    sensitive: true,
  },
  "staff.referral.write": {
    description: "Asignar el derivador de un turno",
    scope: "tenant",
  },
  "staff.category.write": {
    description: "Fijar la categoría profesional de alguien",
    scope: "tenant",
  },
  "staff.fee_rate.write": {
    description: "Crear una tarifa de honorario por categoría",
    scope: "tenant",
  },
  "staff.commission.reverse": {
    description: "Revertir una comisión devengada",
    scope: "tenant",
    sensitive: true,
  },
  "staff.commission.read": {
    description: "Ver el reporte de comisiones",
    scope: "tenant",
    sensitive: true,
  },
  "staff.target.write": {
    description: "Fijar el objetivo comercial de un profesional",
    scope: "tenant",
  },
  "staff.target.read": {
    description: "Ver el avance de un objetivo comercial",
    scope: "tenant",
    sensitive: true,
  },
  "reports.read": {
    description: "Ver los reportes del negocio",
    scope: "tenant",
    sensitive: true,
  },

  "billing.subscription.write": {
    description: "Suscribir o cambiar el plan del negocio",
    scope: "tenant",
    sensitive: true,
  },
  "billing.invoice.write": {
    description: "Emitir una factura",
    scope: "tenant",
    sensitive: true,
  },

  "inventory.product.write": { description: "Crear y editar productos", scope: "tenant" },
  "inventory.supplier.write": { description: "Crear y editar proveedores", scope: "tenant" },
  "inventory.movement.write": {
    description: "Registrar movimientos de stock",
    scope: "tenant",
  },
  "inventory.consumption.write": {
    description: "Configurar el consumo de insumos por tratamiento",
    scope: "tenant",
  },
  "inventory.consume": {
    description: "Descontar insumos de un turno atendido",
    scope: "tenant",
  },
  "inventory.lot.consume.override": {
    description: "Autorizar el consumo de un lote vencido",
    scope: "tenant",
    sensitive: true,
  },

  "integrations.connection.write": {
    description: "Conectar o desconectar un proveedor externo",
    scope: "tenant",
    sensitive: true,
  },
  "integrations.connection.read": {
    description: "Ver las conexiones a proveedores externos y su historial de sincronización",
    scope: "tenant",
    sensitive: true,
  },
  "integrations.operate": {
    description: "Ejecutar una operación contra un proveedor externo",
    scope: "tenant",
  },
  "integrations.webhook.write": {
    description: "Crear y desactivar suscripciones a webhooks salientes",
    scope: "tenant",
    sensitive: true,
  },
  "integrations.webhook.read": {
    description: "Ver suscripciones a webhooks salientes y su historial de entregas",
    scope: "tenant",
    sensitive: true,
  },
  "integrations.import.write": {
    description: "Previsualizar y aplicar una importación de clientes desde archivo",
    scope: "tenant",
    sensitive: true,
  },

  "engagement.segment.read": { description: "Ver segmentos de clientes", scope: "cartera" },
  "engagement.segment.write": {
    description: "Crear, editar y copiar segmentos de clientes",
    scope: "cartera",
  },
  "engagement.follow_up.read": {
    description: "Ver seguimientos y alertas de clientes",
    scope: "cartera",
  },
  "engagement.follow_up.write": {
    description: "Registrar y cerrar seguimientos de clientes",
    scope: "cartera",
  },
  "engagement.campaign.read": { description: "Ver campañas y sus métricas", scope: "cartera" },
  "engagement.campaign.write": { description: "Crear y enviar campañas", scope: "cartera" },
  "engagement.loyalty.read": {
    description: "Ver reglas, saldo e historial de puntos de fidelización",
    scope: "cartera",
  },
  "engagement.loyalty.write": {
    description: "Crear reglas y aplicarlas (acumular o canjear puntos)",
    scope: "cartera",
  },
  "engagement.membership.read": {
    description: "Ver niveles de membresía y el historial de cambios",
    scope: "cartera",
  },
  "engagement.membership.write": {
    description: "Crear niveles de membresía y recalcularlos",
    scope: "cartera",
  },
  "engagement.survey.read": {
    description: "Ver encuestas de satisfacción y sus resultados agregados",
    scope: "cartera",
  },
  "engagement.survey.write": {
    description: "Registrar la respuesta de una encuesta de satisfacción",
    scope: "cartera",
  },
  "engagement.dashboard.read": {
    description: "Ver el tablero de retención (recurrencia, cohortes, clientes en riesgo)",
    scope: "cartera",
  },

  "plans.catalog.read": { description: "Ver el catálogo de planes prepagos", scope: "tenant" },
  "plans.catalog.write": {
    description: "Crear y editar planes del catálogo",
    scope: "tenant",
  },
  "plans.plan.read": {
    description: "Ver los planes emitidos a un cliente y sus movimientos",
    scope: "cartera",
  },
  "plans.plan.write": {
    description: "Emitir un plan a un cliente y consumir una sesión",
    scope: "cartera",
  },
  "plans.consumption.override": {
    description: "Consumir una sesión sin saldo, generando deuda en la cuenta corriente",
    scope: "cartera",
    sensitive: true,
  },
  "plans.consumption.reverse": {
    description: "Revertir el consumo de una sesión de un plan",
    scope: "cartera",
    sensitive: true,
  },

  "audit.event.write": {
    description: "Registrar un evento de auditoría manual",
    scope: "tenant",
  },
  "audit.support.manage": {
    description: "Abrir o cerrar una sesión de soporte",
    scope: "tenant",
    sensitive: true,
  },
  "audit.quota.write": { description: "Cambiar o consumir una cuota", scope: "tenant" },

  "portal.token.write": {
    description: "Emitir o anular el enlace del portal de un paciente",
    scope: "cartera",
  },
  "copilot.ask": { description: "Preguntarle al copiloto", scope: "cartera" },

  // ---- ampliación 2026-11-30: permiso fino en lectura, solo para datos sensibles ----
  // deliberadamente acotado: catálogos y operación del día a día (servicios, agenda, stock,
  // plantillas, plan de precios) siguen abiertos a cualquier sesión válida. Esto protege
  // específicamente ficha clínica, archivos, cuentas, auditoría, retención y facturación.
  "crm.patient.read": { description: "Ver pacientes", scope: "cartera" },
  "records.record.read": {
    description: "Ver una ficha clínica",
    scope: "cartera",
    sensitive: true,
  },
  "documents.document.read": { description: "Ver y descargar archivos", scope: "cartera" },
  "finance.account.read": {
    description: "Ver la cuenta corriente de un paciente",
    scope: "cartera",
  },
  "finance.cash.read": { description: "Ver el estado de una caja", scope: "branch" },
  "finance.invariants.read": {
    description: "Verificar que los saldos cierran",
    scope: "tenant",
    sensitive: true,
  },
  "audit.read": { description: "Ver la bitácora de auditoría", scope: "tenant", sensitive: true },
  "retention.read": {
    description: "Ver políticas, vencimientos y bloqueos de retención",
    scope: "tenant",
    sensitive: true,
  },
  "retention.export": {
    description: "Exportar los datos de un paciente",
    scope: "tenant",
    sensitive: true,
  },
  "billing.subscription.read": {
    description: "Ver la suscripción, el uso y las facturas del negocio",
    scope: "tenant",
    sensitive: true,
  },
  "hr.time_entry.write": {
    description: "Fichar entrada y salida de un profesional",
    scope: "tenant",
  },
  "hr.time_entry.correct": {
    description: "Corregir un fichaje ya cargado",
    scope: "tenant",
  },
  "hr.performance_review.write": {
    description: "Registrar la evaluación de desempeño de un profesional",
    scope: "tenant",
    sensitive: true,
  },
  "hr.performance_review.read": {
    description: "Ver las evaluaciones de desempeño de un profesional",
    scope: "tenant",
    sensitive: true,
  },
};

/**
 * Roles del sistema que se siembran al dar de alta el primer usuario de un negocio, junto con
 * `admin` (que ya se arma aparte, con todo el catálogo). Un negocio puede editarlos o crear los
 * suyos — esto es el punto de partida, no un techo.
 */
export const DEFAULT_ROLES: Record<string, { name: string; permissions: string[] }> = {
  recepcion: {
    name: "Recepción",
    permissions: [
      "crm.patient.write",
      "crm.patient.read",
      "scheduling.appointment.write",
      "scheduling.checkin.write",
      "sales.quote.create",
      "sales.quote.convert",
      "finance.charge.write",
      "finance.payment.write",
      "finance.cash.open",
      "finance.cash.close",
      "finance.account.read",
      "finance.cash.read",
      "comms.message.send",
      "portal.token.write",
      "documents.document.write",
      "documents.document.read",
      "copilot.ask",
      "hr.time_entry.write",
    ],
  },
  profesional: {
    name: "Profesional",
    permissions: [
      "crm.patient.read",
      "scheduling.appointment.write",
      "records.record.write",
      "records.record.read",
      "records.record.sign",
      "records.record.amend",
      "inventory.consume",
      "documents.document.write",
      "documents.document.read",
      "copilot.ask",
      "hr.time_entry.write",
    ],
  },
};

export function isKnownPermission(permission: string): boolean {
  return Object.hasOwn(PERMISSIONS, permission);
}

export function assertKnownPermission(permission: string): void {
  if (!isKnownPermission(permission)) {
    throw new DomainError("VALIDATION_FAILED", `permiso desconocido: ${permission}`, {
      permission,
    });
  }
}

// --------------------------------------------- TOTP obligatorio para roles administrativos

/** Mismo criterio que ya usa `assertNotLastAdminForTenant`: "administrativo" es admin u owner. */
export const ADMINISTRATIVE_ROLE_KEYS = ["admin", "owner"] as const;

export const TOTP_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // ADR-015: 7 días de margen

/**
 * IAM-03 pide TOTP obligatorio para roles administrativos (ADR-015, 2026-12-08): se fuerza en
 * el próximo login, con un período de gracia. Mientras el margen no venza, el administrador
 * sigue entrando con normalidad (solo con un aviso); vencido, cualquier ruta que no sea
 * inscribirse queda bloqueada.
 *
 * `graceUntil === null` significa que a este usuario nunca se le marcó el margen (nunca tuvo un
 * rol administrativo, o ya tenía TOTP confirmado cuando se le asignó uno) — no hay nada que
 * exigir.
 */
export function totpEnrollmentOverdue(input: {
  confirmed: boolean;
  graceUntil: string | null;
  now?: Date;
}): boolean {
  if (input.confirmed || !input.graceUntil) return false;
  const ahora = input.now ?? new Date();
  return ahora > new Date(input.graceUntil);
}

// ---------------------------------------------------------------- último administrador

/**
 * Un negocio sin administrador queda sin quien lo gobierne.
 * Desactivar o degradar al último admin es un error, no una advertencia.
 */
export function assertNotLastAdmin(input: {
  adminCount: number;
  targetIsAdmin: boolean;
  nextIsAdmin: boolean;
}): void {
  const { adminCount, targetIsAdmin, nextIsAdmin } = input;
  if (targetIsAdmin && !nextIsAdmin && adminCount <= 1) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "no se puede degradar al último administrador del negocio",
      { adminCount },
    );
  }
}
