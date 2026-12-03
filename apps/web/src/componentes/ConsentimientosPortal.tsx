import { useEffect, useState } from "react";
import {
  type ConsentDocumentoDetalle,
  type ConsentDocumentoResumen,
  consentimiento,
  consentimientosVigentes,
  firmarConsentimiento,
} from "../api-portal.ts";

/**
 * Consentimientos con firma versionada (POR-05): cada uno se lee y se firma por separado, la
 * firma queda vinculada a la versión exacta que se mostró.
 */
export function ConsentimientosPortal({ token }: { token: string }) {
  const [lista, setLista] = useState<ConsentDocumentoResumen[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<ConsentDocumentoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    let cancelado = false;
    void refresco;
    consentimientosVigentes(token)
      .then((datos) => {
        if (!cancelado) setLista(datos.consentDocuments);
      })
      .catch(() => {
        if (!cancelado) setLista([]);
      });
    return () => {
      cancelado = true;
    };
  }, [token, refresco]);

  async function abrir(kind: string) {
    setAbierto(kind);
    setDetalle(null);
    setError(null);
    setAviso(null);
    try {
      setDetalle(await consentimiento(token, kind));
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir el consentimiento.");
    }
  }

  async function firmar(kind: string) {
    setOcupado(true);
    setError(null);
    try {
      await firmarConsentimiento(token, kind);
      setAviso("Quedó firmado. Gracias.");
      setAbierto(null);
      setDetalle(null);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar la firma.");
    } finally {
      setOcupado(false);
    }
  }

  const pendientes = lista.filter((item) => !item.signed_by_me);
  if (lista.length === 0) return null;

  return (
    <section className="tarjeta" aria-labelledby="portal-consentimientos">
      <h2 id="portal-consentimientos" className="titulo-seccion">
        Consentimientos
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

      {pendientes.length === 0 ? (
        <p className="ayuda">No tenés consentimientos pendientes de firmar.</p>
      ) : (
        <ul className="lista-simple">
          {pendientes.map((item) => (
            <li key={item.id}>
              {item.title}{" "}
              <button
                type="button"
                className="chico secundario"
                onClick={() => void abrir(item.kind)}
              >
                Leer y firmar
              </button>
            </li>
          ))}
        </ul>
      )}

      {abierto && detalle ? (
        <div className="barra">
          <p>{detalle.body}</p>
          <button type="button" disabled={ocupado} onClick={() => void firmar(abierto)}>
            Firmar
          </button>
          <button type="button" className="secundario" onClick={() => setAbierto(null)}>
            Cerrar
          </button>
        </div>
      ) : null}
    </section>
  );
}
