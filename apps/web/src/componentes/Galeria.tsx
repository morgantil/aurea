import { useEffect, useRef, useState } from "react";
import {
  compartirFoto,
  crearVersion,
  enlaceDescarga,
  type FotoGaleria,
  galeriaDe,
} from "../api-archivos.ts";
import type { Sesion } from "../sesion.ts";

/** El backend ya antepone "/v1/..."; acá solo se agrega el prefijo del proxy de la API. */
function urlCompleta(url: string): string {
  return `/api${url.replace(/^\/?/, "/")}`;
}

/**
 * Galería de fotos de un paciente (DOC-03), con comparación antes/después (DOC-04) y anotaciones
 * sobre una foto (DOC-05).
 *
 * La galería ya deja una sola miniatura por foto (la versión más reciente, ver `photoGallery` en
 * el backend) — anotar no la duplica.
 */
export function Galeria({ sesion, patientId }: { sesion: Sesion; patientId: string }) {
  const [fotos, setFotos] = useState<FotoGaleria[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [seleccionadas, setSeleccionadas] = useState<string[]>([]);
  const [anotandoId, setAnotandoId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    let cancelado = false;
    void refresco;
    setError(null);
    galeriaDe(sesion, patientId)
      .then(async (datos) => {
        if (cancelado) return;
        setFotos(datos.photos);
        const entradas = await Promise.all(
          datos.photos.map(async (foto) => {
            try {
              const enlace = await enlaceDescarga(sesion, foto.id, 600);
              return [foto.id, urlCompleta(enlace.url)] as const;
            } catch {
              return [foto.id, ""] as const;
            }
          }),
        );
        if (!cancelado) setUrls(Object.fromEntries(entradas));
      })
      .catch((fallo) => {
        if (cancelado) return;
        setFotos([]);
        setError(fallo instanceof Error ? fallo.message : "No pudimos cargar la galería.");
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, patientId, refresco]);

  function alternarSeleccion(id: string) {
    setSeleccionadas((actual) => {
      if (actual.includes(id)) return actual.filter((x) => x !== id);
      if (actual.length >= 2) return [...actual.slice(1), id];
      return [...actual, id];
    });
  }

  async function alternarCompartir(foto: FotoGaleria) {
    setError(null);
    try {
      await compartirFoto(sesion, foto.id, !foto.shared_with_patient);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos actualizar el estado.");
    }
  }

  const comparando = seleccionadas
    .map((id) => fotos.find((foto) => foto.id === id))
    .filter((foto): foto is FotoGaleria => Boolean(foto));

  if (fotos.length === 0 && !error) {
    return (
      <section className="tarjeta" aria-labelledby={`galeria-${patientId}`}>
        <h2 id={`galeria-${patientId}`} className="titulo-seccion">
          Galería
        </h2>
        <p className="ayuda">Sin fotos cargadas.</p>
      </section>
    );
  }

  return (
    <section className="tarjeta" aria-labelledby={`galeria-${patientId}`}>
      <h2 id={`galeria-${patientId}`} className="titulo-seccion">
        Galería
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
        Elegí hasta dos fotos para compararlas lado a lado, o anotá una sin perder el original.
      </p>

      <div className="galeria-grid">
        {fotos.map((foto) => (
          <figure
            key={foto.id}
            className={`galeria-foto${seleccionadas.includes(foto.id) ? " seleccionada" : ""}`}
          >
            <button
              type="button"
              className="galeria-foto-boton"
              onClick={() => alternarSeleccion(foto.id)}
              aria-pressed={seleccionadas.includes(foto.id)}
            >
              {urls[foto.id] ? (
                <img src={urls[foto.id]} alt={foto.doc_type} loading="lazy" />
              ) : (
                <span className="ayuda">Sin vista previa</span>
              )}
            </button>
            <figcaption>
              <strong>{foto.doc_type.replace(/^foto_/, "")}</strong>
              {foto.treatment_name ? <> · {foto.treatment_name}</> : null}
              {foto.version_number > 1 ? <> · anotada</> : null}
              {foto.shared_with_patient ? <> · compartida con el paciente</> : null}
              <br />
              <span className="ayuda">{new Date(foto.created_at).toLocaleDateString()}</span>
            </figcaption>
            <button
              type="button"
              className="chico secundario"
              onClick={() => setAnotandoId(foto.id)}
            >
              Anotar
            </button>{" "}
            <button
              type="button"
              className="chico secundario"
              onClick={() => void alternarCompartir(foto)}
            >
              {foto.shared_with_patient ? "Dejar de compartir" : "Compartir con el paciente"}
            </button>
          </figure>
        ))}
      </div>

      {comparando.length === 2 ? (
        <div className="comparador">
          <h3 className="titulo-seccion">Comparación</h3>
          <div className="comparador-fotos">
            {comparando.map((foto) => (
              <figure key={foto.id} className="comparador-foto">
                <img src={urls[foto.id]} alt={foto.doc_type} />
                <figcaption>
                  {foto.doc_type.replace(/^foto_/, "")} ·{" "}
                  {new Date(foto.created_at).toLocaleDateString()}
                </figcaption>
              </figure>
            ))}
          </div>
          <button type="button" className="chico secundario" onClick={() => setSeleccionadas([])}>
            Cerrar comparación
          </button>
        </div>
      ) : null}

      {anotandoId ? (
        <Anotador
          url={urls[anotandoId] ?? ""}
          guardando={guardando}
          onCancelar={() => setAnotandoId(null)}
          onGuardar={async (contenidoBase64) => {
            setGuardando(true);
            setError(null);
            setAviso(null);
            try {
              await crearVersion(sesion, anotandoId, {
                filename: "anotacion.png",
                contentType: "image/png",
                content: contenidoBase64,
              });
              setAviso("Anotación guardada: la original se conserva como versión anterior.");
              setAnotandoId(null);
              setRefresco((valor) => valor + 1);
            } catch (fallo) {
              setError(fallo instanceof Error ? fallo.message : "No pudimos guardar la anotación.");
            } finally {
              setGuardando(false);
            }
          }}
        />
      ) : null}
    </section>
  );
}

/**
 * Dibuja a mano libre sobre la foto y compone el resultado en un PNG. No es un editor de
 * imágenes: una sola herramienta (línea), sin deshacer ni colores — ver Supuestos de HU-048.
 */
function Anotador({
  url,
  guardando,
  onCancelar,
  onGuardar,
}: {
  url: string;
  guardando: boolean;
  onCancelar: () => void;
  onGuardar: (contenidoBase64: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dibujando = useRef(false);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !url) return;
    const contexto = canvas.getContext("2d");
    if (!contexto) return;

    const imagen = new Image();
    imagen.onload = () => {
      canvas.width = imagen.naturalWidth;
      canvas.height = imagen.naturalHeight;
      contexto.drawImage(imagen, 0, 0);
      setListo(true);
    };
    imagen.src = url;
  }, [url]);

  function posicion(evento: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const escalaX = canvas.width / rect.width;
    const escalaY = canvas.height / rect.height;
    return {
      x: (evento.clientX - rect.left) * escalaX,
      y: (evento.clientY - rect.top) * escalaY,
    };
  }

  function empezar(evento: React.MouseEvent<HTMLCanvasElement>) {
    const contexto = canvasRef.current?.getContext("2d");
    if (!contexto) return;
    const { x, y } = posicion(evento);
    contexto.strokeStyle = "#e11d48";
    contexto.lineWidth = Math.max(3, canvasRef.current ? canvasRef.current.width / 300 : 3);
    contexto.lineCap = "round";
    contexto.beginPath();
    contexto.moveTo(x, y);
    dibujando.current = true;
  }

  function seguir(evento: React.MouseEvent<HTMLCanvasElement>) {
    if (!dibujando.current) return;
    const contexto = canvasRef.current?.getContext("2d");
    if (!contexto) return;
    const { x, y } = posicion(evento);
    contexto.lineTo(x, y);
    contexto.stroke();
  }

  function terminar() {
    dibujando.current = false;
  }

  function guardar() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    onGuardar(dataUrl.slice(dataUrl.indexOf(",") + 1));
  }

  return (
    <div className="anotador">
      <h3 className="titulo-seccion">Anotar foto</h3>
      <p className="ayuda">Dibujá con el mouse. Al guardar, la foto original no se toca.</p>
      <div className="lienzo-envoltura">
        <canvas
          ref={canvasRef}
          className="lienzo-anotacion"
          onMouseDown={empezar}
          onMouseMove={seguir}
          onMouseUp={terminar}
          onMouseLeave={terminar}
        />
      </div>
      <div className="barra">
        <button type="button" onClick={guardar} disabled={!listo || guardando}>
          {guardando ? "Guardando…" : "Guardar anotación"}
        </button>
        <button type="button" className="secundario" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
