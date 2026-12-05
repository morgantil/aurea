/**
 * Puerto del modelo de lenguaje.
 *
 * Sin `ANTHROPIC_API_KEY` se usa un adaptador determinista que **no llama a ningún proveedor**:
 * redacta con los hechos que recibe. Así el copiloto funciona, se prueba y no depende de una API
 * externa — mismo patrón que `payments` (`HU-062`) y `comms` (`HU-064`): real si hay credencial,
 * simulado si no, nunca al revés.
 */
import type { ModelPayload, ModelPort } from "../domain/copilot.ts";
import { AnthropicModel } from "./anthropic-adapter.ts";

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
  if (!instancia) {
    const { ANTHROPIC_API_KEY } = process.env;
    instancia = ANTHROPIC_API_KEY
      ? new AnthropicModel(ANTHROPIC_API_KEY)
      : new DeterministicModel();
  }
  return instancia;
}

export function setModel(model: ModelPort): void {
  instancia = model;
}
