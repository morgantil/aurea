import { useEffect, useState } from "react";
import { buscarPacientes, type Paciente, pesos } from "../api.ts";
import {
  abrirFicha,
  type CampoPlantilla,
  crearFicha,
  enmendarFicha,
  type Ficha,
  type FichaResumen,
  fichasDelPaciente,
  firmarFicha,
  guardarBorrador,
  type Plantilla,
  plantillas,
  textoEstadoFicha,
} from "../api-fichas.ts";
import { Archivos } from "../componentes/Archivos.tsx";
import { Galeria } from "../componentes/Galeria.tsx";
import type { Sesion } from "../sesion.ts";

/**
 * Fichas clínicas.
 *
 * Una ficha firmada no se edita: la pantalla ofrece «Firmar» solo en borradores y, cuando está
 * firmada, muestra el contenido sin campos editables. La regla del backend se ve en la interfaz.
 */
export function Fichas({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Paciente[]>([]);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [lista, setLista] = useState<FichaResumen[]>([]);
  const [plantillasDisponibles, setPlantillas] = useState<Plantilla[]>([]);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [campos, setCampos] = useState<CampoPlantilla[]>([]);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [plantillaElegida, setPlantillaElegida] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [enmendando, setEnmendando] = useState(false);
  const [motivoEnmienda, setMotivoEnmienda] = useState("");

  useEffect(() => {
    plantillas(sesion)
      .then((datos) => setPlantillas(datos.templates))
      .catch(() => setPlantillas([]));
  }, [sesion]);

  useEffect(() => {
    if (consulta.trim().length < 2) {
      setResultados([]);
      return;
    }
    let cancelado = false;
    const temporizador = setTimeout(() => {
      buscarPacientes(sesion, consulta)
        .then((datos) => {
          if (!cancelado) setResultados(datos.patients.slice(0, 6));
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

  async function elegir(candidato: Paciente) {
    setPaciente(candidato);
    setResultados([]);
    setConsulta(candidato.full_name);
    setFicha(null);
    setAviso(null);
    setError(null);
    const datos = await fichasDelPaciente(sesion, candidato.id).catch(() => ({ records: [] }));
    setLista(datos.records);
  }

  async function abrir(recordId: string) {
    setError(null);
    try {
      setEnmendando(false);
      const datos = await abrirFicha(sesion, recordId);
      setFicha(datos);
      setValores(
        Object.fromEntries(
          Object.entries(datos.content ?? {}).map(([clave, valor]) => [clave, String(valor)]),
        ),
      );
      const plantilla = plantillasDisponibles.find((p) => p.id === datos.template_id);
      setCampos(plantilla?.fields.fields ?? []);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir la ficha.");
    }
  }

  function elegirPlantilla(codigo: string) {
    setPlantillaElegida(codigo);
    const plantilla = plantillasDisponibles.find((p) => p.id === codigo);
    setCampos(plantilla?.fields.fields ?? []);
    setValores({});
    setFicha(null);
  }

  async function crear() {
    if (!paciente || !plantillaElegida || !branchId) return;
    setOcupado(true);
    setError(null);
    try {
      const contenido = Object.fromEntries(
        Object.entries(valores).filter(([, valor]) => valor !== ""),
      );
      const { recordId } = await crearFicha(sesion, {
        patientId: paciente.id,
        branchId,
        templateId: plantillaElegida,
        professionalId: sesion.userId,
        content: contenido,
      });
      setAviso("Ficha creada como borrador. Revisá y firmá cuando esté completa.");
      const datos = await fichasDelPaciente(sesion, paciente.id).catch(() => ({ records: [] }));
      setLista(datos.records);
      await abrir(recordId);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la ficha.");
    } finally {
      setOcupado(false);
    }
  }

  async function guardar() {
    if (!ficha) return;
    setOcupado(true);
    setError(null);
    try {
      const contenido = Object.fromEntries(
        Object.entries(valores).filter(([, valor]) => valor !== ""),
      );
      await guardarBorrador(sesion, ficha.id, contenido);
      setAviso("Borrador guardado.");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos guardar.");
    } finally {
      setOcupado(false);
    }
  }

  async function firmar() {
    if (!ficha) return;
    setOcupado(true);
    setError(null);
    try {
      await firmarFicha(sesion, ficha.id);
      setAviso("Ficha firmada. Ya no se puede editar: se enmienda con una versión nueva.");
      await abrir(ficha.id);
      if (paciente) {
        const datos = await fichasDelPaciente(sesion, paciente.id).catch(() => ({ records: [] }));
        setLista(datos.records);
      }
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos firmar.");
    } finally {
      setOcupado(false);
    }
  }

  async function enmendar() {
    if (!ficha) return;
    setOcupado(true);
    setError(null);
    try {
      const contenido = Object.fromEntries(
        Object.entries(valores).filter(([, valor]) => valor !== ""),
      );
      const resultado = await enmendarFicha(sesion, ficha.id, {
        content: contenido,
        reason: motivoEnmienda,
      });
      setAviso(
        `Enmienda guardada como versión ${resultado.versionNumber}. La original queda intacta.`,
      );
      setEnmendando(false);
      setMotivoEnmienda("");
      await abrir(resultado.recordId);
      if (paciente) {
        const datos = await fichasDelPaciente(sesion, paciente.id).catch(() => ({ records: [] }));
        setLista(datos.records);
      }
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos enmendar la ficha.");
    } finally {
      setOcupado(false);
    }
  }

  // son dos permisos distintos: editar los campos y ofrecer acciones de borrador
  const borrador = ficha?.status === "draft";
  const puedeEditarCampos = borrador || enmendando;

  return (
    <>
      <h1>Fichas clínicas</h1>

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

      <section className="tarjeta" aria-labelledby="ficha-paciente">
        <h2 id="ficha-paciente" className="titulo-seccion">
          Paciente
        </h2>
        <div className="campo">
          <label htmlFor="buscar-ficha">Buscar paciente</label>
          <input
            id="buscar-ficha"
            type="search"
            value={consulta}
            onChange={(evento) => {
              setConsulta(evento.target.value);
              if (paciente) setPaciente(null);
            }}
            autoComplete="off"
            placeholder="Nombre, documento o teléfono"
          />
        </div>
        {resultados.length > 0 ? (
          <ul className="lista-simple" aria-label="Resultados">
            {resultados.map((candidato) => (
              <li key={candidato.id}>
                <button
                  type="button"
                  className="secundario chico"
                  onClick={() => void elegir(candidato)}
                >
                  {candidato.full_name}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {paciente ? (
        <section className="tarjeta" aria-labelledby="fichas-lista">
          <h2 id="fichas-lista" className="titulo-seccion">
            Fichas de {paciente.full_name}
          </h2>

          {lista.length === 0 ? (
            <p className="ayuda">Sin fichas todavía. Podés crear la primera abajo.</p>
          ) : (
            <ul className="lista-simple">
              {lista.map((registro) => (
                <li key={registro.id}>
                  <button
                    type="button"
                    className="secundario chico"
                    onClick={() => void abrir(registro.id)}
                  >
                    {registro.template_name} · {textoEstadoFicha(registro.status)} · v
                    {registro.version_number}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className="titulo-seccion" style={{ marginBlockStart: "1.5rem" }}>
            Nueva ficha
          </h3>
          <div className="campo">
            <label htmlFor="plantilla">Plantilla</label>
            <select
              id="plantilla"
              value={plantillaElegida}
              onChange={(evento) => elegirPlantilla(evento.target.value)}
            >
              <option value="">Elegí una plantilla</option>
              {plantillasDisponibles.map((plantilla) => (
                <option key={plantilla.id} value={plantilla.id}>
                  {plantilla.name}
                </option>
              ))}
            </select>
          </div>
        </section>
      ) : null}

      {campos.length > 0 ? (
        <section className="tarjeta" aria-labelledby="campos-ficha">
          <h2 id="campos-ficha" className="titulo-seccion">
            {ficha ? `Ficha ${textoEstadoFicha(ficha.status)}` : "Contenido"}
          </h2>

          {campos.map((campo) => (
            <div className="campo" key={campo.key}>
              <label htmlFor={`campo-${campo.key}`}>
                {campo.label}
                {campo.required ? " (obligatorio)" : ""}
              </label>
              <input
                id={`campo-${campo.key}`}
                type={campo.type === "number" ? "number" : campo.type === "date" ? "date" : "text"}
                value={valores[campo.key] ?? ""}
                onChange={(evento) =>
                  setValores((previo) => ({ ...previo, [campo.key]: evento.target.value }))
                }
                readOnly={Boolean(ficha) && !puedeEditarCampos}
                required={campo.required}
              />
            </div>
          ))}

          <div className="accesos">
            {ficha ? (
              <>
                {borrador ? (
                  <>
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => void guardar()}
                      disabled={ocupado}
                    >
                      Guardar borrador
                    </button>
                    <button type="button" onClick={() => void firmar()} disabled={ocupado}>
                      Firmar ficha
                    </button>
                  </>
                ) : (
                  <>
                    <div className="campo" style={{ flex: "1 1 100%" }}>
                      <label htmlFor="motivo-enmienda">Motivo de la enmienda</label>
                      <input
                        id="motivo-enmienda"
                        type="text"
                        value={motivoEnmienda}
                        onChange={(evento) => setMotivoEnmienda(evento.target.value)}
                        placeholder="la paciente informó una alergia nueva"
                        disabled={!enmendando}
                      />
                      <span className="ayuda">
                        Enmendar crea una versión nueva: la original queda intacta con su firma.
                      </span>
                    </div>
                    {enmendando ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void enmendar()}
                          disabled={ocupado || !motivoEnmienda.trim()}
                        >
                          Guardar enmienda
                        </button>
                        <button
                          type="button"
                          className="secundario"
                          onClick={() => {
                            setEnmendando(false);
                            setMotivoEnmienda("");
                            if (ficha) void abrir(ficha.id);
                          }}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="secundario"
                        onClick={() => setEnmendando(true)}
                      >
                        Enmendar ficha
                      </button>
                    )}
                  </>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => void crear()}
                disabled={ocupado || !plantillaElegida}
              >
                Crear ficha
              </button>
            )}
          </div>
        </section>
      ) : null}

      {paciente ? <Galeria sesion={sesion} patientId={paciente.id} /> : null}

      {paciente ? <Archivos sesion={sesion} ownerType="patient" ownerId={paciente.id} /> : null}

      {paciente ? (
        <p className="ayuda">
          Cuenta corriente del paciente: {pesos("0")} — la ficha clínica no muestra importes por
          diseño.
        </p>
      ) : null}
    </>
  );
}
