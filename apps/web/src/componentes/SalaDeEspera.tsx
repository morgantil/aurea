import { useEffect, useState } from "react";
import type { Paciente } from "../api.ts";
import {
  completarCheckin,
  type EntradaSalaDeEspera,
  llamarSiguiente,
  registrarLlegada,
  salaDeEspera,
} from "../api-agenda.ts";
import type { Sesion } from "../sesion.ts";
import { BuscadorPaciente } from "./BuscadorPaciente.tsx";

/**
 * Sala de espera y check-in (AGE-10, AGE-11): quién llegó (con turno o espontáneo), a quién se
 * está llamando, y el enlace a la pantalla pública para mostrar en un televisor.
 */
export function SalaDeEspera({
  sesion,
  branchId,
  tenantId,
}: {
  sesion: Sesion;
  branchId: string;
  tenantId: string;
}) {
  const [entradas, setEntradas] = useState<EntradaSalaDeEspera[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    if (!branchId) return;
    let cancelado = false;
    void refresco;

    function cargar() {
      salaDeEspera(sesion, branchId)
        .then((datos) => {
          if (!cancelado) setEntradas(datos.entries);
        })
        .catch(() => {
          if (!cancelado) setEntradas([]);
        });
    }

    cargar();
    // el check-in de alguien con turno se dispara desde la tabla de arriba, con su propio
    // disparador de refresco: acá se vuelve a pedir sola cada pocos segundos para verlo igual
    const intervalo = setInterval(cargar, 5000);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, [sesion, branchId, refresco]);

  async function registrar() {
    if (!paciente) return;
    setOcupado("nuevo");
    setError(null);
    setAviso(null);
    try {
      const resultado = await registrarLlegada(sesion, { branchId, patientId: paciente.id });
      setAviso(
        `${paciente.full_name} quedó en la sala de espera con el turno N.° ${resultado.ticketNumber}.`,
      );
      setPaciente(null);
      setAbierto(false);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar la llegada.");
    } finally {
      setOcupado(null);
    }
  }

  async function llamar(entrada: EntradaSalaDeEspera) {
    setOcupado(entrada.id);
    setError(null);
    try {
      await llamarSiguiente(sesion, entrada.id);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos llamar.");
    } finally {
      setOcupado(null);
    }
  }

  async function completar(entrada: EntradaSalaDeEspera) {
    setOcupado(entrada.id);
    setError(null);
    try {
      await completarCheckin(sesion, entrada.id);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos completar.");
    } finally {
      setOcupado(null);
    }
  }

  const urlPantallaPublica = `${window.location.origin}/llamado?tenant=${encodeURIComponent(tenantId)}&branch=${encodeURIComponent(branchId)}`;

  return (
    <section className="tarjeta" aria-labelledby="sala-espera-titulo">
      <h2 id="sala-espera-titulo" className="titulo-seccion">
        Sala de espera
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

      <p className="ayuda">
        Pantalla pública para un televisor en la sala:{" "}
        <a href={urlPantallaPublica} target="_blank" rel="noreferrer">
          {urlPantallaPublica}
        </a>
      </p>

      {!abierto ? (
        <button
          type="button"
          className="secundario"
          onClick={() => setAbierto(true)}
          disabled={!branchId}
        >
          Registrar una llegada espontánea
        </button>
      ) : (
        <>
          <BuscadorPaciente sesion={sesion} paciente={paciente} onElegir={setPaciente} />
          <div className="accesos">
            <button
              type="button"
              onClick={() => void registrar()}
              disabled={!paciente || ocupado === "nuevo"}
            >
              Registrar llegada
            </button>
            <button type="button" className="secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
          <p className="ayuda">
            Para alguien con turno agendado, usá el botón "Llegó" de su fila en la tabla de arriba —
            eso lo pasa a "en sala" y también le asigna un número acá.
          </p>
        </>
      )}

      {entradas.length > 0 ? (
        <ul className="lista-simple" aria-label="Sala de espera">
          {entradas.map((entrada) => (
            <li key={entrada.id}>
              <strong>N.° {entrada.ticket_number}</strong> · {entrada.patient_name}
              {entrada.kind === "walk_in" ? " · espontáneo" : ""}
              {entrada.status === "called" ? " · llamado" : ""}{" "}
              {entrada.status === "waiting" ? (
                <button
                  type="button"
                  className="chico secundario"
                  onClick={() => void llamar(entrada)}
                  disabled={ocupado === entrada.id}
                >
                  Llamar
                </button>
              ) : null}{" "}
              <button
                type="button"
                className="chico secundario"
                onClick={() => void completar(entrada)}
                disabled={ocupado === entrada.id}
              >
                Completar
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ayuda">Nadie en la sala de espera en este momento.</p>
      )}
    </section>
  );
}
