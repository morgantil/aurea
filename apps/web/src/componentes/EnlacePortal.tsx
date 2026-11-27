import { useState } from "react";
import { pedir } from "../api.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Enlace del portal para un paciente.
 *
 * Se genera un enlace de un solo uso con vencimiento y se copia al portapapeles: es lo que se le
 * manda por WhatsApp. El enlace se muestra una sola vez porque el token no se guarda en claro.
 */
export function EnlacePortal({ sesion, pacienteId }: { sesion: Sesion; pacienteId: string }) {
  const [enlace, setEnlace] = useState<string | null>(null);
  const [vence, setVence] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function generar() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    setEnlace(null);
    try {
      const datos = await pedir<{ token: string; expiresAt: string }>(sesion, "/v1/portal/tokens", {
        method: "POST",
        body: JSON.stringify({ patientId: pacienteId, purpose: "session" }),
      });
      const url = `${window.location.origin}/?portal=${datos.token}`;
      setEnlace(url);
      setVence(datos.expiresAt);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos generar el enlace.");
    } finally {
      setOcupado(false);
    }
  }

  async function copiar() {
    if (!enlace) return;
    try {
      await navigator.clipboard.writeText(enlace);
      setAviso("Enlace copiado.");
    } catch {
      setError("No pudimos copiar. Seleccioná el texto y copialo a mano.");
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="enlace-portal">
      <h2 id="enlace-portal" className="titulo-seccion">
        Acceso del paciente
      </h2>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {aviso ? (
        <p className="exito" role="status">
          {aviso}
        </p>
      ) : null}

      {enlace ? (
        <>
          <div className="campo">
            <label htmlFor="enlace-generado">Enlace de un solo uso</label>
            <input
              id="enlace-generado"
              type="text"
              value={enlace}
              readOnly
              onFocus={(e) => e.target.select()}
            />
            <span className="ayuda">
              Vence el{" "}
              {new Date(vence ?? "").toLocaleString("es-AR", {
                dateStyle: "short",
                timeStyle: "short",
              })}
              . Quien lo abra ve los turnos del paciente y puede reservar.
            </span>
          </div>
          <div className="accesos">
            <button type="button" onClick={() => void copiar()}>
              Copiar enlace
            </button>
            <button
              type="button"
              className="secundario"
              onClick={() => void generar()}
              disabled={ocupado}
            >
              Generar otro
            </button>
          </div>
        </>
      ) : (
        <>
          <button
            type="button"
            className="secundario"
            onClick={() => void generar()}
            disabled={ocupado}
          >
            {ocupado ? "Generando…" : "Generar enlace del portal"}
          </button>
          <p className="ayuda">
            Sirve para que el paciente vea sus turnos y reserve sin contraseña. El enlace vence.
          </p>
        </>
      )}
    </section>
  );
}
