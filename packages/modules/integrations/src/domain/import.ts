/**
 * Dominio de importación de clientes (INT-04).
 *
 * Pura: parsear y validar no toca la base. Las reglas de cada fila son exactamente las del alta
 * manual de un cliente (`assertPatientInput` de `crm`) — no una definición paralela.
 */
import { DomainError, isDomainError } from "@aurea/kernel";
import { assertPatientInput, type PatientInput } from "@aurea/module-crm";

const COLUMNAS = ["fullName", "document", "email", "phone", "birthDate"] as const;

/**
 * CSV mínimo: separado por comas, con comillas dobles para un campo que contiene una coma o una
 * comilla (`""` escapa una comilla dentro del campo) — lo suficiente para una planilla exportada
 * desde cualquier sistema común, sin traer una librería para esto.
 */
export function parseCsv(text: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let entreComillas = false;

  const cerrarCampo = () => {
    fila.push(campo);
    campo = "";
  };
  const cerrarFila = () => {
    cerrarCampo();
    filas.push(fila);
    fila = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (entreComillas) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else {
          entreComillas = false;
        }
      } else {
        campo += c;
      }
      continue;
    }
    if (c === '"') {
      entreComillas = true;
    } else if (c === ",") {
      cerrarCampo();
    } else if (c === "\n") {
      cerrarFila();
    } else if (c === "\r") {
      // se ignora: \r\n se trata como \n
    } else {
      campo += c;
    }
  }
  if (campo.length > 0 || fila.length > 0) cerrarFila();

  return filas.filter((f) => !(f.length === 1 && f[0] === ""));
}

export interface ImportRowPreview {
  line: number;
  data: Partial<PatientInput>;
  errors: string[];
}

export interface ImportPreview {
  rows: ImportRowPreview[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
}

/** Arma la fila como `PatientInput` según la cabecera, sin importar el orden de las columnas. */
function fromRow(header: string[], valores: string[]): Partial<PatientInput> {
  const dato: Record<string, string> = {};
  header.forEach((columna, indice) => {
    const clave = COLUMNAS.find((c) => c.toLowerCase() === columna.trim().toLowerCase());
    if (clave && valores[indice]?.trim()) {
      dato[clave] = valores[indice].trim();
    }
  });
  return dato as Partial<PatientInput>;
}

/**
 * Previsualiza (y valida) un CSV completo de clientes, sin escribir nada. Cada fila usa
 * exactamente la misma validación que el alta manual (`assertPatientInput`).
 */
export function buildImportPreview(csvText: string): ImportPreview {
  const filas = parseCsv(csvText);
  if (filas.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "el archivo está vacío");
  }

  const [header, ...resto] = filas;
  if (!header) {
    throw new DomainError("VALIDATION_FAILED", "el archivo está vacío");
  }

  const rows: ImportRowPreview[] = resto.map((valores, indice) => {
    const data = fromRow(header, valores);
    const errors: string[] = [];
    try {
      assertPatientInput(data as PatientInput);
    } catch (error) {
      errors.push(isDomainError(error) ? error.message : String(error));
    }
    return { line: indice + 2, data, errors }; // +2: línea 1 es la cabecera, humano cuenta desde 1
  });

  return {
    rows,
    totalRows: rows.length,
    validRows: rows.filter((f) => f.errors.length === 0).length,
    invalidRows: rows.filter((f) => f.errors.length > 0).length,
  };
}
