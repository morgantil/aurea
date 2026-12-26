/**
 * Dominio de clientes.
 *
 * Reglas puras: qué es un alta válida, cómo se normaliza un contacto, cómo se detectan duplicados
 * y qué significa que un cliente no quiera ser contactado.
 */
import { DomainError } from "@aurea/kernel";

export const PATIENT_STATUSES = [
  "active",
  "inactive",
  "deceased",
  "legal",
  "do_not_contact",
  "dissatisfied",
] as const;
export type PatientStatus = (typeof PATIENT_STATUSES)[number];

export type ConsentKind = "transactional" | "marketing" | "clinical" | "whatsapp" | "email";

export interface PatientInput {
  fullName: string;
  documentType?: string;
  document?: string;
  birthDate?: string;
  email?: string;
  phone?: string;
  status?: PatientStatus;
}

/**
 * Valida un alta. Solo se exige nombre y apellido; el resto es opcional a propósito: en el mostrador
 * la persona está esperando y cada campo obligatorio de más es un paciente que no se registra.
 */
export function assertPatientInput(input: PatientInput): void {
  const nombre = input.fullName?.trim() ?? "";
  if (nombre.length < 3) {
    throw new DomainError("VALIDATION_FAILED", "el nombre es obligatorio", {});
  }
  if (!nombre.includes(" ")) {
    throw new DomainError("VALIDATION_FAILED", "indicá nombre y apellido", { fullName: nombre });
  }
  if (input.birthDate) {
    const fecha = new Date(input.birthDate);
    if (Number.isNaN(fecha.getTime())) {
      throw new DomainError("VALIDATION_FAILED", "fecha de nacimiento inválida", {
        birthDate: input.birthDate,
      });
    }
    if (fecha > new Date()) {
      throw new DomainError("VALIDATION_FAILED", "la fecha de nacimiento no puede ser futura");
    }
  }
  if (input.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email)) {
    throw new DomainError("VALIDATION_FAILED", "correo inválido", { email: input.email });
  }
}

/** Normaliza un teléfono a dígitos. `+54 9 11 4000-1001` y `1140001001` son el mismo número. */
export function normalizePhone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const digitos = raw.replace(/\D/g, "");
  if (digitos.length < 6) return undefined;
  // se comparan por los últimos 10 dígitos: el prefijo internacional varía
  return digitos.slice(-10);
}

export function normalizeEmail(raw: string | undefined): string | undefined {
  const limpio = raw?.trim().toLowerCase();
  return limpio ? limpio : undefined;
}

export function normalizeDocument(raw: string | undefined): string | undefined {
  const limpio = raw?.replace(/[.\-\s]/g, "");
  return limpio ? limpio : undefined;
}

