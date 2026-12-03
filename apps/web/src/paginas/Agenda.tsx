import { useEffect, useState } from "react";
import { agenda, cambiarEstadoTurno, hora, hoy, type Turno } from "../api.ts";
import { registrarLlegada } from "../api-agenda.ts";
import { ListaDeEspera } from "../componentes/ListaDeEspera.tsx";
import { NuevoTurno } from "../componentes/NuevoTurno.tsx";
import { RecursosDeAgenda } from "../componentes/RecursosDeAgenda.tsx";
import { SalaDeEspera } from "../componentes/SalaDeEspera.tsx";
import { SerieDeTurnos } from "../componentes/SerieDeTurnos.tsx";
import type { Sesion } from "../sesion.ts";

/** Estados con su nombre en castellano: el valor técnico no se muestra al usuario. */
const ESTADOS: { valor: string; texto: string }[] = [
  { valor: "scheduled", texto: "Agendado" },
  { valor: "confirmed", texto: "Confirmado" },
  { valor: "in_room", texto: "En sala" },
  { valor: "attended", texto: "Atendido" },
  { valor: "no_show", texto: "No vino" },
  { valor: "cancelled", texto: "Cancelado" },
];

function textoEstado(valor: string): string {
  return ESTADOS.find((estado) => estado.valor === valor)?.texto ?? valor;
}

/**
 * Agenda del día.
 *
 * Tabla semántica con encabezados fijos y, en espacios angostos, se convierte en tarjetas usando
 * consultas de contenedor y etiquetas inyectadas por CSS.
 */
export function Agenda({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [dia, setDia] = useState(hoy());
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);

  /** Recarga explícita: la usa el botón y el cambio de estado. */
  async function cargar() {
    if (!branchId) return;
    setCargando(true);
    setError(null);
    try {
      const datos = await agenda(sesion, branchId, dia);
      setTurnos(datos.appointments);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cargar la agenda.");
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    // `refresco` es el disparador explícito de recarga; se lee para que la dependencia sea real
    void refresco;
    if (!branchId) return;
    let cancelado = false;
    setCargando(true);
    setError(null);
    agenda(sesion, branchId, dia)
      .then((datos) => {
        if (!cancelado) setTurnos(datos.appointments);
      })
      .catch((fallo: unknown) => {
        if (!cancelado) {
          setError(fallo instanceof Error ? fallo.message : "No pudimos cargar la agenda.");
        }
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, dia, refresco]);

  async function cambiar(id: string, status: string) {
    setOcupado(id);
    setError(null);
    try {
      await cambiarEstadoTurno(
        sesion,
        id,
        status,
        status === "cancelled" ? "cancelado desde agenda" : undefined,
      );
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cambiar el estado.");
    } finally {
      setOcupado(null);
    }
  }

  async function registrarLlegadaDelTurno(turno: Turno) {
    setOcupado(turno.id);
    setError(null);
    try {
      await registrarLlegada(sesion, {
        branchId,
        patientId: turno.patient_id,
        appointmentId: turno.id,
      });
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar la llegada.");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <h1>Agenda</h1>

      <div className="barra">
        <div className="campo campo-inline">
          <label htmlFor="dia">Día</label>
          <input
            id="dia"
            name="dia"
            type="date"
            value={dia}
            onChange={(e) => setDia(e.target.value)}
          />
        </div>
        <button type="button" className="secundario" onClick={() => void cargar()}>
          Actualizar
        </button>
        <span className="ayuda">
          {cargando ? "Cargando…" : `${turnos.length} turno${turnos.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      <NuevoTurno
        sesion={sesion}
        branchId={branchId}
        dia={dia}
        onCreado={() => setRefresco((valor) => valor + 1)}
      />

      <SerieDeTurnos
        sesion={sesion}
        branchId={branchId}
        dia={dia}
        onCreada={() => setRefresco((valor) => valor + 1)}
      />

      {!cargando && turnos.length === 0 && !error ? (
        <p className="ayuda">No hay turnos para ese día.</p>
      ) : null}

      {turnos.length > 0 ? (
        <section className="tabla-envoltura" aria-labelledby="tabla-agenda">
          <table>
            <caption id="tabla-agenda">
              Turnos del {new Date(`${dia}T00:00:00`).toLocaleDateString("es-AR")}
            </caption>
            <thead>
              <tr>
                <th scope="col">Hora</th>
                <th scope="col">Paciente</th>
                <th scope="col">Tratamiento</th>
                <th scope="col">Profesional</th>
                <th scope="col">Estado</th>
                <th scope="col">Estado del turno</th>
              </tr>
            </thead>
            <tbody>
              {turnos.map((turno) => (
                <tr key={turno.id}>
                  <th scope="row">
                    {hora(turno.starts_at)}–{hora(turno.ends_at)}
                  </th>
                  <td data-etiqueta="Paciente">{turno.patient_name}</td>
                  <td data-etiqueta="Tratamiento">{turno.service_name}</td>
                  <td data-etiqueta="Profesional">{turno.professional_name}</td>
                  <td data-etiqueta="Estado">
                    <span className={`etiqueta estado-${turno.status}`}>
                      {textoEstado(turno.status)}
                    </span>
                  </td>
                  <td data-etiqueta="Cambiar a">
                    <select
                      aria-label={`Cambiar estado del turno de ${turno.patient_name}`}
                      value={turno.status}
                      disabled={ocupado === turno.id}
                      onChange={(evento) => void cambiar(turno.id, evento.target.value)}
                    >
                      {ESTADOS.map((estado) => (
                        <option key={estado.valor} value={estado.valor}>
                          {estado.texto}
                        </option>
                      ))}
                    </select>
                    {turno.status === "scheduled" || turno.status === "confirmed" ? (
                      <button
                        type="button"
                        className="chico secundario"
                        disabled={ocupado === turno.id}
                        onClick={() => void registrarLlegadaDelTurno(turno)}
                      >
                        Llegó
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <SalaDeEspera sesion={sesion} branchId={branchId} tenantId={sesion.tenant} />

      <ListaDeEspera sesion={sesion} branchId={branchId} />

      <RecursosDeAgenda sesion={sesion} branchId={branchId} />
    </>
  );
}
