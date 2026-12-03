import { useEffect, useState } from "react";
import { instanteDesde, type Paciente } from "../api.ts";
import { cancelarSerie, crearSerie } from "../api-agenda.ts";
import { profesionales } from "../api-comisiones.ts";
import { type Servicio, servicios } from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";
import { BuscadorPaciente } from "./BuscadorPaciente.tsx";

/**
 * Serie de turnos semanales (AGE-12): mismo paciente, tratamiento y profesional, repetido cada
 * tantas semanas. El intervalo es siempre semanal — es lo único que ofrece la API (`HU-041`).
 */
export function SerieDeTurnos({
  sesion,
  branchId,
  dia,
  onCreada,
}: {
  sesion: Sesion;
  branchId: string;
  dia: string;
  onCreada: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [catalogo, setCatalogo] = useState<Servicio[]>([]);
  const [profesionalesDel, setProfesionalesDel] = useState<
    { id: string; full_name: string; branch_id: string }[]
  >([]);
  const [servicio, setServicio] = useState("");
  const [profesional, setProfesional] = useState("");
  const [hora, setHora] = useState("10:00");
  const [duracion, setDuracion] = useState("60");
  const [intervalo, setIntervalo] = useState("1");
  const [cantidad, setCantidad] = useState("4");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{
    seriesId: string;
    creados: number;
    omitidos: { startsAt: string; reason: string }[];
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!abierto || !branchId) return;
    let cancelado = false;
    Promise.all([servicios(sesion, branchId), profesionales(sesion)]).then(([servs, profs]) => {
      if (cancelado) return;
      setCatalogo(servs.services);
      const deLaSede = profs.professionals.filter((p) => p.branch_id === branchId);
      setProfesionalesDel(deLaSede.length > 0 ? deLaSede : profs.professionals);
      const primero = servs.services[0];
      if (primero) {
        setServicio((valor) => valor || primero.id);
        setDuracion(String(primero.duration_minutes));
      }
      const primerProfesional = (deLaSede.length > 0 ? deLaSede : profs.professionals)[0];
      if (primerProfesional) setProfesional((valor) => valor || primerProfesional.id);
    });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, abierto]);

  async function crear() {
    if (!paciente || !servicio || !profesional) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    setResultado(null);
    try {
      const respuesta = await crearSerie(sesion, {
        branchId,
        patientId: paciente.id,
        serviceId: servicio,
        professionalId: profesional,
        startsAt: instanteDesde(dia, hora),
        durationMinutes: Number(duracion),
        intervalWeeks: Number(intervalo),
        occurrences: Number(cantidad),
      });
      setResultado({
        seriesId: respuesta.seriesId,
        creados: respuesta.created.length,
        omitidos: respuesta.skipped,
      });
      onCreada();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la serie.");
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar() {
    if (!resultado) return;
    setOcupado(true);
    setError(null);
    try {
      const { cancelled } = await cancelarSerie(
        sesion,
        resultado.seriesId,
        "cancelada desde agenda",
      );
      setResultado(null);
      setAbierto(false);
      setPaciente(null);
      setAviso(`Serie cancelada: ${cancelled} turno(s) futuro(s) dado de baja.`);
      onCreada();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cancelar la serie.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="serie-turnos-titulo">
      <h2 id="serie-turnos-titulo" className="titulo-seccion">
        Serie de turnos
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
          Crear una serie
        </button>
      ) : resultado ? (
        <>
          <p className="exito" role="status">
            Serie creada: {resultado.creados} turno(s) agendado(s).
            {resultado.omitidos.length > 0
              ? ` ${resultado.omitidos.length} fecha(s) se omitieron por conflicto de horario.`
              : ""}
          </p>
          <div className="accesos">
            <button
              type="button"
              className="secundario"
              onClick={() => void cancelar()}
              disabled={ocupado}
            >
              Cancelar la serie completa
            </button>
            <button
              type="button"
              className="secundario"
              onClick={() => {
                setResultado(null);
                setAbierto(false);
              }}
            >
              Listo
            </button>
          </div>
        </>
      ) : (
        <>
          <BuscadorPaciente sesion={sesion} paciente={paciente} onElegir={setPaciente} />

          <div className="campo">
            <label htmlFor="serie-servicio">Tratamiento</label>
            <select
              id="serie-servicio"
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
            <label htmlFor="serie-profesional">Profesional</label>
            <select
              id="serie-profesional"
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

          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="serie-hora">Primer horario ({dia})</label>
              <input
                id="serie-hora"
                type="time"
                value={hora}
                onChange={(evento) => setHora(evento.target.value)}
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="serie-duracion">Duración (min)</label>
              <input
                id="serie-duracion"
                type="number"
                min={5}
                step={5}
                value={duracion}
                onChange={(evento) => setDuracion(evento.target.value)}
              />
            </div>
          </div>

          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="serie-intervalo">Cada cuántas semanas</label>
              <input
                id="serie-intervalo"
                type="number"
                min={1}
                value={intervalo}
                onChange={(evento) => setIntervalo(evento.target.value)}
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="serie-cantidad">Cantidad de turnos</label>
              <input
                id="serie-cantidad"
                type="number"
                min={1}
                max={52}
                value={cantidad}
                onChange={(evento) => setCantidad(evento.target.value)}
              />
            </div>
          </div>

          <div className="accesos">
            <button type="button" onClick={() => void crear()} disabled={ocupado || !paciente}>
              Crear serie
            </button>
            <button type="button" className="secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
          <p className="ayuda">
            Si una fecha de la serie choca con otro turno, esa fecha se omite y el resto se crea
            igual.
          </p>
        </>
      )}
    </section>
  );
}
