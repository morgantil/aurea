import { useEffect, useState } from "react";
import { buscarPacientes, type Paciente } from "../api.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Buscador de paciente por nombre, documento o teléfono, con resultados en vivo.
 *
 * Se repite igual en el alta de turno, la serie y la lista de espera — ya es un segundo caso de
 * uso además de `NuevoTurno`, así que se extrae en vez de copiarlo una vez más.
 */
export function BuscadorPaciente({
  sesion,
  paciente,
  onElegir,
  etiqueta = "Paciente",
}: {
  sesion: Sesion;
  paciente: Paciente | null;
  onElegir: (paciente: Paciente | null) => void;
  etiqueta?: string;
}) {
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Paciente[]>([]);

  useEffect(() => {
    if (consulta.trim().length < 2) {
      setResultados([]);
      return;
    }
    let cancelado = false;
    const temporizador = setTimeout(() => {
      buscarPacientes(sesion, consulta)
        .then((datos) => {
          if (!cancelado) setResultados(datos.patients.slice(0, 5));
        })
        .catch(() => {
          if (!cancelado) setResultados([]);
        });
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [sesion, consulta]);

  return (
    <>
      <div className="campo">
        <label htmlFor="buscador-paciente">{etiqueta}</label>
        <input
          id="buscador-paciente"
          type="search"
          value={consulta}
          onChange={(evento) => {
            setConsulta(evento.target.value);
            if (paciente) onElegir(null);
          }}
          placeholder="Nombre, documento o teléfono"
          autoComplete="off"
        />
      </div>

      {resultados.length > 0 ? (
        <ul className="lista-simple" aria-label="Resultados">
          {resultados.map((candidato) => (
            <li key={candidato.id}>
              <button
                type="button"
                className="secundario chico"
                onClick={() => {
                  onElegir(candidato);
                  setConsulta(candidato.full_name);
                  setResultados([]);
                }}
              >
                {candidato.full_name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {paciente ? (
        <p className="ayuda">
          Paciente: <strong>{paciente.full_name}</strong>
        </p>
      ) : null}
    </>
  );
}
