import { useEffect, useState } from "react";
import { instanteDesde, type Paciente } from "../api.ts";
import {
  anotarEnEspera,
  type CoincidenciaEspera,
  cancelarEspera,
  coincidenciasDeEspera,
  type EntradaEspera,
  listaDeEspera,
} from "../api-agenda.ts";
import { profesionales } from "../api-comisiones.ts";
import { type Servicio, servicios } from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";
import { BuscadorPaciente } from "./BuscadorPaciente.tsx";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/**
 * Lista de espera (AGE-13): anotar a alguien sin horario disponible, y consultar quién encaja con
 * un hueco puntual. La consulta de coincidencias es manual — no avisa sola (eso es `AGE-14`,
 * bloqueado por mensajería sin definir).
 */
export function ListaDeEspera({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [entradas, setEntradas] = useState<EntradaEspera[]>([]);
  const [catalogo, setCatalogo] = useState<Servicio[]>([]);
  const [profesionalesDel, setProfesionalesDel] = useState<{ id: string; full_name: string }[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [servicio, setServicio] = useState("");
  const [profesional, setProfesional] = useState("");
  const [dias, setDias] = useState<number[]>([]);
  const [desde, setDesde] = useState("09:00");
  const [hasta, setHasta] = useState("18:00");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [refresco, setRefresco] = useState(0);

  const [fechaConsulta, setFechaConsulta] = useState("");
  const [horaConsulta, setHoraConsulta] = useState("10:00");
  const [duracionConsulta, setDuracionConsulta] = useState("60");
  const [coincidencias, setCoincidencias] = useState<CoincidenciaEspera[] | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let cancelado = false;
    void refresco;
    listaDeEspera(sesion, branchId)
      .then((datos) => {
        if (!cancelado) setEntradas(datos.entries);
      })
      .catch(() => {
        if (!cancelado) setEntradas([]);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  useEffect(() => {
    if (!abierto || !branchId) return;
    let cancelado = false;
    Promise.all([servicios(sesion, branchId), profesionales(sesion)]).then(([servs, profs]) => {
      if (cancelado) return;
      setCatalogo(servs.services);
      setServicio((valor) => valor || servs.services[0]?.id || "");
      setProfesionalesDel(profs.professionals.filter((p) => p.branch_id === branchId));
    });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, abierto]);

  function alternarDia(dia: number) {
    setDias((actual) =>
      actual.includes(dia) ? actual.filter((d) => d !== dia) : [...actual, dia].sort(),
    );
  }

  async function anotar() {
    if (!paciente || !servicio || dias.length === 0) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await anotarEnEspera(sesion, {
        branchId,
        patientId: paciente.id,
        serviceId: servicio,
        ...(profesional ? { professionalId: profesional } : {}),
        preferredWeekdays: dias,
        preferredFrom: desde,
        preferredTo: hasta,
      });
      setAviso(`${paciente.full_name} quedó anotado en la lista de espera.`);
      setPaciente(null);
      setDias([]);
      setAbierto(false);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos anotar en la lista de espera.");
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar(id: string) {
    setError(null);
    try {
      await cancelarEspera(sesion, id);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cancelar la anotación.");
    }
  }

  async function buscarCoincidencias() {
    if (!fechaConsulta) return;
    setError(null);
    setCoincidencias(null);
    try {
      const inicio = instanteDesde(fechaConsulta, horaConsulta);
      const fin = new Date(
        new Date(inicio).getTime() + Number(duracionConsulta) * 60_000,
      ).toISOString();
      const { matches } = await coincidenciasDeEspera(sesion, {
        branchId,
        startsAt: inicio,
        endsAt: fin,
      });
      setCoincidencias(matches);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos consultar coincidencias.");
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="lista-espera-titulo">
      <h2 id="lista-espera-titulo" className="titulo-seccion">
        Lista de espera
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
          Anotar en lista de espera
        </button>
      ) : (
        <>
          <BuscadorPaciente sesion={sesion} paciente={paciente} onElegir={setPaciente} />

          <div className="campo">
            <label htmlFor="espera-servicio">Tratamiento</label>
            <select
              id="espera-servicio"
              value={servicio}
              onChange={(evento) => setServicio(evento.target.value)}
            >
              {catalogo.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="campo">
            <label htmlFor="espera-profesional">
              Profesional (opcional, si debe ser alguien puntual)
            </label>
            <select
              id="espera-profesional"
              value={profesional}
              onChange={(evento) => setProfesional(evento.target.value)}
            >
              <option value="">Cualquiera</option>
              {profesionalesDel.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.full_name}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="campo">
            <legend>Días que le sirven</legend>
            {DIAS.map((nombre, indice) => (
              <label key={nombre} className="campo-inline">
                <input
                  type="checkbox"
                  checked={dias.includes(indice)}
                  onChange={() => alternarDia(indice)}
                />{" "}
                {nombre}
              </label>
            ))}
          </fieldset>

          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="espera-desde">Desde</label>
              <input
                id="espera-desde"
                type="time"
                value={desde}
                onChange={(evento) => setDesde(evento.target.value)}
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="espera-hasta">Hasta</label>
              <input
                id="espera-hasta"
                type="time"
                value={hasta}
                onChange={(evento) => setHasta(evento.target.value)}
              />
            </div>
          </div>

          <div className="accesos">
            <button
              type="button"
              onClick={() => void anotar()}
              disabled={ocupado || !paciente || dias.length === 0}
            >
              Anotar
            </button>
            <button type="button" className="secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
        </>
      )}

      {entradas.length > 0 ? (
        <ul className="lista-simple" aria-label="Anotados en espera">
          {entradas.map((entrada) => (
            <li key={entrada.id}>
              <strong>{entrada.patient_name}</strong> ·{" "}
              {entrada.preferred_weekdays.map((d) => DIAS[d]).join(", ")} ·{" "}
              {entrada.preferred_from.slice(0, 5)}–{entrada.preferred_to.slice(0, 5)}{" "}
              <button
                type="button"
                className="chico secundario"
                onClick={() => void cancelar(entrada.id)}
              >
                Sacar de la lista
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ayuda">Nadie anotado en este momento.</p>
      )}

      <h3 className="titulo-seccion">Buscar coincidencias para un hueco</h3>
      <p className="ayuda">
        Antes de ofrecer un hueco libre, se puede ver quién de la lista encaja — no se avisa solo.
      </p>
      <div className="barra">
        <div className="campo campo-inline">
          <label htmlFor="consulta-fecha">Fecha</label>
          <input
            id="consulta-fecha"
            type="date"
            value={fechaConsulta}
            onChange={(evento) => setFechaConsulta(evento.target.value)}
          />
        </div>
        <div className="campo campo-inline">
          <label htmlFor="consulta-hora">Hora</label>
          <input
            id="consulta-hora"
            type="time"
            value={horaConsulta}
            onChange={(evento) => setHoraConsulta(evento.target.value)}
          />
        </div>
        <div className="campo campo-inline">
          <label htmlFor="consulta-duracion">Duración (min)</label>
          <input
            id="consulta-duracion"
            type="number"
            min={5}
            step={5}
            value={duracionConsulta}
            onChange={(evento) => setDuracionConsulta(evento.target.value)}
          />
        </div>
        <button type="button" className="secundario" onClick={() => void buscarCoincidencias()}>
          Buscar
        </button>
      </div>

      {coincidencias ? (
        coincidencias.length > 0 ? (
          <ul className="lista-simple" aria-label="Coincidencias">
            {coincidencias.map((match) => (
              <li key={match.id}>{match.patient_name}</li>
            ))}
          </ul>
        ) : (
          <p className="ayuda">Nadie anotado encaja con ese hueco.</p>
        )
      ) : null}
    </section>
  );
}