/** Clave de comparación por nombre: sin acentos, sin mayúsculas, sin dobles espacios. */
export function nameKey(fullName: string): string {
  return fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface CandidateRow {
  id: string;
  fullName: string;
  document?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface DuplicateMatch {
  id: string;
  motivo: "documento" | "telefono" | "correo" | "nombre";
  confianza: "alta" | "media";
}

/**
 * Detecta posibles duplicados. **No bloquea el alta**: devuelve coincidencias para que la persona
 * decida. Bloquear por nombre impide registrar homónimos, y eso pasa todos los días.
 */
export function findDuplicates(
  input: { fullName: string; document?: string; phone?: string; email?: string },
  candidatos: CandidateRow[],
): DuplicateMatch[] {
  const documento = normalizeDocument(input.document);
  const telefono = normalizePhone(input.phone);
  const correo = normalizeEmail(input.email);
  const nombre = nameKey(input.fullName);

  const coincidencias: DuplicateMatch[] = [];

  for (const candidato of candidatos) {
    if (documento && normalizeDocument(candidato.document ?? undefined) === documento) {
      coincidencias.push({ id: candidato.id, motivo: "documento", confianza: "alta" });
      continue;
    }
    if (telefono && normalizePhone(candidato.phone ?? undefined) === telefono) {
      coincidencias.push({ id: candidato.id, motivo: "telefono", confianza: "alta" });
      continue;
    }
    if (correo && normalizeEmail(candidato.email ?? undefined) === correo) {
      coincidencias.push({ id: candidato.id, motivo: "correo", confianza: "media" });
      continue;
    }
    if (nombre && nameKey(candidato.fullName) === nombre) {
      coincidencias.push({ id: candidato.id, motivo: "nombre", confianza: "media" });
    }
  }

  return coincidencias;
}

// ---------------------------------------------------------------- comunicación

export interface ConsentMap {
  [kind: string]: boolean;
}

/**
 * Decide si se puede enviar un mensaje.
 *
 * Regla del producto: sin consentimiento no hay comunicación comercial. La transaccional sí se
 * permite cuando corresponde a una operación en curso, salvo que el cliente haya pedido no ser
 * contactado.
 */
export function canContact(
  status: PatientStatus,
  consents: ConsentMap,
  kind: ConsentKind,
): { allowed: boolean; reason?: string } {
  if (status === "do_not_contact") {
    return { allowed: false, reason: "el cliente pidió no ser contactado" };
  }
  if (kind === "transactional") {
    return { allowed: true };
  }
  if (consents[kind] === true) {
    return { allowed: true };
  }
  return { allowed: false, reason: `sin consentimiento para ${kind}` };
}

/** Estados que permiten agendar un turno nuevo. */
export function canBook(status: PatientStatus): boolean {
  return status === "active" || status === "inactive";
}

/**
 * Valida una fusión de duplicados antes de tocar nada (CLI-04).
 *
 * No se permiten cadenas de alias (fusionar contra o desde un registro que ya es alias de otro):
 * complica deshacer y no agrega nada que fusionar directo contra el original no resuelva ya.
 */
export function assertMergeable(input: {
  primaryId: string;
  secondaryId: string;
  primaryAliasOf: string | null;
  secondaryAliasOf: string | null;
}): void {
  if (input.primaryId === input.secondaryId) {
    throw new DomainError("VALIDATION_FAILED", "no se puede fusionar un cliente consigo mismo");
  }
  if (input.primaryAliasOf) {
    throw new DomainError(
      "CONFLICT",
      "el cliente principal ya es alias de otro: fusioná contra el original",
      { aliasOf: input.primaryAliasOf },
    );
  }
  if (input.secondaryAliasOf) {
    throw new DomainError("CONFLICT", "el cliente secundario ya es un alias", {
      aliasOf: input.secondaryAliasOf,
    });
  }
}

/**
 * Validación de una edición de datos de contacto.
 *
 * Solo se valida lo que llega: editar el teléfono no debe exigir reenviar el nombre.
 */
export interface PatientContactUpdate {
  fullName?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}

export function assertPatientContactUpdate(input: PatientContactUpdate): void {
  if (input.fullName !== undefined) {
    const nombre = input.fullName.trim();
    if (nombre.length < 3 || !nombre.includes(" ")) {
      throw new DomainError("VALIDATION_FAILED", "indicá nombre y apellido", {
        fullName: input.fullName,
      });
    }
  }
  if (input.email !== undefined && input.email !== null && input.email !== "") {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email)) {
      throw new DomainError("VALIDATION_FAILED", "correo inválido", { email: input.email });
    }
  }
  if (input.phone !== undefined && input.phone !== null && input.phone !== "") {
    const digitos = input.phone.replace(/\D/g, "");
    if (digitos.length < 6 || digitos.length > 15) {
      throw new DomainError("VALIDATION_FAILED", "teléfono inválido", { phone: input.phone });
    }
  }
  if (
    input.fullName === undefined &&
    input.email === undefined &&
    input.phone === undefined &&
    input.address === undefined
  ) {
    throw new DomainError("VALIDATION_FAILED", "no hay nada para actualizar");
  }
}
