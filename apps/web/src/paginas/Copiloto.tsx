import { useState } from "react";
import { pedir } from "../api.ts";
import type { Sesion } from "../sesion.ts";

interface Respuesta {
  conversationId: string;
  intent: string | null;
  answer: string;
  facts: Record<string, string | number>;
  suggestions?: string[];
}

/**
 * Copiloto.
 *
 * Caja de preguntas con respuestas que salen de la base. No es un chat libre: entiende un conjunto
 * cerrado de consultas y, cuando no, lo dice y sugiere qué sí puede responder.
 */
export function Copiloto({ sesion }: { sesion: Sesion }) {
  const [pregunta, setPregunta] = useState("");
  const [historial, setHistorial] = useState<{ pregunta: string; respuesta: Respuesta }[]>([]);
  const [conversacion, setConversacion] = useState<string | undefined>(undefined);
  const [sugerencias, setSugerencias] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function preguntar(texto: string) {
    if (!texto.trim()) return;
    setOcupado(true);
    setError(null);
    try {
      const respuesta = await pedir<Respuesta>(sesion, "/v1/copilot/ask", {
        method: "POST",
        body: JSON.stringify({
          question: texto,
          ...(conversacion ? { conversationId: conversacion } : {}),
        }),
      });
      setConversacion(respuesta.conversationId || undefined);
      setHistorial((previo) => [...previo, { pregunta: texto, respuesta }]);
      setSugerencias(respuesta.suggestions ?? []);
      setPregunta("");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos consultar.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <h1>Copiloto</h1>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="tarjeta" aria-labelledby="pregunta-titulo">
        <h2 id="pregunta-titulo" className="titulo-seccion">
          Preguntá sobre el negocio
        </h2>
        <div className="campo">
          <label htmlFor="pregunta">Pregunta</label>
          <input
            id="pregunta"
            type="text"
            value={pregunta}
            onChange={(evento) => setPregunta(evento.target.value)}
            onKeyDown={(evento) => {
              if (evento.key === "Enter") {
                evento.preventDefault();
                void preguntar(pregunta);
              }
            }}
            placeholder="¿Cómo está la agenda de hoy?"
            aria-describedby="pregunta-ayuda"
          />
          <span id="pregunta-ayuda" className="ayuda">
            Consulta datos del sistema. No modifica nada.
          </span>
        </div>
        <button
          type="button"
          onClick={() => void preguntar(pregunta)}
          disabled={ocupado || !pregunta.trim()}
        >
          {ocupado ? "Consultando…" : "Preguntar"}
        </button>
      </section>

      {historial.length === 0 ? (
        <div className="vacio">
          <p className="titulo-vacio">Todavía no hay consultas</p>
          <p className="ayuda">
            Probá con «¿Cómo está la agenda de hoy?» o «¿Cuánto facturamos este mes?».
          </p>
        </div>
      ) : (
        <section className="tarjeta" aria-labelledby="respuestas-titulo" aria-live="polite">
          <h2 id="respuestas-titulo" className="titulo-seccion">
            Conversación
          </h2>
          <ul className="lista-simple">
            {historial.map((turno) => (
              <li key={`${turno.pregunta}-${turno.respuesta.answer.slice(0, 24)}`}>
                <p>
                  <strong>Vos:</strong> {turno.pregunta}
                </p>
                <p>
                  <strong>Copiloto:</strong> {turno.respuesta.answer}
                </p>
                {turno.respuesta.intent === null && turno.respuesta.suggestions ? (
                  <ul className="lista-simple">
                    {turno.respuesta.suggestions.map((sugerencia) => (
                      <li key={sugerencia}>
                        <button
                          type="button"
                          className="chico secundario"
                          onClick={() => void preguntar(sugerencia)}
                        >
                          {sugerencia}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {sugerencias.length > 0 && historial.length > 0 ? (
        <p className="ayuda">Podés tocar una sugerencia para preguntarla directamente.</p>
      ) : null}
    </>
  );
}
