/**
 * Dominio de integraciones.
 *
 * Catálogo cerrado de proveedores, con los datos que cada uno necesita. Los secretos **no** viajan
 * ni se guardan en la base: se referencia un nombre y el valor vive en el gestor de secretos.
 */
import { DomainError } from "@aurea/kernel";

export type ProviderKind = "calendar" | "payments" | "messaging" | "fiscal";

export interface ProviderSpec {
  kind: ProviderKind;
  /** Campos de configuración no secretos. */
  requiredConfig: string[];
}

export const PROVIDERS: Record<string, ProviderSpec> = {
  google_calendar: { kind: "calendar", requiredConfig: ["calendarId"] },
  outlook_calendar: { kind: "calendar", requiredConfig: ["mailbox"] },
  mercadopago: { kind: "payments", requiredConfig: ["accountId"] },
  stripe: { kind: "payments", requiredConfig: ["accountId"] },
  whatsapp_business: { kind: "messaging", requiredConfig: ["phoneNumberId"] },
  afip: { kind: "fiscal", requiredConfig: ["cuit", "puntoVenta"] },
};

export function providerSpec(provider: string): ProviderSpec {
  const spec = PROVIDERS[provider];
  if (!spec) {
    throw new DomainError("NOT_FOUND", "proveedor desconocido", { provider });
  }
  return spec;
}

/** Valida que estén los datos de configuración y que haya referencia a un secreto. */
export function assertConnectable(
  provider: string,
  config: Record<string, string>,
  credentialsRef?: string,
): void {
  const spec = providerSpec(provider);
  const faltantes = spec.requiredConfig.filter((campo) => {
    const valor = config[campo];
    return valor === undefined || String(valor).trim() === "";
  });
  if (faltantes.length > 0) {
    throw new DomainError("VALIDATION_FAILED", "faltan datos de configuración del proveedor", {
      provider,
      faltantes,
    });
  }
  if (!credentialsRef?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la conexión necesita una referencia al secreto", {
      provider,
    });
  }
  // un secreto pegado en la configuración es un error grave: se rechaza
  const sospechosos = Object.keys(config).filter((clave) =>
    /(secret|token|password|clave|api_?key)/i.test(clave),
  );
  if (sospechosos.length > 0) {
    throw new DomainError("VALIDATION_FAILED", "no se guardan secretos en la configuración", {
      campos: sospechosos,
    });
  }
}

/** Un webhook sin firma válida se registra y se descarta. */
export function assertSignature(ok: boolean, provider: string): void {
  if (!ok) {
    throw new DomainError("UNAUTHENTICATED", "firma del webhook inválida", { provider });
  }
}

export interface CalendarEvent {
  title: string;
  startsAt: string;
  endsAt: string;
  description: string;
  location: string;
}

/** Arma el evento de calendario desde un turno. */
export function toCalendarEvent(appointment: {
  patientName: string;
  serviceName: string;
  professionalName: string;
  branchName: string;
  startsAt: string;
  endsAt: string;
}): CalendarEvent {
  return {
    title: `${appointment.patientName} — ${appointment.serviceName}`,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    // la descripción no lleva datos clínicos: el calendario es un sistema externo
    description: `Profesional: ${appointment.professionalName}`,
    location: appointment.branchName,
  };
}

/**
 * Estados de una operación externa. Un fallo del proveedor **no** debe romper la operación del
 * negocio: se registra y se reintenta.
 */
export type ExternalOutcome =
  | { ok: true; reference: string }
  | { ok: false; retryable: boolean; reason: string };

export function isRetryable(message: string): boolean {
  if (/401|403|invalid credentials|unauthorized/i.test(message)) return false;
  if (/invalid|malformed|no existe/i.test(message)) return false;
  return true;
}

export function backoffMs(attempt: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, attempt - 1), 3_600_000);
}

/**
 * ¿Se puede desconectar? Sí, siempre: el negocio no queda rehén del proveedor.
 * Lo que se conserva es el registro de que estuvo conectado.
 */
export function canDisconnect(status: string): boolean {
  return status !== "disconnected";
}
