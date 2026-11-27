/**
 * Puerto del modelo de lenguaje.
 *
 * En desarrollo se usa un adaptador determinista que **no llama a ningún proveedor**: redacta con
 * los hechos que recibe. Así el copiloto funciona, se prueba y no depende de una API externa.
 */
import type { ModelPayload, ModelPort } from "../domain/copilot.ts";

export class DeterministicModel implements ModelPort {
  async phrase(payload: ModelPayload): Promise<string> {
    // el adaptador simulado no redacta: devuelve vacío y el sistema usa su propia frase con los
    // hechos, que ya está probada. Un modelo real sí redactaría.
    void payload;
    return "";
  }
}

let instancia: ModelPort | undefined;

export function getModel(): ModelPort {
  instancia ??= new DeterministicModel();
  return instancia;
}

export function setModel(model: ModelPort): void {
  instancia = model;
}
