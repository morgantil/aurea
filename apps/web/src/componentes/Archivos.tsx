import { useEffect, useState } from "react";
import {
  aBase64,
  archivosDe,
  borrarArchivo,
  type Documento,
  enlaceDescarga,
  subirArchivo,
  tamanio,
} from "../api-archivos.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Archivos de una ficha.
 *
 * La lista de tipos aceptados es del servidor; acá se muestra el error tal cual en lugar de
 * inventar una validación que después no coincida.
 */
export function Archivos({
  sesion,
  ownerType,
  ownerId,
}: {
  sesion: Sesion;
  ownerType: "patient" | "record";
  ownerId: string;
}) {
  const [lista, setLista] = useState<Documento[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    let cancelado = false;
    void refresco;
    archivosDe(sesion, ownerType, ownerId)
      .then((datos) => {
        if (!cancelado) setLista(datos.documents);
      })
      .catch(() => {
        if (!cancelado) setLista([]);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, ownerType, ownerId, refresco]);

  async function subir(evento: React.ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;
    setSubiendo(true);
    setError(null);
    setAviso(null);
    try {
      const contenido = await aBase64(archivo);
      await subirArchivo(sesion, {
        ownerType,
        ownerId,
        filename: archivo.name,
        contentType: archivo.type || "application/octet-stream",
        content: contenido,
      });
      setAviso(`Subido: ${archivo.name}.`);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos subir el archivo.");
    } finally {
      setSubiendo(false);
      evento.target.value = "";
    }
  }

  async function descargar(documento: Documento) {
    setError(null);
    try {
      const enlace = await enlaceDescarga(sesion, documento.id);
      window.open(`/api${enlace.url.replace(/^\/?/, "/")}`, "_blank", "noopener");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir el archivo.");
    }
  }

  async function eliminar(documento: Documento) {
    const motivo = "borrado desde la ficha";
    setError(null);
    setAviso(null);
    try {
      await borrarArchivo(sesion, documento.id, motivo);
      setAviso(`Eliminado: ${documento.filename}.`);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos eliminar el archivo.");
    }
  }

  return (
    <section className="tarjeta" aria-labelledby={`archivos-${ownerId}`}>
      <h2 id={`archivos-${ownerId}`} className="titulo-seccion">
        Archivos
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

      <div className="campo">
        <label htmlFor={`subir-${ownerId}`}>Subir un archivo</label>
        <input
          id={`subir-${ownerId}`}
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp,text/plain,text/csv"
          onChange={(evento) => void subir(evento)}
          disabled={subiendo}
        />
        <span className="ayuda">
          PDF, imágenes, texto o CSV. Hasta 25 MB los documentos y 10 MB las imágenes.
        </span>
      </div>

      {lista.length === 0 ? (
        <p className="ayuda">Sin archivos cargados.</p>
      ) : (
        <ul className="lista-simple">
          {lista.map((documento) => (
            <li key={documento.id}>
              <strong>{documento.filename}</strong> · {tamanio(documento.sizeBytes)} ·{" "}
              <button
                type="button"
                className="chico secundario"
                onClick={() => void descargar(documento)}
              >
                Abrir
              </button>{" "}
              <button
                type="button"
                className="chico secundario"
                onClick={() => void eliminar(documento)}
              >
                Eliminar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
