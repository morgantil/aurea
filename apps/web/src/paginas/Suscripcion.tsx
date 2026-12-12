import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  cambiarPlan,
  emitirFactura,
  type Factura,
  facturas,
  type Plan,
  planes,
  type Suscripcion as SuscripcionActual,
  suscribir,
  suscripcion,
  textoEstado,
  textoMetrica,
  type Uso,
  uso,
} from "../api-suscripcion.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import type { Sesion } from "../sesion.ts";

/**
 * Plan y consumo.
 *
 * Muestra el uso real contra los topes del plan —una barra por métrica— y las facturas emitidas.
 * Sin suscripción, permite contratar una.
 */
export function Suscripcion({ sesion }: { sesion: Sesion }) {
  const [catalogo, setCatalogo] = useState<Plan[]>([]);
  const [actual, setActual] = useState<SuscripcionActual | null>(null);
  const [consumos, setConsumos] = useState<Uso[]>([]);
  const [comprobantes, setComprobantes] = useState<Factura[]>([]);
  const [elegido, setElegido] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refresco, setRefresco] = useState(0);
  const [sinSuscripcion, setSinSuscripcion] = useState(false);

  useEffect(() => {
    void refresco;
    let cancelado = false;
    (async () => {
      setCargando(true);
      try {
        const [lista, usoActual, listaFacturas] = await Promise.all([
          planes(sesion),
          uso(sesion),
          facturas(sesion),
        ]);
        if (cancelado) return;
        setCatalogo(lista.plans);
        setConsumos(usoActual.usage);
        setComprobantes(listaFacturas.invoices);
        const primeraOpcion = lista.plans[0];
        if (primeraOpcion) setElegido((valor) => valor || primeraOpcion.code);

        try {
          const sus = await suscripcion(sesion);
          if (!cancelado) setActual(sus);
        } catch {
          if (!cancelado) setSinSuscripcion(true);
        }
      } catch (fallo) {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer el plan.");
      } finally {
        if (!cancelado) setCargando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [sesion, refresco]);

  async function contratar() {
    const plan = catalogo.find((item) => item.code === elegido);
    if (!plan) return;
    setError(null);
    setAviso(null);
    try {
      if (actual) {
        const cambio = await cambiarPlan(sesion, {
          planCode: plan.code,
          price: (Number(plan.priceMinor) / 100).toFixed(2),
        });
        const signo = cambio.prorated.kind === "credit" ? "a favor" : "a cobrar";
        setAviso(
          `Plan cambiado a ${plan.name}. Diferencia ${signo}: ${pesos(cambio.prorated.amountMinor)} por ${cambio.prorated.daysRemaining} día(s).`,
        );
      } else {
        await suscribir(sesion, {
          planCode: plan.code,
          price: (Number(plan.priceMinor) / 100).toFixed(2),
        });
        setAviso(`Suscripción al plan ${plan.name} activada.`);
      }
      setSinSuscripcion(false);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cambiar el plan.");
    }
  }

  async function facturar() {
    setError(null);
    setAviso(null);
    try {
      const factura = await emitirFactura(sesion);
      setAviso(`Factura ${factura.number} emitida por ${pesos(factura.totalMinor)}.`);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos emitir la factura.");
    }
  }

  if (cargando) return <Cargando grande>Cargando plan…</Cargando>;

  return (
    <>
      <h1>Plan y consumo</h1>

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

      <section className="tarjeta" aria-labelledby="plan-actual">
        <h2 id="plan-actual" className="titulo-seccion">
          Plan actual
        </h2>
        {actual ? (
          <dl className="datos">
            <div>
              <dt>Plan</dt>
              <dd>
                {catalogo.find((item) => item.code === actual.plan_code)?.name ?? actual.plan_code}
              </dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{textoEstado(actual.status)}</dd>
            </div>
            <div>
              <dt>Precio</dt>
              <dd>{pesos(actual.price_minor)}</dd>
            </div>
            <div>
              <dt>Período</dt>
              <dd>
                {actual.current_period_start} al {actual.current_period_end}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="ayuda">
            {sinSuscripcion
              ? "Este negocio no tiene suscripción. Elegí un plan abajo para activarlo."
              : "Sin suscripción activa."}
          </p>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="consumo-titulo">
        <h2 id="consumo-titulo" className="titulo-seccion">
          Consumo contra el plan
        </h2>
        {consumos.length === 0 ? (
          <p className="ayuda">Sin datos de consumo.</p>
        ) : (
          <div className="consumos">
            {consumos.map((consumo) => {
              const porcentaje =
                consumo.limit && consumo.limit > 0
                  ? Math.min(Math.round((consumo.used / consumo.limit) * 100), 100)
                  : 0;
              return (
                <div className="consumo" key={consumo.metric}>
                  <div className="consumo-fila">
                    <span>{textoMetrica(consumo.metric)}</span>
                    <span className="ayuda">
                      {consumo.used}
                      {consumo.limit === null ? " · sin tope" : ` de ${consumo.limit}`}
                      {consumo.check.nearLimit ? " · cerca del límite" : null}
                    </span>
                  </div>
                  {consumo.limit === null ? null : (
                    <div className="barra-consumo" role="presentation">
                      <span
                        className={`barra-uso ${
                          !consumo.check.allowed
                            ? "al-limite"
                            : consumo.check.nearLimit
                              ? "cerca-del-limite"
                              : ""
                        }`}
                        style={{ inlineSize: `${porcentaje}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="cambiar-titulo">
        <h2 id="cambiar-titulo" className="titulo-seccion">
          {actual ? "Cambiar de plan" : "Contratar un plan"}
        </h2>
        <div className="campo">
          <label htmlFor="plan">Plan</label>
          <select id="plan" value={elegido} onChange={(evento) => setElegido(evento.target.value)}>
            {catalogo.map((plan) => (
              <option key={plan.code} value={plan.code}>
                {plan.name} · {pesos(plan.priceMinor)} por mes
              </option>
            ))}
          </select>
          {actual ? (
            <span className="ayuda">
              Un cambio a mitad de ciclo se prorratea por los días que faltan.
            </span>
          ) : null}
        </div>
        <button type="button" onClick={() => void contratar()} disabled={!elegido}>
          {actual ? "Cambiar plan" : "Contratar"}
        </button>
      </section>

      <section className="tarjeta" aria-labelledby="facturas-titulo">
        <h2 id="facturas-titulo" className="titulo-seccion">
          Facturas
        </h2>
        {comprobantes.length === 0 ? (
          <p className="ayuda">Todavía no hay facturas emitidas.</p>
        ) : (
          <ul className="lista-simple">
            {comprobantes.map((factura) => (
              <li key={factura.id}>
                {factura.number} · {pesos(factura.totalMinor)} · {textoEstado(factura.status)} ·{" "}
                {factura.period_start} al {factura.period_end}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="secundario"
          onClick={() => void facturar()}
          disabled={!actual}
        >
          Emitir factura del período
        </button>
      </section>
    </>
  );
}
