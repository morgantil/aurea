import { useEffect, useState } from "react";
import {
  bitacoraRetencion,
  type EntradaRetencion,
  politicaRetencion,
  textoAccion,
  type Vencimiento,
  vencimientos,
} from "../api-auditoria.ts";
import { mesActual } from "../api-reportes.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import type { Sesion } from "../sesion.ts";

/**
 * Auditoría y retención.
 *
 * Muestra los plazos legales por entidad, qué datos están vencidos y la bitácora de lo que el
 * sistema hizo con ellos. Es la pantalla que se mira cuando alguien pregunta «¿qué pasó con esto?».
 */
export function Auditoria({ sesion }: { sesion: Sesion }) {
  const [politicas, setPoliticas] = useState<
    { entity: string; retention_months: number; action: string; legal_basis: string }[]
  >([]);
  const [vencidos, setVencidos] = useState<Vencimiento[]>([]);
  const [bitacora, setBitacora] = useState<EntradaRetencion[]>([]);
  const [asOf, setAsOf] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCargando(true);
      try {
        const [lista, vencimiento, log] = await Promise.all([
          politicaRetencion(sesion),
          vencimientos(sesion),
          bitacoraRetencion(sesion),
        ]);
        if (cancelado) return;
        setPoliticas(lista.policies);
        setVencidos(vencimiento.items);
        setAsOf(vencimiento.asOf);
        setBitacora(log.entries);
      } catch (fallo) {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer la auditoría.");
      } finally {
        if (!cancelado) setCargando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [sesion]);

  if (cargando) return <Cargando grande>Cargando auditoría…</Cargando>;

  const elegibles = vencidos.filter((fila) => fila.eligible).length;

  return (
    <>
      <h1>Auditoría y retención</h1>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="kpis">
        <div className="kpi">
          <p className="kpi-etiqueta">Plazos definidos</p>
          <p className="kpi-valor">{politicas.length}</p>
          <p className="kpi-detalle">con fundamento legal escrito</p>
        </div>
        <div className="kpi">
          <p className="kpi-etiqueta">Datos vencidos</p>
          <p className="kpi-valor">{elegibles}</p>
          <p className="kpi-detalle">al {asOf || mesActual()}</p>
        </div>
        <div className="kpi">
          <p className="kpi-etiqueta">Acciones registradas</p>
          <p className="kpi-valor">{bitacora.length}</p>
          <p className="kpi-detalle">bitácora de solo inserción</p>
        </div>
      </div>

      <section className="tarjeta" aria-labelledby="plazos-titulo">
        <h2 id="plazos-titulo" className="titulo-seccion">
          Plazos de conservación
        </h2>
        {politicas.length === 0 ? (
          <p className="ayuda">Sin políticas definidas.</p>
        ) : (
          <ul className="lista-simple">
            {politicas.map((politica) => (
              <li key={politica.entity}>
                <strong>{politica.entity}</strong> · {politica.retention_months} meses ·{" "}
                {textoAccion(politica.action)} · {politica.legal_basis}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="vencidos-titulo">
        <h2 id="vencidos-titulo" className="titulo-seccion">
          Qué se podría tratar
        </h2>
        {vencidos.length === 0 ? (
          <p className="ayuda">
            No hay datos con el plazo cumplido. Nada que purgar ni anonimizar por ahora.
          </p>
        ) : (
          <div className="tabla-envoltura">
            <table>
              <caption>Evaluación al {asOf}</caption>
              <thead>
                <tr>
                  <th scope="col">Entidad</th>
                  <th scope="col">Última actividad</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {vencidos.slice(0, 12).map((fila, indice) => (
                  <tr key={`${fila.entity}-${fila.patientId ?? indice}`}>
                    <th scope="row">{fila.entity}</th>
                    <td data-etiqueta="Última actividad">{fila.lastActivity}</td>
                    <td data-etiqueta="Acción">{textoAccion(fila.action)}</td>
                    <td data-etiqueta="Resultado">
                      {fila.eligible ? "Listo para tratar" : (fila.reason ?? "no corresponde")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="bitacora-titulo">
        <h2 id="bitacora-titulo" className="titulo-seccion">
          Bitácora de retención
        </h2>
        {bitacora.length === 0 ? (
          <p className="ayuda">Todavía no hubo acciones de retención.</p>
        ) : (
          <ul className="lista-simple">
            {bitacora.slice(0, 15).map((entrada) => (
              <li
                key={`${entrada.action}-${entrada.created_at}-${entrada.detail ?? "sin-detalle"}`}
              >
                {textoAccion(entrada.action)} · {entrada.entity} · {entrada.detail ?? "sin detalle"}{" "}
                ·{" "}
                {new Date(entrada.created_at).toLocaleString("es-AR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
