/**
 * Adaptador real del modelo: Claude (API de Anthropic) redacta a partir de los hechos.
 *
 * El modelo nunca ve el resto de la base ni puede ejecutar nada: solo recibe la pregunta y los
 * hechos ya calculados, con instrucción explícita de no agregar ningún número que no esté ahí.
 * Aunque fallara esa instrucción, `assertGrounded` (dominio) descarta la respuesta y el llamador
 * cae al texto determinista — este adaptador no es, por sí solo, la única defensa.
 */
import type { ModelPayload, ModelPort } from "../domain/copilot.ts";

const BASE_URL = "https://api.anthropic.com/v1/messages";

const INSTRUCCIONES =
  "Redactá una respuesta breve y natural en español, a partir ÚNICAMENTE de los hechos que te " +
  "paso. No agregues ni inventes ningún número que no esté en los hechos. No agregues saludos, " +
  "disculpas ni explicaciones de más: una o dos frases.";

export class AnthropicModel implements ModelPort {
  constructor(
    private readonly apiKey: string,
    private readonly model = "claude-haiku-5-5",
  ) {}

  async phrase(payload: ModelPayload): Promise<string> {
    const respuesta = await fetch(BASE_URL, {
      method: "POST",
      headers: {
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 200,
        system: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: `Pregunta: ${payload.question}\nHechos: ${JSON.stringify(payload.facts)}`,
          },
        ],
      }),
    });

    if (!respuesta.ok) {
      throw new Error(`anthropic rechazó el pedido: ${respuesta.status} ${await respuesta.text()}`);
    }

    const datos = (await respuesta.json()) as { content?: { type: string; text?: string }[] };
    const bloque = datos.content?.find((b) => b.type === "text");
    return bloque?.text?.trim() ?? "";
  }
}
