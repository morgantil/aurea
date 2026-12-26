import { useEffect, useState } from "react";
import {
  abrirCaja,
  cajasAbiertas,
  cerrarCaja,
  pesos,
  type ResumenCaja,
  reabrirCaja,
  resumenCaja,
  ultimaCajaCerrada,
} from "../api.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import type { Sesion } from "../sesion.ts";

const MEDIOS: Record<string, string> = {
  cash: "Efectivo",
  card: "Tarjeta",
  transfer: "Transferencia",
  other: "Otro",
};

/**
 * Caja del día: fondo inicial, cobros por medio y cierre con arqueo.
 *
 * El faltante exige motivo escrito: el formulario lo pide **solo cuando corresponde**, en lugar de
 * mostrar un campo obligatorio desde el principio.
 */
export function Caja({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [sesionCaja, setSesionCaja] = useState<string | null>(null);
  const [resumen, setResumen] = useState<ResumenCaja | null>(null);
  const [fondo, setFondo] = useState("0");
  const [contado, setContado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refresco, setRefresco] = useState(0);
  const [cajaCerrada, setCajaCerrada] = useState<{
    cashSessionId: string;
    closedAt: string;
  } | null>(null);
  const [motivoReapertura, setMotivoReapertura] = useState("");

  useEffect(() => {
    // `refresco` es el disparador explícito de recarga; se lee para que la dependencia sea real
    void refresco;
    if (!branchId) return;
    let cancelado = false;
    setCargando(true);
    setError(null);
    (async () => {
      try {
        const abierta = await cajasAbiertas(sesion, branchId);
        if (cancelado) return;
        if (abierta?.cashSessionId) {
          setSesionCaja(abierta.cashSessionId);
          setCajaCerrada(null);
          const datos = await resumenCaja(sesion, abierta.cashSessionId);
          if (!cancelado) setResumen(datos);
        } else {
          setSesionCaja(null);
          setResumen(null);
          const cerrada = await ultimaCajaCerrada(sesion, branchId);
          if (!cancelado) setCajaCerrada(cerrada);
        }
      } catch (fallo) {
        if (!cancelado) {
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer la caja.");
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  async function abrirLaCaja() {
    setError(null);
    setAviso(null);
    try {
      await abrirCaja(sesion, branchId, fondo);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir la caja.");
    }
  }

  async function reabrirLaCaja() {
    if (!cajaCerrada || !motivoReapertura.trim()) return;
    setError(null);
    setAviso(null);
    try {
      await reabrirCaja(sesion, cajaCerrada.cashSessionId, motivoReapertura);
      setAviso("Caja reabierta.");
      setMotivoReapertura("");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos reabrir la caja.");
    }
  }

  const esperado = resumen ? BigInt(resumen.expectedCashMinor) : 0n;
  const contadoEnCentavos = contado
    ? BigInt(Math.round(Number(contado.replace(",", ".")) * 100))
    : null;
  const diferencia = contadoEnCentavos === null ? null : contadoEnCentavos - esperado;
  const falta = diferencia !== null && diferencia < 0n;

  async function cerrar() {
    if (!sesionCaja) return;
    setError(null);
    setAviso(null);
    try {
      const resultado = await cerrarCaja(sesion, sesionCaja, contado, motivo);
      setAviso(
        resultado.kind === "exact"
          ? "Caja cerrada sin diferencias."
          : `Caja cerrada con ${resultado.kind === "short" ? "faltante" : "sobrante"} de ${pesos(resultado.differenceMinor)}.`,
      );
      setContado("");
      setMotivo("");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cerrar la caja.");
    }
  }

  if (cargando) return <Cargando grande>Cargando caja…</Cargando>;

  return (
    <>
      <h1>Caja</h1>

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

      {!sesionCaja ? (
        <section className="tarjeta" aria-labelledby="abrir-titulo">
          <h2 id="abrir-titulo" className="titulo-seccion">
            Abrir caja
          </h2>
          <div className="campo">
            <label htmlFor="fondo">Fondo inicial</label>
            <input
              id="fondo"
              name="fondo"
              type="text"
              inputMode="decimal"
              value={fondo}
              onChange={(e) => setFondo(e.target.value)}
              aria-describedby="fondo-ayuda"
            />
            <span id="fondo-ayuda" className="ayuda">
              El efectivo con el que arranca el día. Se puede dejar en cero.
            </span>
          </div>
          <button type="button" onClick={() => void abrirLaCaja()}>
            Abrir caja
          </button>

          {cajaCerrada ? (
            <div className="campo" style={{ marginBlockStart: "1.5rem" }}>
              <h3 className="titulo-seccion">Reabrir caja</h3>
              <p className="ayuda">
                La última caja de esta sucursal se cerró el{" "}
                {new Date(cajaCerrada.closedAt).toLocaleString()}.
              </p>
              <label htmlFor="motivo-reapertura">Motivo de la reapertura</label>
              <textarea
                id="motivo-reapertura"
                rows={3}
                value={motivoReapertura}
                onChange={(e) => setMotivoReapertura(e.target.value)}
                required
              />
              <button
                type="button"
                className="secundario"
                onClick={() => void reabrirLaCaja()}
                disabled={!motivoReapertura.trim()}
              >
                Reabrir caja
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <>
          <section className="tarjeta" aria-labelledby="resumen-titulo">
            <h2 id="resumen-titulo" className="titulo-seccion">
              Resumen del turno
            </h2>
            <dl className="datos">
              <div>
                <dt>Fondo inicial</dt>
                <dd>{pesos(resumen?.openingMinor)}</dd>
              </div>
              {Object.entries(resumen?.byMethod ?? {}).map(([medio, monto]) => (
                <div key={medio}>
                  <dt>{MEDIOS[medio] ?? medio}</dt>
                  <dd>{pesos(monto)}</dd>
                </div>
              ))}
              <div className="destacado">
                <dt>Efectivo esperado</dt>
                <dd>{pesos(resumen?.expectedCashMinor)}</dd>
              </div>
            </dl>
          </section>

          <section className="tarjeta" aria-labelledby="cierre-titulo">
            <h2 id="cierre-titulo" className="titulo-seccion">
              Cerrar con arqueo
            </h2>

            <div className="campo">
              <label htmlFor="contado">Efectivo contado</label>
              <input
                id="contado"
                name="contado"
                type="text"
                inputMode="decimal"
                value={contado}
                onChange={(e) => setContado(e.target.value)}
                required
                aria-describedby="contado-ayuda"
              />
              <span id="contado-ayuda" className="ayuda">
                Contá el efectivo real de la caja, no lo que debería haber.
              </span>
            </div>

            {diferencia !== null ? (
              <p className={falta ? "error" : "ayuda"} role={falta ? "alert" : undefined}>
                {diferencia === 0n
                  ? "Coincide exactamente."
                  : `${falta ? "Faltan" : "Sobran"} ${pesos(String(diferencia < 0n ? -diferencia : diferencia))}.`}
              </p>
            ) : null}

            {falta ? (
              <div className="campo">
                <label htmlFor="motivo">Motivo del faltante</label>
                <textarea
                  id="motivo"
                  name="motivo"
                  rows={3}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  required
                  aria-describedby="motivo-ayuda"
                />
                <span id="motivo-ayuda" className="ayuda">
                  Sin motivo no se puede cerrar. Queda registrado quién cerró y por qué.
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void cerrar()}
              disabled={!contado || (falta && !motivo.trim())}
            >
              Cerrar caja
            </button>
          </section>
        </>
      )}
    </>
  );
}
