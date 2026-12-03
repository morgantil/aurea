/**
 * Cliente del portal del paciente.
 *
 * No usa sesión: el enlace con token es la credencial. Se guarda en el almacenamiento de sesión
 * para no repetirlo en la barra de direcciones al navegar.
 */
const CLAVE = "aurea.portal";

export interface TurnoPortal {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  service: string;
  professional: string;
  branch: string;
}

export interface PortalDatos {
  patient: { id: string; full_name: string; email: string | null; phone: string | null };
  branches: { id: string; name: string }[];
  services: {
    id: string;
    name: string;
    duration_minutes: number;
    amountMinor: string;
    currency: string;
  }[];
  professionals: { id: string; name: string; branchId: string }[];
}

export function guardarToken(token: string): void {
  sessionStorage.setItem(CLAVE, token);
}

export function leerToken(): string | null {
  return sessionStorage.getItem(CLAVE);
}

async function pedir<T>(token: string, ruta: string, init: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(`/api${ruta}`, {
    ...init,
    headers: {
      ...(init.body ? { "content-type": "application/json" } : {}),
      authorization: `Bearer ${token}`,
    },
  });
  if (!respuesta.ok) {
    const problema = (await respuesta.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(problema?.detail ?? "No pudimos completar la operación.");
  }
  return (await respuesta.json()) as T;
}

export function setup(token: string) {
  return pedir<PortalDatos>(token, "/v1/portal/setup");
}

export function perfil(token: string) {
  return pedir<{ patient: { full_name: string }; balanceMinor: string }>(token, "/v1/portal/me");
}

export function turnos(token: string) {
  return pedir<{ upcoming: TurnoPortal[]; past: TurnoPortal[] }>(token, "/v1/portal/appointments");
}

export function reservar(
  token: string,
  input: { branchId: string; serviceId: string; professionalId: string; startsAt: string },
) {
  return pedir<{ appointmentId: string; startsAt: string }>(token, "/v1/portal/appointments", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function cancelar(token: string, appointmentId: string, reason: string) {
  return pedir<{ appointmentId: string; status: string }>(
    token,
    `/v1/portal/appointments/${appointmentId}/cancel`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export function reprogramar(token: string, appointmentId: string, startsAt: string) {
  return pedir<{ appointmentId: string; startsAt: string; endsAt: string }>(
    token,
    `/v1/portal/appointments/${appointmentId}/reschedule`,
    { method: "POST", body: JSON.stringify({ startsAt }) },
  );
}

export interface ConsentDocumentoResumen {
  id: string;
  kind: string;
  version_number: number;
  title: string;
  signed_by_me: boolean;
}

export interface ConsentDocumentoDetalle {
  id: string;
  versionNumber: number;
  title: string;
  body: string;
  signedByMe: boolean;
}

export function consentimientosVigentes(token: string) {
  return pedir<{ consentDocuments: ConsentDocumentoResumen[] }>(
    token,
    "/v1/portal/consent-documents",
  );
}

export function consentimiento(token: string, kind: string) {
  return pedir<ConsentDocumentoDetalle>(token, `/v1/portal/consent-documents/${kind}`);
}

export function firmarConsentimiento(token: string, kind: string) {
  return pedir<{ signatureId: string; consentDocumentId: string; signedAt: string }>(
    token,
    `/v1/portal/consent-documents/${kind}/sign`,
    { method: "POST" },
  );
}

export interface DocumentoPortal {
  id: string;
  filename: string;
  doc_type: string | null;
  created_at: string;
}

export function misDocumentos(token: string) {
  return pedir<{ documents: DocumentoPortal[] }>(token, "/v1/portal/documents");
}

export function enlaceDocumento(token: string, documentId: string) {
  return pedir<{ url: string; filename: string }>(token, `/v1/portal/documents/${documentId}`);
}

export interface FotoPortal {
  id: string;
  doc_type: string;
  created_at: string;
}

export function misFotos(token: string) {
  return pedir<{ photos: FotoPortal[] }>(token, "/v1/portal/photos");
}

export type PreferenciaKind = "transactional" | "marketing" | "clinical" | "whatsapp" | "email";

export interface Preferencia {
  kind: PreferenciaKind;
  granted: boolean;
  source: string;
}

export function misPreferencias(token: string) {
  return pedir<{ consents: Preferencia[] }>(token, "/v1/portal/consents");
}

export function actualizarPreferencia(token: string, kind: PreferenciaKind, granted: boolean) {
  return pedir<{ kind: string; granted: boolean }>(token, "/v1/portal/consents", {
    method: "POST",
    body: JSON.stringify({ kind, granted }),
  });
}

export function textoEstado(status: string): string {
  const mapa: Record<string, string> = {
    scheduled: "Agendado",
    confirmed: "Confirmado",
    in_room: "En sala",
    attended: "Atendido",
    no_show: "No asistió",
    cancelled: "Cancelado",
    rescheduled: "Reprogramado",
  };
  return mapa[status] ?? status;
}
