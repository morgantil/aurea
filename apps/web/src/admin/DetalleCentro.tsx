import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  abrirSoporte,
  alternarModulo,
  asignarPlan,
  type Centro,
  cambiarEstado,
  cancelarCierre,
  catalogoModulos,
  cerrarSoporte,
  type DetalleCentro as Detalle,
  detalleCentroCompleto,
  type ErrorDeNegocio,
  erroresDeCentro,
  exportarCentro,
  type ModuloCatalogo,
  type PlanPlataforma,
  type ProrrateoCambioPlan,
  planes,
  previsualizarCambioPlan,
  type SesionSoporte,
  solicitarCierre,
  textoEstado,
} from "./api-admin.ts";

/**
 * Detalle de un centro con la acción de suspender o reactivar.
 *
 * Suspender pide motivo porque es una decisión con consecuencias: deja al cliente sin sistema. El
 * motivo se guarda en la auditoría del negocio, no solo en la cabeza de quien apretó el botón.
 *
 * El operador ve **solo metadatos**: nunca pacientes, turnos ni fichas.
 */
export function DetalleCentro({
  token,
  centro,
  onCambio,
}: {
  token: string;
  centro: Centro;
  onCambio: () => void;
}) {
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  // el estado manda localmente: la recarga del padre no debe revertir lo que la API confirmó
  const [estado, setEstado] = useState(centro.status);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [catalogo, setCatalogo] = useState<PlanPlataforma[]>([]);
  const [planElegido, setPlanElegido] = useState("");
  const [prorrateo, setProrrateo] = useState<ProrrateoCambioPlan | null>(null);
  const [motivoSoporte, setMotivoSoporte] = useState("");
  const [minutos, setMinutos] = useState(30);
  const [sesion, setSesion] = useState<SesionSoporte | null>(null);
  const [catalogoModulosLista, setCatalogoModulosLista] = useState<ModuloCatalogo[]>([]);
  const [modulosHabilitados, setModulosHabilitados] = useState<string[]>([]);
  const [moduloOcupado, setModuloOcupado] = useState<string | null>(null);
  const [closesAt, setClosesAt] = useState<string | null>(null);
  const [confirmacionCierre, setConfirmacionCierre] = useState("");
  const [graceDays, setGraceDays] = useState(30);
  const [confirmacionExportar, setConfirmacionExportar] = useState(false);
  const [errores, setErrores] = useState<ErrorDeNegocio[]>([]);
  const [cursorErrores, setCursorErrores] = useState<string | null>(null);
  const [cargandoErrores, setCargandoErrores] = useState(false);

  useEffect(() => {
    let cancelado = false;
    planes(token)
      .then((datos) => {
        if (cancelado) return;
        setCatalogo(datos.planes);
        const primero = datos.planes.find((plan) => plan.active);
        if (primero) setPlanElegido((valor) => valor || primero.id);
      })
      .catch(() => {
        if (!cancelado) setCatalogo([]);
      });
    return () => {
      cancelado = true;
    };
  }, [token]);

  useEffect(() => {
    if (!planElegido) {
      setProrrateo(null);
      return;
    }
    let cancelado = false;
    previsualizarCambioPlan(token, centro.id, planElegido)
      .then((datos) => {
        if (!cancelado) setProrrateo(datos);
      })
      .catch(() => {
        if (!cancelado) setProrrateo(null);
      });
    return () => {
      cancelado = true;
    };
  }, [token, centro.id, planElegido]);

  useEffect(() => {
    let cancelado = false;
    setDetalle(null);
    setMotivo("");
    setError(null);
    setAviso(null);
    detalleCentroCompleto(token, centro.id)
      .then((datos) => {
        if (!cancelado) {
          setDetalle(datos.tenant);
          setEstado(datos.tenant.status);
          setModulosHabilitados(datos.modules);
          setClosesAt(datos.tenant.closes_at ?? null);
        }
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer el centro.");
      });
    return () => {
      cancelado = true;
    };
  }, [token, centro.id]);

  useEffect(() => {
    let cancelado = false;
    catalogoModulos(token)
      .then((datos) => {
        if (!cancelado) setCatalogoModulosLista(datos.modules);
      })
      .catch(() => {
        if (!cancelado) setCatalogoModulosLista([]);
      });
    return () => {
      cancelado = true;
    };
  }, [token]);

  useEffect(() => {
    let cancelado = false;
    setErrores([]);
    setCursorErrores(null);
    erroresDeCentro(token, centro.id, { limit: 20 })
      .then((datos) => {
        if (!cancelado) {
          setErrores(datos.rows);
          setCursorErrores(datos.nextCursor);
        }
      })
      .catch(() => {
        if (!cancelado) setErrores([]);
      });
    return () => {
      cancelado = true;
    };
  }, [token, centro.id]);

  /** Trae la página siguiente de errores y la agrega a la que ya se ve, sin recargar la lista. */
  async function masErrores() {
    if (!cursorErrores) return;
    setCargandoErrores(true);
    try {
      const datos = await erroresDeCentro(token, centro.id, { limit: 20, cursor: cursorErrores });
      setErrores((actual) => [...actual, ...datos.rows]);
      setCursorErrores(datos.nextCursor);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos traer más errores.");
    } finally {
      setCargandoErrores(false);
    }
  }

  const actual = estado;
  const suspendido = actual === "suspended";

  async function cambiar(siguiente: "active" | "suspended") {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await cambiarEstado(token, centro.id, siguiente, motivo.trim());
      // manda lo que la API confirmó; la recarga del padre no debe pisarlo
      setEstado(siguiente);
      setAviso(
        siguiente === "suspended"
          ? "Centro suspendido. Sus usuarios ya no pueden entrar."
          : "Centro reactivado. Sus usuarios pueden volver a entrar.",
      );
      setMotivo("");
      onCambio();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cambiar el estado.");
    } finally {
      setOcupado(false);
    }
  }

  /**
   * Pide el cierre de cuenta (PLT-11): exige escribir el nombre exacto del centro, igual
   * criterio de confirmación escrita que ya usa la suspensión con su motivo obligatorio — nadie
   * dispara esto por error de doble clic.
   */
  async function pedirCierre() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const resultado = await solicitarCierre(token, centro.id, graceDays);
      setEstado(resultado.status);
      setClosesAt(resultado.closesAt);
      setConfirmacionCierre("");
      setAviso(
        `Cierre solicitado. El negocio se cierra el ${new Date(resultado.closesAt).toLocaleDateString("es-AR")} salvo que se cancele antes.`,
      );
      onCambio();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos pedir el cierre.");
    } finally {
      setOcupado(false);
    }
  }

  async function cancelarCierrePedido() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const resultado = await cancelarCierre(token, centro.id);
      setEstado(resultado.status);
      setClosesAt(null);
      setAviso("Cierre cancelado. El negocio sigue activo.");
      onCambio();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cancelar el cierre.");
    } finally {
      setOcupado(false);
    }
  }

  /** Descarga la exportación completa como un archivo JSON, sin pasar por el servidor de nuevo. */
  async function exportar() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const datos = await exportarCentro(token, centro.id);
      const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = `${centro.name}-export-${datos.exportedAt.slice(0, 10)}.json`;
      enlace.click();
      URL.revokeObjectURL(url);
      setConfirmacionExportar(false);
      setAviso("Exportación descargada.");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos exportar los datos.");
    } finally {
      setOcupado(false);
    }
  }

  async function abrir() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const datos = await abrirSoporte(token, centro.id, motivoSoporte.trim(), minutos);
      setSesion(datos);
      setAviso(`Sesión de soporte abierta como ${datos.userEmail}.`);
      setMotivoSoporte("");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir la sesión de soporte.");
    } finally {
      setOcupado(false);
    }
  }

  async function cerrar() {
    if (!sesion) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await cerrarSoporte(token, centro.id, sesion.sessionId);
      setSesion(null);
      setAviso("Sesión de soporte cerrada.");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cerrar la sesión.");
    } finally {
      setOcupado(false);
    }
  }

  async function asignar() {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const resultado = await asignarPlan(token, centro.id, planElegido);
      setAviso(
        resultado.prorated && resultado.prorated.kind !== "none"
          ? `Plan asignado. ${textoProrrateo(resultado.prorated)}`
          : "Plan asignado. La facturación mensual ya lo cuenta.",
      );
      const datos = await detalleCentroCompleto(token, centro.id);
      setDetalle(datos.tenant);
      setModulosHabilitados(datos.modules);
      onCambio();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos asignar el plan.");
    } finally {
      setOcupado(false);
    }
  }

  /** Activa o desactiva un módulo. Si falta una dependencia, la API rechaza con `PRECONDITION_FAILED`. */
  async function alternar(moduloKey: string, habilitarA: boolean) {
    setModuloOcupado(moduloKey);
    setError(null);
    setAviso(null);
    try {
      await alternarModulo(token, centro.id, moduloKey, habilitarA);
      setModulosHabilitados((actual) =>
        habilitarA ? [...actual, moduloKey] : actual.filter((m) => m !== moduloKey),
      );
      setAviso(`Módulo «${moduloKey}» ${habilitarA ? "activado" : "desactivado"}.`);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cambiar el módulo.");
    } finally {
      setModuloOcupado(null);
    }
  }

  function textoProrrateo(p: {
    amountMinor: string;
    kind: "charge" | "credit" | "none";
    daysRemaining: number;
  }): string {
    if (p.kind === "none") return "No hay diferencia que prorratear.";
    const monto = pesos(p.amountMinor);
    return p.kind === "charge"
      ? `Se cobra ${monto} de diferencia, prorrateado por los ${p.daysRemaining} días que quedan del período.`
      : `Se acredita ${monto} de diferencia, prorrateado por los ${p.daysRemaining} días que quedan del período.`;
  }

  return (
    <section className="tarjeta" aria-labelledby="detalle-centro">
      <h2 id="detalle-centro" className="titulo-seccion">
        {centro.name}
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

      <dl className="datos">
        <div>
          <dt>Dirección</dt>
          <dd>{detalle?.host ?? centro.host ?? "sin dirección"}</dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>{textoEstado(actual)}</dd>
        </div>
        <div>
          <dt>Plan</dt>
          <dd>
            {detalle?.plan_id
              ? (catalogo.find((plan) => plan.id === detalle.plan_id)?.name ?? "plan asignado")
              : "sin plan asignado"}
          </dd>
        </div>
      </dl>

      <div className="campo">
        <label htmlFor="plan-centro">Asignar plan</label>
        <select
          id="plan-centro"
          value={planElegido}
          onChange={(evento) => setPlanElegido(evento.target.value)}
          aria-describedby="plan-centro-ayuda"
        >
          {catalogo
            .filter((plan) => plan.active)
            .map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} · {pesos(plan.priceMinor)}
              </option>
            ))}
        </select>
        <p id="plan-centro-ayuda" className="ayuda">
          El plan define los límites del centro y cuánto suma a la facturación mensual.
        </p>
      </div>

      {prorrateo ? (
        <p className="ayuda" role="status">
          {prorrateo.hasSubscription && prorrateo.prorated
            ? textoProrrateo(prorrateo.prorated)
            : "Este centro no tiene una suscripción propia todavía: no hay período contra el que prorratear, el plan se asigna directo."}
        </p>
      ) : null}

      <div className="accesos">
        <button
          type="button"
          className="secundario"
          onClick={() => void asignar()}
          disabled={ocupado || !planElegido}
        >
          Asignar plan
        </button>
      </div>

      <h3 className="titulo-seccion">Módulos</h3>
      {catalogoModulosLista.length === 0 ? (
        <p className="ayuda">No pudimos leer el catálogo de módulos.</p>
      ) : (
        <div className="tabla-envoltura">
          <table>
            <caption>Módulos habilitados para este negocio</caption>
            <thead>
              <tr>
                <th scope="col">Módulo</th>
                <th scope="col">Depende de</th>
                <th scope="col">Estado</th>
                <th scope="col">Acción</th>
              </tr>
            </thead>
            <tbody>
              {catalogoModulosLista.map((modulo) => {
                const habilitado = modulosHabilitados.includes(modulo.key);
                return (
                  <tr key={modulo.key}>
                    <th scope="row">{modulo.key}</th>
                    <td data-etiqueta="Depende de">
                      {modulo.dependsOn.length > 0 ? modulo.dependsOn.join(", ") : "ninguno"}
                    </td>
                    <td data-etiqueta="Estado">{habilitado ? "Activo" : "Inactivo"}</td>
                    <td data-etiqueta="Acción">
                      <button
                        type="button"
                        className="chico secundario"
                        onClick={() => void alternar(modulo.key, !habilitado)}
                        disabled={moduloOcupado !== null}
                      >
                        {moduloOcupado === modulo.key
                          ? "Guardando…"
                          : habilitado
                            ? "Desactivar"
                            : "Activar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="ayuda">
        Activar un módulo exige que sus dependencias ya estén activas; desactivar uno del que
        depende otro módulo activo se rechaza hasta que se desactive el que depende primero.
      </p>

      <h3 className="titulo-seccion">Errores</h3>
      {errores.length === 0 ? (
        <p className="ayuda">Sin errores registrados para este negocio.</p>
      ) : (
        <div className="tabla-envoltura">
          <table>
            <caption>Errores (5xx) del negocio, el más reciente primero</caption>
            <thead>
              <tr>
                <th scope="col">Cuándo</th>
                <th scope="col">Ruta</th>
                <th scope="col">Estado</th>
                <th scope="col">Código</th>
                <th scope="col">Mensaje</th>
              </tr>
            </thead>
            <tbody>
              {errores.map((fila) => (
                <tr key={fila.id}>
                  <th scope="row">
                    {new Date(fila.occurredAt).toLocaleString("es-AR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </th>
                  <td data-etiqueta="Ruta">
                    {fila.method} {fila.route}
                  </td>
                  <td data-etiqueta="Estado">{fila.status}</td>
                  <td data-etiqueta="Código">{fila.code}</td>
                  <td data-etiqueta="Mensaje">{fila.message ?? "sin mensaje"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cursorErrores ? (
        <div className="accesos">
          <button
            type="button"
            className="secundario chico"
            onClick={() => void masErrores()}
            disabled={cargandoErrores}
          >
            {cargandoErrores ? "Cargando…" : "Ver más errores"}
          </button>
        </div>
      ) : null}

      <h3 className="titulo-seccion">Soporte</h3>
      {sesion ? (
        <>
          <p className="ayuda">
            Sesión abierta como <strong>{sesion.userEmail}</strong>. Vence el{" "}
            {new Date(sesion.expiresAt).toLocaleString("es-AR", {
              dateStyle: "short",
              timeStyle: "short",
            })}
            . Todo lo que hagas queda en la auditoría del centro.
          </p>
          <div className="accesos">
            <button
              type="button"
              className="secundario"
              onClick={() => void cerrar()}
              disabled={ocupado}
            >
              Cerrar sesión de soporte
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="campo">
            <label htmlFor="motivo-soporte">Motivo del soporte</label>
            <input
              id="motivo-soporte"
              type="text"
              value={motivoSoporte}
              onChange={(evento) => setMotivoSoporte(evento.target.value)}
              placeholder="no puede cargar un turno"
              aria-describedby="motivo-soporte-ayuda"
            />
            <p id="motivo-soporte-ayuda" className="ayuda">
              Mínimo 10 letras. Queda registrado junto con la sesión.
            </p>
          </div>
          <div className="campo campo-inline">
            <label htmlFor="minutos-soporte">Duración</label>
            <select
              id="minutos-soporte"
              value={minutos}
              onChange={(evento) => setMinutos(Number(evento.target.value))}
            >
              <option value={15}>15 minutos</option>
              <option value={30}>30 minutos</option>
              <option value={60}>60 minutos</option>
            </select>
          </div>
          <div className="accesos">
            <button
              type="button"
              className="secundario"
              onClick={() => void abrir()}
              disabled={ocupado || motivoSoporte.trim().length < 10}
            >
              Abrir sesión de soporte
            </button>
          </div>
        </>
      )}

      <div className="campo">
        <label htmlFor="motivo-suspension">Motivo</label>
        <input
          id="motivo-suspension"
          type="text"
          value={motivo}
          onChange={(evento) => setMotivo(evento.target.value)}
          placeholder="dejó de pagar la cuota de noviembre"
          aria-describedby="motivo-suspension-ayuda"
        />
        <p id="motivo-suspension-ayuda" className="ayuda">
          Obligatorio para suspender. Queda registrado junto al cambio de estado.
        </p>
      </div>

      <div className="accesos">
        {suspendido ? (
          <button type="button" onClick={() => void cambiar("active")} disabled={ocupado}>
            Reactivar centro
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void cambiar("suspended")}
            disabled={ocupado || !motivo.trim()}
          >
            Suspender centro
          </button>
        )}
      </div>

      {suspendido ? (
        <p className="ayuda">
          Suspendido: los datos siguen completos y no se borra nada. Al reactivar, el cliente entra
          como antes.
        </p>
      ) : (
        <p className="ayuda">
          Suspender no borra datos: el cliente deja de poder entrar hasta que se reactive.
        </p>
      )}

      <h3 className="titulo-seccion">Cierre de cuenta y exportación</h3>

      {actual === "closing" ? (
        <>
          <p className="ayuda" role="status">
            Cierre pedido. Se cierra el{" "}
            {closesAt ? new Date(closesAt).toLocaleDateString("es-AR") : "una fecha ya confirmada"}{" "}
            salvo que se cancele antes de esa fecha.
          </p>
          <div className="accesos">
            <button
              type="button"
              className="secundario"
              onClick={() => void cancelarCierrePedido()}
              disabled={ocupado}
            >
              Cancelar cierre
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="campo campo-inline">
            <label htmlFor="dias-gracia">Días de gracia</label>
            <input
              id="dias-gracia"
              type="number"
              min={0}
              value={graceDays}
              onChange={(evento) => setGraceDays(Number(evento.target.value))}
            />
          </div>
          <div className="campo">
            <label htmlFor="confirmar-cierre">
              Escribí <strong>{centro.name}</strong> para confirmar
            </label>
            <input
              id="confirmar-cierre"
              type="text"
              value={confirmacionCierre}
              onChange={(evento) => setConfirmacionCierre(evento.target.value)}
              aria-describedby="confirmar-cierre-ayuda"
            />
            <p id="confirmar-cierre-ayuda" className="ayuda">
              El negocio no se cierra de una: queda en período de gracia y se puede cancelar en
              cualquier momento antes de que se cumpla el plazo.
            </p>
          </div>
          <div className="accesos">
            <button
              type="button"
              onClick={() => void pedirCierre()}
              disabled={ocupado || confirmacionCierre.trim() !== centro.name}
            >
              Solicitar cierre de cuenta
            </button>
          </div>
        </>
      )}

      <div className="campo campo-inline">
        <label htmlFor="confirmar-exportar">
          <input
            id="confirmar-exportar"
            type="checkbox"
            checked={confirmacionExportar}
            onChange={(evento) => setConfirmacionExportar(evento.target.checked)}
          />{" "}
          Entiendo que esto descarga todos los datos del negocio
        </label>
      </div>
      <div className="accesos">
        <button
          type="button"
          className="secundario"
          onClick={() => void exportar()}
          disabled={ocupado || !confirmacionExportar}
        >
          Exportar datos del negocio
        </button>
      </div>
    </section>
  );
}
