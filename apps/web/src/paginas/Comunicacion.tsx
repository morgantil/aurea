import { useEffect, useState } from "react";
import { buscarPacientes, type Paciente } from "../api.ts";
import {
  crearPlantilla,
  despachar,
  encolar,
  hiloDeConversacion,
  type Mensaje,
  type MensajeDeHilo,
  mensajesDelPaciente,
  type Plantilla,
  plantillas,
  responderEnHilo,
  textoCanal,
  textoEstado,
} from "../api-comunicacion.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Comunicación: plantillas, envío y registro.
 *
 * La pantalla muestra también los mensajes **suprimidos**: saber que el sistema decidió no molestar
 * es tan importante como saber que envió.
 */
export function Comunicacion({ sesion }: { sesion: Sesion }) {
  const [lista, setLista] = useState<Plantilla[]>([]);
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Paciente[]>([]);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [elegida, setElegida] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [alta, setAlta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);

  // bandeja de conversaciones (COM-08): hilo entrante/saliente de un canal, aparte del historial
  // general de arriba, que mezcla todos los canales sin distinguir quién escribió qué.
  const [canalBandeja, setCanalBandeja] = useState<"whatsapp" | "sms">("whatsapp");
  const [hilo, setHilo] = useState<MensajeDeHilo[]>([]);
  const [textoRespuesta, setTextoRespuesta] = useState("");
  const [enviandoRespuesta, setEnviandoRespuesta] = useState(false);

  useEffect(() => {
    // `refresco` es el disparador explícito de recarga; se lee para que la dependencia sea real
    void refresco;
    plantillas(sesion)
      .then((datos) => {
        setLista(datos.templates);
        const primera = datos.templates[0];
        if (primera) setElegida((actual) => actual || primera.code);
      })
      .catch((fallo: unknown) => {
        setError(fallo instanceof Error ? fallo.message : "No pudimos leer las plantillas.");
      });
  }, [sesion, refresco]);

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

  async function elegir(candidato: Paciente) {
    setPaciente(candidato);
    setResultados([]);
    setConsulta(candidato.full_name);
    const datos = await mensajesDelPaciente(sesion, candidato.id).catch(() => ({ messages: [] }));
    setMensajes(datos.messages);
  }

  useEffect(() => {
    if (!paciente) {
      setHilo([]);
      return;
    }
    hiloDeConversacion(sesion, paciente.id, canalBandeja)
      .then((datos) => setHilo(datos.thread))
      .catch(() => setHilo([]));
  }, [sesion, paciente, canalBandeja]);

  async function responder() {
    if (!paciente || !textoRespuesta.trim()) return;
    setError(null);
    setAviso(null);
    setEnviandoRespuesta(true);
    try {
      const resultado = await responderEnHilo(sesion, paciente.id, canalBandeja, textoRespuesta);
      if (resultado.status === "suppressed") {
        setAviso(`No se envió: ${resultado.reason ?? "sin consentimiento"}.`);
      } else {
        setAviso("Respuesta encolada.");
      }
      setTextoRespuesta("");
      const datos = await hiloDeConversacion(sesion, paciente.id, canalBandeja).catch(() => ({
        thread: [],
      }));
      setHilo(datos.thread);
      // la respuesta también queda en comms.message: el historial general de arriba (todos los
      // canales mezclados) tiene que verla también, no solo el hilo de este canal puntual.
      const historial = await mensajesDelPaciente(sesion, paciente.id).catch(() => ({
        messages: [],
      }));
      setMensajes(historial.messages);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos enviar la respuesta.");
    } finally {
      setEnviandoRespuesta(false);
    }
  }

  async function enviar() {
    if (!paciente || !elegida) return;
    setError(null);
    setAviso(null);
    try {
      const resultado = await encolar(sesion, {
        patientId: paciente.id,
        channel: "email",
        templateCode: elegida,
        vars: variables,
      });
      if (resultado.status === "suppressed") {
        setAviso(`No se envió: ${resultado.reason ?? "sin consentimiento"}.`);
      } else {
        const despacho = await despachar(sesion, 5);
        setAviso(
          `Encolado. Despacho: ${despacho.sent} enviado(s), ${despacho.failed} fallido(s), ${despacho.taken} tomado(s).`,
        );
      }
      const datos = await mensajesDelPaciente(sesion, paciente.id).catch(() => ({ messages: [] }));
      setMensajes(datos.messages);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos enviar el mensaje.");
    }
  }

  async function nuevaPlantilla(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    const datos = new FormData(evento.currentTarget);
    try {
      await crearPlantilla(sesion, {
        code: String(datos.get("codigo") ?? "").trim(),
        channel: String(datos.get("canal") ?? "email"),
        kind: String(datos.get("tipo") ?? "transactional"),
        subject: String(datos.get("asunto") ?? ""),
        body: String(datos.get("cuerpo") ?? ""),
      });
      setAviso("Plantilla creada.");
      setAlta(false);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la plantilla.");
    }
  }

  const plantilla = lista.find((item) => item.code === elegida);
  const marcadores = plantilla
    ? [...plantilla.body.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)].map((m) => m[1])
    : [];
  const unicos = [...new Set(marcadores)].filter((valor): valor is string => Boolean(valor));

  return (
    <>
      <h1>Comunicación</h1>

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
        <button
          type="button"
          className="secundario"
          onClick={() => setAlta((valor) => !valor)}
          aria-expanded={alta}
        >
          {alta ? "Cerrar alta" : "Nueva plantilla"}
        </button>
      </div>

      {alta ? (
        <section className="tarjeta" aria-labelledby="alta-plantilla">
          <h2 id="alta-plantilla" className="titulo-seccion">
            Nueva plantilla
          </h2>
          <form onSubmit={nuevaPlantilla}>
            <div className="campo">
              <label htmlFor="codigo">Código</label>
              <input id="codigo" name="codigo" required placeholder="recordatorio-turno" />
            </div>
            <div className="campo">
              <label htmlFor="cuerpo">Texto</label>
              <textarea
                id="cuerpo"
                name="cuerpo"
                rows={3}
                required
                placeholder="Hola {{nombre}}, te esperamos el {{fecha}}."
              />
              <span className="ayuda">
                Los marcadores usan doble llave, por ejemplo {"{{nombre}}"}.
              </span>
            </div>
            <div className="barra">
              <div className="campo campo-inline">
                <label htmlFor="canal">Canal</label>
                <select id="canal" name="canal" defaultValue="email">
                  <option value="email">Correo</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="sms">SMS</option>
                </select>
              </div>
              <div className="campo campo-inline">
                <label htmlFor="tipo">Tipo</label>
                <select id="tipo" name="tipo" defaultValue="transactional">
                  <option value="transactional">Transaccional</option>
                  <option value="marketing">Marketing</option>
                </select>
              </div>
              <div className="campo campo-inline">
                <label htmlFor="asunto">Asunto</label>
                <input id="asunto" name="asunto" />
              </div>
            </div>
            <button type="submit">Crear plantilla</button>
          </form>
        </section>
      ) : null}

      <section className="tarjeta" aria-labelledby="enviar-titulo">
        <h2 id="enviar-titulo" className="titulo-seccion">
          Enviar a un paciente
        </h2>

        <div className="campo">
          <label htmlFor="buscar-comunicacion">Paciente</label>
          <input
            id="buscar-comunicacion"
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

        {paciente ? (
          <>
            <p className="ayuda" role="status">
              Paciente: <strong>{paciente.full_name}</strong>
            </p>

            <div className="campo">
              <label htmlFor="plantilla">Plantilla</label>
              <select
                id="plantilla"
                value={elegida}
                onChange={(evento) => setElegida(evento.target.value)}
              >
                {lista.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} · {textoCanal(item.channel)} · {item.kind}
                  </option>
                ))}
              </select>
            </div>

            {unicos.map((marcador) => (
              <div className="campo" key={marcador}>
                <label htmlFor={`var-${marcador}`}>{marcador}</label>
                <input
                  id={`var-${marcador}`}
                  value={variables[marcador] ?? ""}
                  onChange={(evento) =>
                    setVariables((previo) => ({ ...previo, [marcador]: evento.target.value }))
                  }
                  required
                />
              </div>
            ))}

            {plantilla?.channel === "email" && !paciente.email ? (
              <p className="error" role="alert">
                Este paciente no tiene correo cargado: cargalo en su ficha antes de enviar.
              </p>
            ) : null}

            <button
              type="button"
              onClick={() => void enviar()}
              disabled={!elegida || (plantilla?.channel === "email" && !paciente.email)}
            >
              Encolar y despachar
            </button>
          </>
        ) : null}
      </section>

      {paciente ? (
        <section className="tarjeta" aria-labelledby="historial-titulo">
          <h2 id="historial-titulo" className="titulo-seccion">
            Mensajes de {paciente.full_name}
          </h2>
          {mensajes.length === 0 ? (
            <p className="ayuda">Todavía no se le envió nada.</p>
          ) : (
            <ul className="lista-simple">
              {mensajes.map((mensaje) => (
                <li key={mensaje.id}>
                  {textoCanal(mensaje.channel)} · {mensaje.template_code ?? "sin plantilla"} ·{" "}
                  <strong>{textoEstado(mensaje.status)}</strong>
                  {mensaje.suppression_reason ? ` — ${mensaje.suppression_reason}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {paciente ? (
        <section className="tarjeta" aria-labelledby="bandeja-titulo">
          <h2 id="bandeja-titulo" className="titulo-seccion">
            Conversación con {paciente.full_name}
          </h2>

          <div className="campo campo-inline">
            <label htmlFor="canal-bandeja">Canal</label>
            <select
              id="canal-bandeja"
              value={canalBandeja}
              onChange={(evento) => setCanalBandeja(evento.target.value as "whatsapp" | "sms")}
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </select>
          </div>

          {hilo.length === 0 ? (
            <p className="ayuda">Todavía no hay mensajes en este canal.</p>
          ) : (
            <ul className="hilo-conversacion" aria-label="Hilo de la conversación">
              {hilo.map((mensaje) => (
                <li
                  key={mensaje.id}
                  className={`burbuja ${mensaje.direction === "inbound" ? "burbuja-entrante" : "burbuja-saliente"}`}
                >
                  <p>{mensaje.body}</p>
                  <span className="ayuda">
                    {mensaje.direction === "inbound" ? "Paciente" : "Negocio"}
                    {mensaje.status ? ` · ${textoEstado(mensaje.status)}` : ""} ·{" "}
                    {new Date(mensaje.createdAt).toLocaleString("es-AR")}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="campo">
            <label htmlFor="respuesta-bandeja">Responder</label>
            <textarea
              id="respuesta-bandeja"
              rows={2}
              value={textoRespuesta}
              onChange={(evento) => setTextoRespuesta(evento.target.value)}
              placeholder="Escribí la respuesta..."
            />
          </div>
          <button
            type="button"
            onClick={() => void responder()}
            disabled={!textoRespuesta.trim() || enviandoRespuesta}
          >
            {enviandoRespuesta ? "Enviando..." : "Responder"}
          </button>
        </section>
      ) : null}
    </>
  );
}
