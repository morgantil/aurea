import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  type AgendaDetallada,
  agendaDetallada,
  type ClientesEnRiesgo,
  type CohortesDeClientes,
  type ConsumoDeInsumos,
  type ControlDeCaja,
  clientesEnRiesgo,
  cobrosPorMedio,
  cohortesDeClientes,
  consumoDeInsumos,
  controlDeCaja,
  type MovimientosDeInsumos,
  mesActual,
  movimientosDeInsumos,
  nombreMes,
  type PrimerasConsultas,
  primerasConsultas,
  type RankingDeClientes,
  type Rentabilidad,
  rankingDeClientes,
  rentabilidad,
  type Tablero,
  tablero,
  textoEstadoTurno,
  textoTipoMovimiento,
} from "../api-reportes.ts";
import type { Sesion } from "../sesion.ts";

const MEDIOS: Record<string, string> = {
  cash: "Efectivo",
  card: "Tarjeta",
  transfer: "Transferencia",
  other: "Otro",
};

/**
 * Reportes del mes.
 *
 * Cada número lleva su comparación o su unidad: un importe suelto no dice nada. La serie diaria se
 * dibuja con barras de CSS y va acompañada del texto, para que no dependa del color.
 */
export function Reportes({ sesion }: { sesion: Sesion }) {
  const [mes, setMes] = useState(mesActual());
  const [datos, setDatos] = useState<Tablero | null>(null);
  const [medios, setMedios] = useState<
    { method: string; amountMinor: string; count: number; share: number }[]
  >([]);
  const [caja, setCaja] = useState<ControlDeCaja | null>(null);
  const [primeras, setPrimeras] = useState<PrimerasConsultas | null>(null);
  const [rentabilidadDelMes, setRentabilidadDelMes] = useState<Rentabilidad | null>(null);
  const [agenda, setAgenda] = useState<AgendaDetallada | null>(null);
  const [consumo, setConsumo] = useState<ConsumoDeInsumos | null>(null);
  const [movimientosInsumos, setMovimientosInsumos] = useState<MovimientosDeInsumos | null>(null);
  const [cohortes, setCohortes] = useState<CohortesDeClientes | null>(null);
  const [enRiesgo, setEnRiesgo] = useState<ClientesEnRiesgo | null>(null);
  const [ranking, setRanking] = useState<RankingDeClientes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setError(null);
    Promise.all([
      tablero(sesion, mes),
      cobrosPorMedio(sesion, mes),
      controlDeCaja(sesion, mes),
      primerasConsultas(sesion, mes),
      rentabilidad(sesion, mes),
      agendaDetallada(sesion, mes),
      consumoDeInsumos(sesion, mes),
      movimientosDeInsumos(sesion, mes),
      cohortesDeClientes(sesion),
      clientesEnRiesgo(sesion),
      rankingDeClientes(sesion, mes),
    ])
      .then(
        ([
          resumen,
          pagos,
          cajaDelMes,
          primerasDelMes,
          rentabilidadMes,
          agendaDelMes,
          consumoDelMes,
          movimientosDelMes,
          cohortesDelMes,
          riesgoDelMes,
          rankingDelMes,
        ]) => {
          if (cancelado) return;
          setDatos(resumen);
          setMedios(pagos.methods);
          setCaja(cajaDelMes);
          setPrimeras(primerasDelMes);
          setRentabilidadDelMes(rentabilidadMes);
          setAgenda(agendaDelMes);
          setConsumo(consumoDelMes);
          setMovimientosInsumos(movimientosDelMes);
          setCohortes(cohortesDelMes);
          setEnRiesgo(riesgoDelMes);
          setRanking(rankingDelMes);
        },
      )
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer los reportes.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, mes]);

  const maximo = datos
    ? datos.revenue.series.reduce((tope, dia) => {
        const valor = Number(dia.amountMinor);
        return valor > tope ? valor : tope;
      }, 0)
    : 0;

  return (
    <>
      <h1>Reportes</h1>

      <div className="barra">
        <div className="campo campo-inline">
          <label htmlFor="mes">Mes</label>
          <input
            id="mes"
            name="mes"
            type="month"
            value={mes}
            onChange={(evento) => setMes(evento.target.value)}
          />
        </div>
        <span className="ayuda">
          {cargando ? "Calculando…" : datos ? nombreMes(mes) : "sin datos"}
          {datos ? ` · comparado con ${nombreMes(datos.previousPeriod.from.slice(0, 7))}` : ""}
        </span>
      </div>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      {datos ? (
        <>
          <div className="kpis">
            <div className="kpi">
              <p className="kpi-etiqueta">Facturado</p>
              <p className="kpi-valor">{pesos(datos.revenue.totalMinor)}</p>
              <p
                className={`kpi-detalle ${datos.revenue.variation.direction === "down" ? "baja" : ""}`}
              >
                {datos.revenue.variation.direction === "flat"
                  ? "igual que el período anterior"
                  : `${datos.revenue.variation.percent > 0 ? "+" : ""}${datos.revenue.variation.percent} % vs. anterior`}
              </p>
            </div>
            <div className="kpi">
              <p className="kpi-etiqueta">Ticket promedio</p>
              <p className="kpi-valor">{pesos(datos.revenue.averageTicketMinor)}</p>
              <p className="kpi-detalle">{datos.revenue.salesCount} ventas</p>
            </div>
            <div className="kpi">
              <p className="kpi-etiqueta">Ausencias</p>
              <p className="kpi-valor">{datos.appointments.noShowRate} %</p>
              <p className="kpi-detalle">
                {datos.appointments.attended} atendidos de {datos.appointments.total}
              </p>
            </div>
            <div className="kpi">
              <p className="kpi-etiqueta">Retención</p>
              <p className="kpi-valor">{datos.retention.retentionRate} %</p>
              <p className="kpi-detalle">
                {datos.retention.returned} de {datos.retention.eligible} volvieron
              </p>
            </div>
            <div className="kpi">
              <p className="kpi-etiqueta">Primeras consultas</p>
              <p className="kpi-valor">{primeras?.count ?? 0}</p>
              <p className="kpi-detalle">pacientes atendidos por primera vez</p>
            </div>
          </div>

          <section className="tarjeta" aria-labelledby="serie-titulo">
            <h2 id="serie-titulo" className="titulo-seccion">
              Facturación por día
            </h2>
            {maximo === 0 ? (
              <p className="ayuda">Sin ventas en el mes.</p>
            ) : (
              <>
                <div className="serie" aria-hidden="true">
                  {datos.revenue.series.map((dia) => (
                    <span
                      key={dia.day}
                      className={`barra-dia ${Number(dia.amountMinor) === 0 ? "vacia" : ""}`}
                      style={{
                        blockSize: `${Math.max((Number(dia.amountMinor) / maximo) * 100, 2)}%`,
                      }}
                      title={`${dia.day}: ${pesos(dia.amountMinor)}`}
                    />
                  ))}
                </div>
                <p className="ayuda">
                  El día de mayor facturación fue {pesos(String(maximo))}. Total del mes:{" "}
                  {pesos(datos.revenue.totalMinor)}.
                </p>
              </>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="servicios-titulo">
            <h2 id="servicios-titulo" className="titulo-seccion">
              Tratamientos más vendidos
            </h2>
            {datos.topServices.length === 0 ? (
              <p className="ayuda">Sin ventas registradas en el mes.</p>
            ) : (
              <ul className="lista-simple">
                {datos.topServices.map((servicio) => (
                  <li key={servicio.description}>
                    {servicio.description} · {pesos(servicio.amountMinor)} · {servicio.count}{" "}
                    venta(s)
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="medios-titulo">
            <h2 id="medios-titulo" className="titulo-seccion">
              Cobros por medio de pago
            </h2>
            {medios.length === 0 ? (
              <p className="ayuda">Sin cobros en el mes.</p>
            ) : (
              <div className="tabla-envoltura">
                <table>
                  <caption>Cobros registrados en {nombreMes(mes)}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Medio</th>
                      <th scope="col">Importe</th>
                      <th scope="col">Cobros</th>
                      <th scope="col">Participación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {medios.map((medio) => (
                      <tr key={medio.method}>
                        <th scope="row">{MEDIOS[medio.method] ?? medio.method}</th>
                        <td data-etiqueta="Importe">{pesos(medio.amountMinor)}</td>
                        <td data-etiqueta="Cobros">{medio.count}</td>
                        <td data-etiqueta="Participación">{medio.share} %</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="rentabilidad-titulo">
            <h2 id="rentabilidad-titulo" className="titulo-seccion">
              Rentabilidad por sesión
            </h2>
            <p className="ayuda">
              Costo = insumos consumidos de cada turno atendido. No incluye la comisión del
              profesional.
            </p>
            {!rentabilidadDelMes || rentabilidadDelMes.sessionsCount === 0 ? (
              <p className="ayuda">Sin turnos atendidos en {nombreMes(mes)}.</p>
            ) : (
              <>
                <p className="ayuda">
                  {rentabilidadDelMes.sessionsCount} sesión(es) · ingreso{" "}
                  {pesos(rentabilidadDelMes.totals.revenueMinor)} · costo{" "}
                  {pesos(rentabilidadDelMes.totals.costMinor)} · ganancia{" "}
                  {pesos(rentabilidadDelMes.totals.profitMinor)} · margen{" "}
                  {rentabilidadDelMes.totals.marginPercent} %
                </p>
                <div className="tabla-envoltura">
                  <table>
                    <caption>Rentabilidad de las sesiones de {nombreMes(mes)}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Paciente</th>
                        <th scope="col">Tratamiento</th>
                        <th scope="col">Ingreso</th>
                        <th scope="col">Costo</th>
                        <th scope="col">Ganancia</th>
                        <th scope="col">Margen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rentabilidadDelMes.sessions.map((fila) => (
                        <tr key={fila.appointmentId}>
                          <th scope="row">{fila.patientName}</th>
                          <td data-etiqueta="Tratamiento">{fila.serviceName}</td>
                          <td data-etiqueta="Ingreso">{pesos(fila.revenueMinor)}</td>
                          <td data-etiqueta="Costo">{pesos(fila.costMinor)}</td>
                          <td data-etiqueta="Ganancia">{pesos(fila.profitMinor)}</td>
                          <td data-etiqueta="Margen">{fila.marginPercent} %</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="caja-titulo">
            <h2 id="caja-titulo" className="titulo-seccion">
              Control de caja
            </h2>
            {!caja || caja.sessionsCount === 0 ? (
              <p className="ayuda">Sin cierres de caja en {nombreMes(mes)}.</p>
            ) : (
              <>
                <p className="ayuda">
                  {caja.sessionsCount} cierre(s) · esperado {pesos(caja.totals.expectedMinor)} ·
                  contado {pesos(caja.totals.countedMinor)} ·{" "}
                  {caja.totals.differenceMinor === "0"
                    ? "sin diferencia acumulada"
                    : `diferencia de ${pesos(caja.totals.differenceMinor)}`}{" "}
                  · {caja.withDifferenceCount} con diferencia
                </p>
                <div className="tabla-envoltura">
                  <table>
                    <caption>Cierres de caja de {nombreMes(mes)}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Sucursal</th>
                        <th scope="col">Cierre</th>
                        <th scope="col">Esperado</th>
                        <th scope="col">Contado</th>
                        <th scope="col">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {caja.sessions.map((fila) => (
                        <tr key={fila.cashSessionId}>
                          <th scope="row">{fila.branchName}</th>
                          <td data-etiqueta="Cierre">
                            {new Date(fila.closedAt).toLocaleString("es-AR")}
                          </td>
                          <td data-etiqueta="Esperado">{pesos(fila.expectedMinor)}</td>
                          <td data-etiqueta="Contado">{pesos(fila.countedMinor)}</td>
                          <td data-etiqueta="Diferencia">
                            {pesos(fila.differenceMinor)}
                            {fila.differenceReason ? ` (${fila.differenceReason})` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="agenda-titulo">
            <h2 id="agenda-titulo" className="titulo-seccion">
              Agenda detallada
            </h2>
            {!agenda || agenda.count === 0 ? (
              <p className="ayuda">Sin turnos en {nombreMes(mes)}.</p>
            ) : (
              <div className="tabla-envoltura">
                <table>
                  <caption>
                    Turnos de {nombreMes(mes)} ({agenda.count})
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Fecha</th>
                      <th scope="col">Paciente</th>
                      <th scope="col">Tratamiento</th>
                      <th scope="col">Profesional</th>
                      <th scope="col">Sucursal</th>
                      <th scope="col">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agenda.appointments.map((turno) => (
                      <tr key={turno.appointmentId}>
                        <th scope="row">
                          {new Date(turno.startsAt).toLocaleString("es-AR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </th>
                        <td data-etiqueta="Paciente">{turno.patientName}</td>
                        <td data-etiqueta="Tratamiento">{turno.serviceName}</td>
                        <td data-etiqueta="Profesional">{turno.professionalName}</td>
                        <td data-etiqueta="Sucursal">{turno.branchName}</td>
                        <td data-etiqueta="Estado">{textoEstadoTurno(turno.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="consumo-insumos-titulo">
            <h2 id="consumo-insumos-titulo" className="titulo-seccion">
              Consumo de insumos
            </h2>
            <p className="ayuda">Egresos de insumos del mes, valuados al costo vigente.</p>
            {!consumo || consumo.products.length === 0 ? (
              <p className="ayuda">Sin consumo de insumos en {nombreMes(mes)}.</p>
            ) : (
              <>
                <p className="ayuda">Total consumido: {pesos(consumo.totalMinor)}.</p>
                <div className="tabla-envoltura">
                  <table>
                    <caption>Consumo de insumos de {nombreMes(mes)}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Insumo</th>
                        <th scope="col">Cantidad</th>
                        <th scope="col">Valorizado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consumo.products.map((fila) => (
                        <tr key={fila.productId}>
                          <th scope="row">{fila.productName}</th>
                          <td data-etiqueta="Cantidad">{fila.quantity}</td>
                          <td data-etiqueta="Valorizado">{pesos(fila.valuedMinor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="movimientos-insumos-titulo">
            <h2 id="movimientos-insumos-titulo" className="titulo-seccion">
              Movimientos de insumos
            </h2>
            {!movimientosInsumos || movimientosInsumos.count === 0 ? (
              <p className="ayuda">Sin movimientos de insumos en {nombreMes(mes)}.</p>
            ) : (
              <div className="tabla-envoltura">
                <table>
                  <caption>
                    Movimientos de {nombreMes(mes)} ({movimientosInsumos.count})
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Fecha</th>
                      <th scope="col">Insumo</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Cantidad</th>
                      <th scope="col">Sucursal</th>
                      <th scope="col">Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movimientosInsumos.movements.map((movimiento) => (
                      <tr key={movimiento.movementId}>
                        <th scope="row">
                          {new Date(movimiento.createdAt).toLocaleString("es-AR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </th>
                        <td data-etiqueta="Insumo">{movimiento.productName}</td>
                        <td data-etiqueta="Tipo">{textoTipoMovimiento(movimiento.kind)}</td>
                        <td data-etiqueta="Cantidad">{movimiento.quantity}</td>
                        <td data-etiqueta="Sucursal">{movimiento.branchName}</td>
                        <td data-etiqueta="Motivo">{movimiento.reason ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="cohortes-titulo">
            <h2 id="cohortes-titulo" className="titulo-seccion">
              Cohortes de alta
            </h2>
            <p className="ayuda">
              Pacientes agrupados por mes de alta, y qué porcentaje volvió alguna vez después.
            </p>
            {!cohortes || cohortes.cohorts.length === 0 ? (
              <p className="ayuda">Sin pacientes dados de alta en los últimos meses.</p>
            ) : (
              <div className="tabla-envoltura">
                <table>
                  <caption>Cohortes de alta de los últimos 12 meses</caption>
                  <thead>
                    <tr>
                      <th scope="col">Mes de alta</th>
                      <th scope="col">Pacientes</th>
                      <th scope="col">Retenidos</th>
                      <th scope="col">% retenido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cohortes.cohorts.map((cohorte) => (
                      <tr key={cohorte.cohortMonth}>
                        <th scope="row">{nombreMes(cohorte.cohortMonth)}</th>
                        <td data-etiqueta="Pacientes">{cohorte.patients}</td>
                        <td data-etiqueta="Retenidos">{cohorte.retained}</td>
                        <td data-etiqueta="% retenido">{cohorte.retainedPercent} %</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="riesgo-titulo">
            <h2 id="riesgo-titulo" className="titulo-seccion">
              Clientes en riesgo
            </h2>
            <p className="ayuda">
              Pacientes activos sin turnos ni presupuestos en los últimos 360 días.
            </p>
            {!enRiesgo || enRiesgo.count === 0 ? (
              <p className="ayuda">Sin pacientes en riesgo.</p>
            ) : (
              <div className="tabla-envoltura">
                <table>
                  <caption>Clientes en riesgo ({enRiesgo.count})</caption>
                  <thead>
                    <tr>
                      <th scope="col">Paciente</th>
                      <th scope="col">Última actividad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enRiesgo.patients.map((paciente) => (
                      <tr key={paciente.patientId}>
                        <th scope="row">{paciente.patientName}</th>
                        <td data-etiqueta="Última actividad">
                          {paciente.lastActivityAt
                            ? new Date(paciente.lastActivityAt).toLocaleDateString("es-AR")
                            : "nunca"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="ranking-clientes-titulo">
            <h2 id="ranking-clientes-titulo" className="titulo-seccion">
              Ranking de clientes por facturación
            </h2>
            {!ranking || ranking.ranking.length === 0 ? (
              <p className="ayuda">Sin facturación en {nombreMes(mes)}.</p>
            ) : (
              <div className="tabla-envoltura">
                <table>
                  <caption>Ranking de {nombreMes(mes)}</caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Paciente</th>
                      <th scope="col">Facturación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.ranking.map((fila) => (
                      <tr key={fila.patientId}>
                        <th scope="row">{fila.rank}</th>
                        <td data-etiqueta="Paciente">{fila.patientName}</td>
                        <td data-etiqueta="Facturación">{pesos(fila.totalMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
