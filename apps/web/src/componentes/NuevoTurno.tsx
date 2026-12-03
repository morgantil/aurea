import { useEffect, useState } from "react";
import { buscarPacientes, instanteDesde, type Paciente, pedir } from "../api.ts";
import { type Recurso, recursos } from "../api-agenda.ts";
import { profesionales } from "../api-comisiones.ts";
import { type Servicio, servicios } from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Alta de turno desde la agenda.
 *
 * Es la acción más frecuente de un consultorio, así que pide lo mínimo: paciente, tratamiento,
 * profesional y horario. La duración se toma del tratamiento y se puede ajustar.
 */
const hoyLocal = new Date().toLocaleDateString("en-CA");

export function NuevoTurno({
  sesion,
  branchId,
  dia,
  onCreado,
}: {
  sesion: Sesion;
  branchId: string;
  dia: string;
  onCreado: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Paciente[]>([]);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [catalogo, setCatalogo] = useState<Servicio[]>([]);
  const [profesionalesDel, setProfesionalesDel] = useState<
    { id: string; full_name: string; branch_id: string }[]
  >([]);
  const [servicio, setServicio] = useState("");
  const [profesional, setProfesional] = useState("");
  const [recursosDeLaSede, setRecursosDeLaSede] = useState<Recurso[]>([]);
  const [recursosElegidos, setRecursosElegidos] = useState<string[]>([]);
  const [hora, setHora] = useState(() => {
    const ahora = new Date();
    const maniana = new Date(ahora.getTime() + 60 * 60 * 1000);
    return `${String(maniana.getHours()).padStart(2, "0")}:${String(maniana.getMinutes()).padStart(2, "0")}`;
  });
  const [duracion, setDuracion] = useState("60");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!abierto || !branchId) return;
    let cancelado = false;
    Promise.all([servicios(sesion, branchId), profesionales(sesion), recursos(sesion, branchId)])
      .then(([servs, profs, recs]) => {
        if (cancelado) return;
        setCatalogo(servs.services);
        setRecursosDeLaSede(recs.resources);
        const deLaSede = profs.professionals.filter((p) => p.branch_id === branchId);
        setProfesionalesDel(deLaSede.length > 0 ? deLaSede : profs.professionals);
        const primero = servs.services[0];
        if (primero) {
          setServicio((valor) => valor || primero.id);
          setDuracion(String(primero.duration_minutes));
        }
        const primerProfesional = (deLaSede.length > 0 ? deLaSede : profs.professionals)[0];
        if (primerProfesional) setProfesional((valor) => valor || primerProfesional.id);
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos cargar los datos.");
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, abierto]);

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

  async function crear() {
    if (!paciente || !servicio || !profesional) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      // el horario se arma en hora local y se envía como instante absoluto
      const inicio = instanteDesde(dia, hora);
      await pedir<{ appointmentId: string }>(sesion, "/v1/scheduling/appointments", {
        method: "POST",
        body: JSON.stringify({
          branchId,
          patientId: paciente.id,
          serviceId: servicio,
          professionalId: profesional,
          startsAt: inicio,
          durationMinutes: Number(duracion),
          ...(recursosElegidos.length > 0 ? { resourceIds: recursosElegidos } : {}),
        }),
      });
      setAviso(`Turno de ${paciente.full_name} agendado para las ${hora}.`);
      setPaciente(null);
      setConsulta("");
      setRecursosElegidos([]);
      setAbierto(false);
      onCreado();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos agendar el turno.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="nuevo-turno-titulo">
      <h2 id="nuevo-turno-titulo" className="titulo-seccion">
        Nuevo turno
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

      {!abierto ? (
        <button type="button" onClick={() => setAbierto(true)} disabled={!branchId}>
          Agendar un turno
        </button>
      ) : (
        <>
          <div className="campo">
            <label htmlFor="turno-paciente">Paciente</label>
            <input
              id="turno-paciente"
              type="search"
              value={consulta}
              onChange={(evento) => {
                setConsulta(evento.target.value);
                if (paciente) setPaciente(null);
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
                      setPaciente(candidato);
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

          <div className="campo">
            <label htmlFor="turno-servicio">Tratamiento</label>
            <select
              id="turno-servicio"
              value={servicio}
              onChange={(evento) => {
                setServicio(evento.target.value);
                const elegido = catalogo.find((item) => item.id === evento.target.value);
                if (elegido) setDuracion(String(elegido.duration_minutes));
              }}
            >
              {catalogo.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.duration_minutes} min
                </option>
              ))}
            </select>
          </div>

          <div className="campo">
            <label htmlFor="turno-profesional">Profesional</label>
            <select
              id="turno-profesional"
              value={profesional}
              onChange={(evento) => setProfesional(evento.target.value)}
            >
              {profesionalesDel.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.full_name}
                </option>
              ))}
            </select>
          </div>

          {recursosDeLaSede.length > 0 ? (
            <fieldset className="campo">
              <legend>Recursos (opcional, para reservar sala/camilla/equipo junto al turno)</legend>
              {recursosDeLaSede.map((recurso) => (
                <label key={recurso.id} className="campo-inline">
                  <input
                    type="checkbox"
                    checked={recursosElegidos.includes(recurso.id)}
                    onChange={(evento) =>
                      setRecursosElegidos((actual) =>
                        evento.target.checked
                          ? [...actual, recurso.id]
                          : actual.filter((id) => id !== recurso.id),
                      )
                    }
                  />{" "}
                  {recurso.name}
                </label>
              ))}
            </fieldset>
          ) : null}

          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="turno-hora">Hora</label>
              <input
                id="turno-hora"
                type="time"
                value={hora}
                onChange={(evento) => setHora(evento.target.value)}
                aria-describedby="turno-hora-ayuda"
                required
              />
              <p id="turno-hora-ayuda" className="ayuda">
                {dia === hoyLocal
                  ? "Hoy solo se puede agendar en un horario que todavía no pasó."
                  : "Hora de inicio, por ejemplo 10:30."}
              </p>
              <p className="error-msg">Ingresá una hora válida para el turno.</p>
            </div>
            <div className="campo campo-inline">
              <label htmlFor="turno-duracion">Duración (min)</label>
              <input
                id="turno-duracion"
                type="number"
                min={5}
                step={5}
                value={duracion}
                onChange={(evento) => setDuracion(evento.target.value)}
              />
            </div>
          </div>

          <div className="accesos">
            <button type="button" onClick={() => void crear()} disabled={ocupado || !paciente}>
              Agendar
            </button>
            <button type="button" className="secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
          <p className="ayuda">
            La base impide dos turnos superpuestos del mismo profesional: si el horario está tomado,
            el alta falla con aviso.
          </p>
        </>
      )}
    </section>
  );
}
