import { useEffect, useState } from "react";
import {
  buscarPacientes,
  crearPaciente,
  cuentaPaciente,
  type FichaPaciente,
  fichaPaciente,
  lineaDeTiempoDelPaciente,
  type Paciente,
  pesos,
  textoEstadoPaciente,
  textoTipoEventoTimeline,
  ventasDelPaciente,
} from "../api.ts";
import { EditarPaciente } from "../componentes/EditarPaciente.tsx";
import { EnlacePortal } from "../componentes/EnlacePortal.tsx";
import type { Sesion } from "../sesion.ts";

/**
 * Pacientes: búsqueda, alta rápida y ficha.
 *
 * La búsqueda es lo primero porque es lo que hace una recepcionista cien veces por día: escribir
 * tres letras y encontrar a la persona. El alta rápida pide lo mínimo y avisa si hay duplicados,
 * sin bloquear.
 */
const TAMANO_PAGINA_TIMELINE = 10;

export function Pacientes({ sesion }: { sesion: Sesion }) {
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Paciente[]>([]);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [ficha, setFicha] = useState<FichaPaciente | null>(null);
  const [saldo, setSaldo] = useState<string>("0");
  const [ventas, setVentas] = useState<{ id: string; total_minor: string; status: string }[]>([]);
  const [eventos, setEventos] = useState<{ kind: string; occurredAt: string; summary: string }[]>(
    [],
  );
  const [hayMasEventos, setHayMasEventos] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [refresco, setRefresco] = useState(0);
  const [altaAbierta, setAltaAbierta] = useState(false);

  useEffect(() => {
    let cancelado = false;
    setBuscando(true);
    const temporizador = setTimeout(() => {
      buscarPacientes(sesion, consulta)
        .then((datos) => {
          if (!cancelado) setResultados(datos.patients);
        })
        .catch((fallo: unknown) => {
          if (!cancelado) setError(fallo instanceof Error ? fallo.message : "No pudimos buscar.");
        })
        .finally(() => {
          if (!cancelado) setBuscando(false);
        });
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [sesion, consulta]);

  useEffect(() => {
    if (!seleccionado) {
      setFicha(null);
      setEventos([]);
      setHayMasEventos(false);
      return;
    }
    void refresco;
    let cancelado = false;
    (async () => {
      try {
        const [datos, cuenta, listaVentas, timeline] = await Promise.all([
          fichaPaciente(sesion, seleccionado),
          cuentaPaciente(sesion, seleccionado),
          ventasDelPaciente(sesion, seleccionado),
          lineaDeTiempoDelPaciente(sesion, seleccionado, 0, TAMANO_PAGINA_TIMELINE),
        ]);
        if (cancelado) return;
        setFicha(datos);
        setSaldo(cuenta.balanceMinor);
        setVentas(listaVentas.sales);
        setEventos(timeline.events);
        setHayMasEventos(timeline.events.length === TAMANO_PAGINA_TIMELINE);
      } catch (fallo) {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos abrir la ficha.");
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [sesion, seleccionado, refresco]);

  async function verMasEventos() {
    if (!seleccionado) return;
    try {
      const siguiente = await lineaDeTiempoDelPaciente(
        sesion,
        seleccionado,
        eventos.length,
        TAMANO_PAGINA_TIMELINE,
      );
      setEventos((anteriores) => [...anteriores, ...siguiente.events]);
      setHayMasEventos(siguiente.events.length === TAMANO_PAGINA_TIMELINE);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos traer más eventos.");
    }
  }

  async function alta(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setAviso(null);
    const datos = new FormData(evento.currentTarget);
    const nombre = String(datos.get("nombre") ?? "").trim();
    const documento = String(datos.get("documento") ?? "").trim();
    const telefono = String(datos.get("telefono") ?? "").trim();

    try {
      const resultado = await crearPaciente(sesion, {
        fullName: nombre,
        ...(documento ? { document: documento } : {}),
        ...(telefono ? { phone: telefono } : {}),
      });
      const avisos: string[] = ["Paciente registrado."];
      if (resultado.duplicates.length > 0) {
        avisos.push(
          `Atención: hay ${resultado.duplicates.length} ficha(s) parecida(s) (${resultado.duplicates
            .map((d) => d.motivo)
            .join(", ")}).`,
        );
      }
      setAviso(avisos.join(" "));
      setAltaAbierta(false);
      setConsulta(nombre);
      setSeleccionado(resultado.patientId);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar al paciente.");
    }
  }

  return (
    <>
      <h1>Pacientes</h1>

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

      <div className="barra">
        <div className="campo campo-inline" style={{ flex: "1 1 20rem" }}>
          <label htmlFor="buscar">Buscar por nombre, documento o teléfono</label>
          <input
            id="buscar"
            name="buscar"
            type="search"
            value={consulta}
            onChange={(evento) => setConsulta(evento.target.value)}
            placeholder="Ana, 30111222, 1140001001"
            autoComplete="off"
            aria-describedby="buscar-ayuda"
          />
          <span id="buscar-ayuda" className="ayuda">
            {buscando ? "Buscando…" : `${resultados.length} resultado(s)`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAltaAbierta((valor) => !valor)}
          aria-expanded={altaAbierta}
        >
          {altaAbierta ? "Cerrar alta" : "Nuevo paciente"}
        </button>
      </div>

      {altaAbierta ? (
        <section className="tarjeta" aria-labelledby="alta-titulo">
          <h2 id="alta-titulo" className="titulo-seccion">
            Alta rápida
          </h2>
          <form onSubmit={alta}>
            <div className="campo">
              <label htmlFor="nombre">Nombre y apellido</label>
              <input id="nombre" name="nombre" type="text" required autoComplete="name" />
            </div>
            <div className="campo">
              <label htmlFor="documento">Documento</label>
              <input
                id="documento"
                name="documento"
                type="text"
                inputMode="numeric"
                autoComplete="off"
              />
            </div>
            <div className="campo">
              <label htmlFor="telefono">Teléfono</label>
              <input id="telefono" name="telefono" type="tel" autoComplete="tel" />
              <span className="ayuda">
                Con esto se avisa del turno. Se puede completar después.
              </span>
            </div>
            <button type="submit">Registrar</button>
          </form>
        </section>
      ) : null}

      {resultados.length === 0 && !buscando ? (
        <div className="vacio">
          <p className="titulo-vacio">Sin resultados</p>
          <p className="ayuda">Probá con otras letras o registrá un paciente nuevo.</p>
        </div>
      ) : null}

      {resultados.length > 0 ? (
        <section className="tabla-envoltura" aria-labelledby="tabla-pacientes">
          <table>
            <caption id="tabla-pacientes">Pacientes</caption>
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Documento</th>
                <th scope="col">Teléfono</th>
                <th scope="col">Estado</th>
                <th scope="col">Ficha</th>
              </tr>
            </thead>
            <tbody>
              {resultados.map((paciente) => (
                <tr key={paciente.id} aria-selected={seleccionado === paciente.id}>
                  <th scope="row">{paciente.full_name}</th>
                  <td data-etiqueta="Documento">{paciente.document ?? "—"}</td>
                  <td data-etiqueta="Teléfono">{paciente.phone ?? "—"}</td>
                  <td data-etiqueta="Estado">
                    <span className={`etiqueta estado-${paciente.status}`}>
                      {textoEstadoPaciente(paciente.status)}
                    </span>
                  </td>
                  <td data-etiqueta="Ficha">
                    <button
                      type="button"
                      className="chico secundario"
                      onClick={() => setSeleccionado(paciente.id)}
                      aria-label={`Abrir la ficha de ${paciente.full_name}`}
                    >
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {ficha ? (
        <section
          className="tarjeta"
          aria-labelledby="ficha-titulo"
          style={{ marginBlockStart: "1.5rem" }}
        >
          <h2 id="ficha-titulo" className="titulo-seccion">
            {ficha.full_name}
          </h2>
          <dl className="datos">
            <div>
              <dt>Documento</dt>
              <dd>{ficha.document ?? "sin cargar"}</dd>
            </div>
            <div>
              <dt>Teléfono</dt>
              <dd>{ficha.phone ?? "sin cargar"}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{textoEstadoPaciente(ficha.status)}</dd>
            </div>
            <div className="destacado">
              <dt>{Number(saldo) < 0 ? "Saldo a favor" : "Saldo de cuenta corriente"}</dt>
              <dd>{pesos(saldo.startsWith("-") ? saldo.slice(1) : saldo)}</dd>
            </div>
          </dl>

          <EditarPaciente
            sesion={sesion}
            paciente={ficha}
            onGuardado={() => setRefresco((valor) => valor + 1)}
          />

          <EnlacePortal sesion={sesion} pacienteId={ficha.id} />

          <h3 className="titulo-seccion">Consentimientos</h3>
          {ficha.consents.length === 0 ? (
            <p className="ayuda">
              Sin consentimientos registrados: no se le puede enviar marketing.
            </p>
          ) : (
            <ul className="lista-simple">
              {ficha.consents.map((consentimiento) => (
                <li key={consentimiento.kind}>
                  {consentimiento.kind}: {consentimiento.granted ? "otorgado" : "rechazado"}
                </li>
              ))}
            </ul>
          )}

          <h3 className="titulo-seccion">Ventas</h3>
          {ventas.length === 0 ? (
            <p className="ayuda">Todavía no tiene ventas registradas.</p>
          ) : (
            <ul className="lista-simple">
              {ventas.slice(0, 5).map((venta) => (
                <li key={venta.id}>
                  {pesos(venta.total_minor)} · {venta.status === "open" ? "vigente" : "anulada"}
                </li>
              ))}
            </ul>
          )}

          <h3 className="titulo-seccion">Línea de tiempo</h3>
          {eventos.length === 0 ? (
            <p className="ayuda">Todavía no tiene actividad registrada.</p>
          ) : (
            <>
              <ul className="lista-simple">
                {eventos.map((evento) => (
                  <li key={`${evento.kind}-${evento.occurredAt}-${evento.summary}`}>
                    <strong>{textoTipoEventoTimeline(evento.kind)}</strong> ·{" "}
                    {new Date(evento.occurredAt).toLocaleString("es-AR")} · {evento.summary}
                  </li>
                ))}
              </ul>
              {hayMasEventos ? (
                <button type="button" className="secundario" onClick={verMasEventos}>
                  Ver más
                </button>
              ) : null}
            </>
          )}
        </section>
      ) : null}
    </>
  );
}
