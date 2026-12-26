import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  antiguedad,
  anularCobro,
  cuentaCorriente,
  type FilaAntiguedad,
  imputarCobro,
  type MovimientoCuenta,
  reembolsarCobro,
  registrarCobro,
} from "../api-cobros.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import type { Sesion } from "../sesion.ts";

const MEDIOS = [
  { valor: "cash", texto: "Efectivo" },
  { valor: "card", texto: "Tarjeta" },
  { valor: "transfer", texto: "Transferencia" },
];

const TRAMOS: { clave: keyof FilaAntiguedad; texto: string }[] = [
  { clave: "current", texto: "Al día" },
  { clave: "d0_30", texto: "0–30" },
  { clave: "d31_60", texto: "31–60" },
  { clave: "d61_90", texto: "61–90" },
  { clave: "d90_plus", texto: "+90" },
];

/**
 * Cobros: quién debe, cuánto y hace cuánto.
 *
 * La antigüedad se muestra en tramos porque es lo que decide a quién llamar primero: no es lo mismo
 * deber $10.000 de la semana pasada que $10.000 de hace cuatro meses.
 */
export function Cobros({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [datos, setDatos] = useState<{ asOf: string; clients: FilaAntiguedad[] } | null>(null);
  const [seleccionado, setSeleccionado] = useState<FilaAntiguedad | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoCuenta[]>([]);
  const [monto, setMonto] = useState("");
  const [medio, setMedio] = useState("cash");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refresco, setRefresco] = useState(0);
  const [accionPago, setAccionPago] = useState<{
    paymentId: string;
    tipo: "anular" | "reembolsar";
  } | null>(null);
  const [motivoPago, setMotivoPago] = useState("");
  const [montoReembolso, setMontoReembolso] = useState("");

  useEffect(() => {
    // `refresco` es el disparador explícito de recarga; se lee para que la dependencia sea real
    void refresco;
    let cancelado = false;
    setCargando(true);
    antiguedad(sesion)
      .then((resultado) => {
        if (!cancelado) setDatos({ asOf: resultado.asOf, clients: resultado.clients });
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer la deuda.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, refresco]);

  async function abrir(fila: FilaAntiguedad) {
    setSeleccionado(fila);
    setAviso(null);
    setError(null);
    setMonto("");
    setAccionPago(null);
    setMotivoPago("");
    setMontoReembolso("");
    try {
      const cuenta = await cuentaCorriente(sesion, fila.patientId);
      setMovimientos(cuenta.movements.slice(0, 8));
    } catch {
      setMovimientos([]);
    }
  }

  async function confirmarAccionPago() {
    if (!accionPago || !seleccionado) return;
    if (!motivoPago.trim()) {
      setError("El motivo es obligatorio.");
      return;
    }
    setError(null);
    try {
      if (accionPago.tipo === "anular") {
        await anularCobro(sesion, accionPago.paymentId, motivoPago);
        setAviso("Cobro anulado.");
      } else {
        if (!montoReembolso) {
          setError("El importe a reembolsar es obligatorio.");
          return;
        }
        await reembolsarCobro(sesion, accionPago.paymentId, {
          amount: montoReembolso,
          reason: motivoPago,
        });
        setAviso("Reembolso registrado.");
      }
      setAccionPago(null);
      setMotivoPago("");
      setMontoReembolso("");
      const cuenta = await cuentaCorriente(sesion, seleccionado.patientId);
      setMovimientos(cuenta.movements.slice(0, 8));
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar la operación.");
    }
  }

  async function cobrar() {
    if (!seleccionado) return;
    setError(null);
    setAviso(null);
    try {
      const pago = await registrarCobro(sesion, {
        patientId: seleccionado.patientId,
        branchId,
        method: medio,
        amount: monto,
      });
      const imputado = await imputarCobro(sesion, pago.paymentId, {
        patientId: seleccionado.patientId,
        branchId,
      });
      const resto = Number(imputado.unappliedMinor);
      setAviso(
        resto > 0
          ? `Recibo ${imputado.receiptNumber}. Quedaron ${pesos(String(resto))} a favor del paciente.`
          : `Recibo ${imputado.receiptNumber} emitido.`,
      );
      setMonto("");
      setRefresco((valor) => valor + 1);
      setSeleccionado(null);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar el cobro.");
    }
  }

  if (cargando) return <Cargando grande>Cargando cobros…</Cargando>;

  const filas = datos?.clients ?? [];
  const deudaTotal = filas.reduce((suma, fila) => suma + BigInt(fila.total), 0n);

  return (
    <>
      <h1>Cobros</h1>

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

      <section className="tarjeta" aria-labelledby="resumen-cobros">
        <h2 id="resumen-cobros" className="titulo-seccion">
          Deuda pendiente
        </h2>
        <dl className="datos">
          <div className="destacado">
            <dt>Total a cobrar</dt>
            <dd>{pesos(deudaTotal.toString())}</dd>
          </div>
          <div>
            <dt>Clientes con saldo</dt>
            <dd>{filas.length}</dd>
          </div>
        </dl>
      </section>

      {filas.length === 0 ? (
        <div className="vacio">
          <p className="titulo-vacio">Nadie debe nada</p>
          <p className="ayuda">Cuando una venta quede sin cobrar, aparece acá con su antigüedad.</p>
        </div>
      ) : (
        <section className="tabla-envoltura" aria-labelledby="tabla-cobros">
          <table>
            <caption id="tabla-cobros">Antigüedad de la deuda al {datos?.asOf}</caption>
            <thead>
              <tr>
                <th scope="col">Paciente</th>
                {TRAMOS.map((tramo) => (
                  <th key={tramo.clave} scope="col">
                    {tramo.texto}
                  </th>
                ))}
                <th scope="col">Total</th>
                <th scope="col">Cobrar</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.patientId} aria-selected={seleccionado?.patientId === fila.patientId}>
                  <th scope="row">{fila.patientName}</th>
                  {TRAMOS.map((tramo) => (
                    <td key={tramo.clave} data-etiqueta={tramo.texto}>
                      {pesos(fila[tramo.clave] as string)}
                    </td>
                  ))}
                  <td data-etiqueta="Total">
                    <strong>{pesos(fila.total)}</strong>
                  </td>
                  <td data-etiqueta="Cobrar">
                    <button
                      type="button"
                      className="chico secundario"
                      onClick={() => void abrir(fila)}
                    >
                      Cobrar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {seleccionado ? (
        <section
          className="tarjeta"
          aria-labelledby="cobro-titulo"
          style={{ marginBlockStart: "1.5rem" }}
        >
          <h2 id="cobro-titulo" className="titulo-seccion">
            Cobrar a {seleccionado.patientName}
          </h2>
          <p className="ayuda">Debe {pesos(seleccionado.total)}.</p>

          <div className="campo">
            <label htmlFor="monto">Importe a cobrar</label>
            <input
              id="monto"
              name="monto"
              type="text"
              inputMode="decimal"
              value={monto}
              onChange={(evento) => setMonto(evento.target.value)}
              placeholder="450.00"
              required
              aria-describedby="monto-ayuda"
            />
            <span id="monto-ayuda" className="ayuda">
              Si cobrás de más, el excedente queda a favor del paciente.
            </span>
          </div>

          <div className="campo">
            <label htmlFor="medio-cobro">Medio de pago</label>
            <select
              id="medio-cobro"
              value={medio}
              onChange={(evento) => setMedio(evento.target.value)}
            >
              {MEDIOS.map((opcion) => (
                <option key={opcion.valor} value={opcion.valor}>
                  {opcion.texto}
                </option>
              ))}
            </select>
          </div>

          <button type="button" onClick={() => void cobrar()} disabled={!monto || !branchId}>
            Registrar cobro
          </button>

          {movimientos.length > 0 ? (
            <>
              <h3 className="titulo-seccion" style={{ marginBlockStart: "1.5rem" }}>
                Últimos movimientos
              </h3>
              <ul className="lista-simple">
                {movimientos.map((movimiento) => {
                  const paymentId =
                    movimiento.kind === "payment" && movimiento.payment_status === "settled"
                      ? movimiento.source_id
                      : null;
                  return (
                    <li key={movimiento.entry_id}>
                      {movimiento.kind === "sale" ? "Venta" : "Cobro"} ·{" "}
                      {movimiento.debitMinor !== "0"
                        ? `debe ${pesos(movimiento.debitMinor)}`
                        : `paga ${pesos(movimiento.creditMinor)}`}
                      {paymentId ? (
                        <>
                          {" "}
                          <button
                            type="button"
                            className="chico secundario"
                            onClick={() => {
                              setAccionPago({ paymentId, tipo: "anular" });
                              setMotivoPago("");
                              setMontoReembolso("");
                            }}
                          >
                            Anular
                          </button>{" "}
                          <button
                            type="button"
                            className="chico secundario"
                            onClick={() => {
                              setAccionPago({ paymentId, tipo: "reembolsar" });
                              setMotivoPago("");
                              setMontoReembolso("");
                            }}
                          >
                            Reembolsar
                          </button>
                        </>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}

          {accionPago ? (
            <div className="campo" style={{ marginBlockStart: "1rem" }}>
              <h3 className="titulo-seccion">
                {accionPago.tipo === "anular" ? "Anular cobro" : "Reembolsar cobro"}
              </h3>
              {accionPago.tipo === "reembolsar" ? (
                <>
                  <label htmlFor="monto-reembolso">Importe a reembolsar</label>
                  <input
                    id="monto-reembolso"
                    type="text"
                    inputMode="decimal"
                    value={montoReembolso}
                    onChange={(evento) => setMontoReembolso(evento.target.value)}
                    placeholder="100.00"
                  />
                </>
              ) : null}
              <label htmlFor="motivo-pago">Motivo (obligatorio)</label>
              <input
                id="motivo-pago"
                type="text"
                value={motivoPago}
                onChange={(evento) => setMotivoPago(evento.target.value)}
              />
              <div style={{ marginBlockStart: "0.5rem" }}>
                <button type="button" onClick={() => void confirmarAccionPago()}>
                  Confirmar
                </button>{" "}
                <button type="button" className="secundario" onClick={() => setAccionPago(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
