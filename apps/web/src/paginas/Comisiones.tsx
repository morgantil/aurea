import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  type ComisionPendiente,
  comisionesPendientes,
  crearRegla,
  type Liquidacion,
  liquidaciones,
  liquidar,
  type MetodoPago,
  type Profesional,
  pagarLiquidacion,
  porcentaje,
  profesionales,
  type Regla,
  reglas,
} from "../api-comisiones.ts";
import { mesActual, nombreMes } from "../api-reportes.ts";
import { servicios } from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Comisiones y liquidación.
 *
 * El profesional ve lo devengado y lo liquidado sin planilla aparte. La liquidación es quincenal,
 * que es como se paga en la mayoría de los consultorios.
 */
export function Comisiones({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [lista, setLista] = useState<Profesional[]>([]);
  const [elegido, setElegido] = useState("");
  const [reglasDel, setReglasDel] = useState<Regla[]>([]);
  const [pendientes, setPendientes] = useState<ComisionPendiente[]>([]);
  const [historial, setHistorial] = useState<Liquidacion[]>([]);
  const [porcentajeNuevo, setPorcentajeNuevo] = useState("30");
  const [alcance, setAlcance] = useState<"all" | "service">("all");
  const [servicioElegido, setServicioElegido] = useState("");
  const [catalogo, setCatalogo] = useState<{ id: string; name: string }[]>([]);
  const [mes, setMes] = useState(mesActual());
  const [quincena, setQuincena] = useState<1 | 2>(1);
  const [metodoPago, setMetodoPago] = useState<Record<string, MetodoPago>>({});
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    profesionales(sesion)
      .then((datos) => {
        setLista(datos.professionals);
        const primero = datos.professionals[0];
        if (primero) setElegido((actual) => actual || primero.id);
      })
      .catch((fallo: unknown) => {
        setError(fallo instanceof Error ? fallo.message : "No pudimos leer los profesionales.");
      });
  }, [sesion]);

  useEffect(() => {
    if (!branchId) return;
    servicios(sesion, branchId)
      .then((datos) => {
        setCatalogo(datos.services);
        const primero = datos.services[0];
        if (primero) setServicioElegido((valor) => valor || primero.id);
      })
      .catch(() => setCatalogo([]));
  }, [sesion, branchId]);

  useEffect(() => {
    if (!elegido) return;
    void refresco;
    let cancelado = false;
    Promise.all([
      reglas(sesion, elegido),
      comisionesPendientes(sesion, elegido),
      liquidaciones(sesion, elegido),
    ])
      .then(([r, c, l]) => {
        if (cancelado) return;
        setReglasDel(r.rules);
        setPendientes(c.commissions);
        setHistorial(l.settlements);
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer las comisiones.");
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, elegido, refresco]);

  const totalPendiente = pendientes.reduce((suma, fila) => suma + BigInt(fila.amountMinor), 0n);

  async function agregarRegla() {
    if (!elegido) return;
    setError(null);
    setAviso(null);
    try {
      const puntos = Math.round(Number(porcentajeNuevo) * 100);
      await crearRegla(sesion, {
        professionalId: elegido,
        kind: "percent",
        value: puntos,
        ...(alcance === "service" ? { serviceId: servicioElegido } : {}),
      });
      const nombreServicio = catalogo.find((item) => item.id === servicioElegido)?.name;
      setAviso(
        alcance === "service"
          ? `Regla del ${porcentajeNuevo} % para ${nombreServicio ?? "el tratamiento"} agregada.`
          : `Regla del ${porcentajeNuevo} % agregada.`,
      );
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la regla.");
    }
  }

  async function liquidarQuincena() {
    if (!elegido) return;
    setError(null);
    setAviso(null);
    try {
      const resultado = await liquidar(sesion, elegido, mes, quincena);
      setAviso(
        `Liquidación emitida por ${pesos(resultado.totalMinor)} (${resultado.count} turno(s)).`,
      );
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos liquidar.");
    }
  }

  async function pagar(settlementId: string) {
    setError(null);
    setAviso(null);
    try {
      await pagarLiquidacion(sesion, settlementId, metodoPago[settlementId] ?? "transfer");
      setAviso("Liquidación pagada y asentada en el libro mayor.");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar el pago.");
    }
  }

  return (
    <>
      <h1>Comisiones</h1>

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

      {lista.length === 0 ? (
        <div className="vacio">
          <p className="titulo-vacio">Sin profesionales</p>
          <p className="ayuda">
            Cuando haya profesionales cargados vas a poder definir sus comisiones.
          </p>
        </div>
      ) : (
        <>
          <section className="tarjeta" aria-labelledby="profesional-titulo">
            <h2 id="profesional-titulo" className="titulo-seccion">
              Profesional
            </h2>
            <div className="campo">
              <label htmlFor="profesional">Elegí a quién liquidar</label>
              <select
                id="profesional"
                value={elegido}
                onChange={(evento) => setElegido(evento.target.value)}
              >
                {lista.map((profesional) => (
                  <option key={profesional.id} value={profesional.id}>
                    {profesional.full_name}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <div className="kpis">
            <div className="kpi">
              <p className="kpi-etiqueta">Pendiente de liquidar</p>
              <p className="kpi-valor">{pesos(totalPendiente.toString())}</p>
              <p className="kpi-detalle">{pendientes.length} turno(s) devengados</p>
            </div>
            <div className="kpi">
              <p className="kpi-etiqueta">Reglas activas</p>
              <p className="kpi-valor">{reglasDel.length}</p>
              <p className="kpi-detalle">se aplica la más específica</p>
            </div>
          </div>

          <section className="tarjeta" aria-labelledby="reglas-titulo">
            <h2 id="reglas-titulo" className="titulo-seccion">
              Reglas de comisión
            </h2>
            {reglasDel.length === 0 ? (
              <p className="ayuda">Sin reglas: los turnos atendidos no devengan comisión.</p>
            ) : (
              <ul className="lista-simple">
                {reglasDel.map((regla) => (
                  <li key={regla.id}>
                    {regla.kind === "percent" ? porcentaje(regla.value) : pesos(regla.value)} ·{" "}
                    {regla.scope === "all"
                      ? "todos los servicios"
                      : (catalogo.find((item) => item.id === regla.service_id)?.name ??
                        "un tratamiento")}{" "}
                    · desde {regla.valid_from}
                  </li>
                ))}
              </ul>
            )}

            <div className="barra">
              <div className="campo campo-inline">
                <label htmlFor="nuevo-porcentaje">Nueva regla (%)</label>
                <input
                  id="nuevo-porcentaje"
                  type="number"
                  min={0}
                  max={100}
                  value={porcentajeNuevo}
                  onChange={(evento) => setPorcentajeNuevo(evento.target.value)}
                />
              </div>
              <div className="campo campo-inline">
                <label htmlFor="alcance-regla">Alcance</label>
                <select
                  id="alcance-regla"
                  value={alcance}
                  onChange={(evento) =>
                    setAlcance(evento.target.value === "service" ? "service" : "all")
                  }
                >
                  <option value="all">Todos los servicios</option>
                  <option value="service">Un tratamiento</option>
                </select>
              </div>
              {alcance === "service" ? (
                <div className="campo campo-inline" style={{ flex: "1 1 12rem" }}>
                  <label htmlFor="servicio-regla">Tratamiento</label>
                  <select
                    id="servicio-regla"
                    value={servicioElegido}
                    onChange={(evento) => setServicioElegido(evento.target.value)}
                  >
                    {catalogo.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <button type="button" className="secundario" onClick={() => void agregarRegla()}>
                {alcance === "service" ? "Agregar regla del tratamiento" : "Agregar regla general"}
              </button>
            </div>
          </section>

          <section className="tarjeta" aria-labelledby="liquidar-titulo">
            <h2 id="liquidar-titulo" className="titulo-seccion">
              Liquidar quincena
            </h2>
            <div className="barra">
              <div className="campo campo-inline">
                <label htmlFor="mes-liquidacion">Mes</label>
                <input
                  id="mes-liquidacion"
                  type="month"
                  value={mes}
                  onChange={(evento) => setMes(evento.target.value)}
                />
              </div>
              <div className="campo campo-inline">
                <label htmlFor="quincena">Quincena</label>
                <select
                  id="quincena"
                  value={quincena}
                  onChange={(evento) => setQuincena(Number(evento.target.value) === 2 ? 2 : 1)}
                >
                  <option value={1}>Primera (1 al 15)</option>
                  <option value={2}>Segunda (16 al fin de mes)</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => void liquidarQuincena()}
                disabled={pendientes.length === 0}
              >
                Liquidar {nombreMes(mes)}
              </button>
            </div>
            <p className="ayuda">
              Sin comisiones pendientes en el período, no se puede emitir la liquidación.
            </p>

            <h3 className="titulo-seccion" style={{ marginBlockStart: "1.5rem" }}>
              Liquidaciones emitidas
            </h3>
            {historial.length === 0 ? (
              <p className="ayuda">Todavía no hay liquidaciones.</p>
            ) : (
              <ul className="lista-simple">
                {historial.map((fila) => (
                  <li key={fila.id} className="barra">
                    <span>
                      {fila.period_start} al {fila.period_end} · {pesos(fila.totalMinor)} ·{" "}
                      {fila.status === "paid" ? `pagada (${fila.payment_method})` : fila.status}
                    </span>
                    {fila.status === "issued" ? (
                      <span className="campo campo-inline">
                        <select
                          aria-label={`Medio de pago de la liquidación del ${fila.period_start}`}
                          value={metodoPago[fila.id] ?? "transfer"}
                          onChange={(evento) =>
                            setMetodoPago((actual) => ({
                              ...actual,
                              [fila.id]: evento.target.value as MetodoPago,
                            }))
                          }
                        >
                          <option value="transfer">Transferencia</option>
                          <option value="cash">Efectivo</option>
                          <option value="other">Otro</option>
                        </select>
                        <button
                          type="button"
                          className="secundario"
                          onClick={() => void pagar(fila.id)}
                        >
                          Pagar
                        </button>
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
