/**
 * Cliente de fichas clínicas.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface CampoPlantilla {
  key: string;
  label: string;
  type: "text" | "number" | "boolean" | "date" | "select";
  required: boolean;
  options?: string[];
}

export interface Plantilla {
  id: string;
  code: string;
  name: string;
  specialty: string | null;
  fields: { fields: CampoPlantilla[] };
}

export interface FichaResumen {
  id: string;
  status: string;
  signed_at: string | null;
  version_number: number;
  template_name: string;
  created_at: string;
}

export interface Ficha extends Omit<FichaResumen, "template_name"> {
  template_id: string;
  template_name?: string;
  content: Record<string, unknown>;
  signed_by: string | null;
  breakGlass: boolean;
}

export function plantillas(sesion: Sesion) {
  return pedir<{ templates: Plantilla[] }>(sesion, "/v1/records/templates");
}

export function fichasDelPaciente(sesion: Sesion, patientId: string) {
  return pedir<{ records: FichaResumen[] }>(sesion, `/v1/records/patients/${patientId}/records`);
}

export function abrirFicha(sesion: Sesion, recordId: string) {
  return pedir<Ficha>(sesion, `/v1/records/${recordId}?sameBranch=true`);
}

export function crearFicha(
  sesion: Sesion,
  input: {
    patientId: string;
    branchId: string;
    templateId: string;
    professionalId: string;
    content: Record<string, unknown>;
  },
) {
  return pedir<{ recordId: string }>(sesion, "/v1/records", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function guardarBorrador(
  sesion: Sesion,
  recordId: string,
  content: Record<string, unknown>,
) {
  return pedir<{ recordId: string; versionNumber: number }>(sesion, `/v1/records/${recordId}`, {
    method: "PUT",
    body: JSON.stringify({ content }),
  });
}

export function firmarFicha(sesion: Sesion, recordId: string) {
  return pedir<{ recordId: string; signedAt: string }>(sesion, `/v1/records/${recordId}/sign`, {
    method: "POST",
  });
}

export function enmendarFicha(
  sesion: Sesion,
  recordId: string,
  input: { content: Record<string, unknown>; reason: string },
) {
  return pedir<{ recordId: string; versionNumber: number }>(
    sesion,
    `/v1/records/${recordId}/amend`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function historialFicha(sesion: Sesion, recordId: string) {
  return pedir<{
    versions: { version_number: number; status: string; signed_at: string | null }[];
  }>(sesion, `/v1/records/${recordId}/history`);
}

export function textoEstadoFicha(status: string): string {
  const mapa: Record<string, string> = {
    draft: "Borrador",
    signed: "Firmada",
    amended: "Enmendada",
  };
  return mapa[status] ?? status;
}
