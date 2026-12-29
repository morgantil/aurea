import { useCallback, useEffect, useState } from "react";
import { pesos } from "../api.ts";
import { textoMetrica } from "../api-suscripcion.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import {
  altaCentro,
  type Centro,
  cambiarEstadoFactura,
  cambiarEstadoPlan,
  cancelarAlta,
  centros,
  crearFlag,
  crearPlan,
  ErrorAdmin,
  emitirFacturas,
  type FacturaSaaS,
  type FeatureFlag,
  facturasDelSaas,
  flags,
  guardarToken,
  leerToken,
  loginOperador,
  type OrdenCentros,
  olvidarToken,
  type PlanPlataforma,
  planes,
  type ResumenNegocio,
  resumenNegocio,
  textoEstado,
} from "./api-admin.ts";
import { DetalleCentro } from "./DetalleCentro.tsx";

/**
 * Consola de AUREA (superadmin).
 *
 * Es la herramienta de quien vende el sistema, no la del centro de estética. Vive en `/admin` con su
 * propio token y **no** muestra datos clínicos: solo metadatos de cada negocio.
 */
export function Admin() {
  const [token, setToken] = useState<string | null>(() => leerToken());
  const [lista, setLista] = useState<Centro[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(0);
  const [orden, setOrden] = useState<OrdenCentros>("created_at");
  const TAMANIO_PAGINA = 20;
  const [resumen, setResumen] = useState<ResumenNegocio | null>(null);
  const [catalogo, setCatalogo] = useState<PlanPlataforma[]>([]);
  const [facturas, setFacturas] = useState<FacturaSaaS[]>([]);
  const [listaFlags, setListaFlags] = useState<FeatureFlag[]>([]);
  const [flagAbierto, setFlagAbierto] = useState(false);
  const [motivoAnulacion, setMotivoAnulacion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [altaAbierta, setAltaAbierta] = useState(false);
  const [planAbierto, setPlanAbierto] = useState(false);
  const [elegido, setElegido] = useState<Centro | null>(null);

  const cargar = useCallback(
    async (clave: string) => {
      setCargando(true);
      setError(null);
      try {
        const [datos, numeros, planesDatos] = await Promise.all([
          centros(clave, { limit: TAMANIO_PAGINA, offset: pagina * TAMANIO_PAGINA, sort: orden }),
          resumenNegocio(clave),
          planes(clave),
        ]);
        setLista(datos.tenants);
        setTotal(datos.total);
        setResumen(numeros);
        setCatalogo(planesDatos.planes);
        const facturasDatos = await facturasDelSaas(clave).catch(() => ({ facturas: [] }));
        setFacturas(facturasDatos.facturas);
        const flagsDatos = await flags(clave).catch(() => ({ flags: [] }));
        setListaFlags(flagsDatos.flags);
      } catch (fallo) {
        if (fallo instanceof ErrorAdmin && fallo.status === 401) {
          olvidarToken();
          setToken(null);
          setError("Ese token no sirve. Volvé a ingresar.");
        } else {
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer los centros.");
        }
      } finally {
        setCargando(false);
      }
    },
    [pagina, orden],
  );

  useEffect(() => {
    if (token) void cargar(token);
  }, [token, cargar]);

  async function cancelar(centro: Centro) {
    if (!token) return;
    setError(null);
    setAviso(null);
    try {
      await cancelarAlta(token, centro.id);
      setAviso(`Alta de «${centro.name}» cancelada. El subdominio queda libre.`);
      await cargar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cancelar el alta.");
    }
  }

  async function emitir() {
    if (!token) return;
    setError(null);
    setAviso(null);
    try {
      const r = await emitirFacturas(token);
      setAviso(
        `Facturas emitidas: ${r.emitidas}. Omitidas por ya existir: ${r.omitidas}. Sin plan: ${r.sinPlan}.`,
      );
      await cargar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos emitir las facturas.");
    }
  }

  async function pagarFactura(factura: FacturaSaaS) {
    if (!token) return;
    setError(null);
    setAviso(null);
    try {
      await cambiarEstadoFactura(token, factura.id, "pagar");
      setAviso(`Factura ${factura.number} marcada como pagada.`);
      await cargar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos marcar la factura.");
    }
  }

  async function anularFactura(factura: FacturaSaaS) {
    if (!token) return;
    setError(null);
    setAviso(null);
    try {
      await cambiarEstadoFactura(token, factura.id, "anular", motivoAnulacion.trim());
      setAviso(`Factura ${factura.number} anulada.`);
      setMotivoAnulacion("");
      await cargar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos anular la factura.");
    }
  }

  async function alternarPlan(plan: PlanPlataforma) {
    if (!token) return;
    setError(null);
    setAviso(null);
    try {
      await cambiarEstadoPlan(token, plan.id, !plan.active);
      setAviso(`Plan ${plan.name} ${plan.active ? "desactivado" : "activado"}.`);
      await cargar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cambiar el plan.");
    }
  }

  async function alternarFlag(flag: FeatureFlag) {
    if (!token) return;
    setError(null);
    setAviso(null);
    try {
      await crearFlag(token, {
        key: flag.key,
        enabled: !flag.enabled,
        ...(flag.tenantId ? { tenantId: flag.tenantId } : {}),
      });
      setAviso(`Flag «${flag.key}» ${flag.enabled ? "desactivado" : "activado"}.`);
      await cargar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cambiar el flag.");
    }
  }

  function ingresar(clave: string) {
    guardarToken(clave);
    setToken(clave);
  }

  function salir() {
    olvidarToken();
    setToken(null);
    setLista([]);
  }

  if (!token) return <Ingreso onIngresar={ingresar} />;

  const activos = lista.filter((centro) => centro.status === "active").length;
  const suspendidos = lista.filter((centro) => centro.status === "suspended").length;
  const preparando = lista.length - activos - suspendidos;

  return (
    <div className="admin">
      <header className="admin-cabecera">
        <p className="admin-marca">AUREA · consola</p>
        <button type="button" className="secundario chico" onClick={salir}>
          Salir
        </button>
      </header>

      <main className="admin-cuerpo">
        <h1>Centros</h1>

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

        <div className="kpis">
          <div className="kpi">
            <p className="kpi-etiqueta">Facturación mensual</p>
            <p className="kpi-valor">{pesos(resumen?.mrrMinor ?? "0")}</p>
            <p className="kpi-detalle">precio de lista de los centros activos</p>
          </div>
          <div className="kpi">
            <p className="kpi-etiqueta">Centros</p>
            <p className="kpi-valor">{resumen?.tenants ?? lista.length}</p>
            <p className="kpi-detalle">{resumen?.altasDelMes ?? 0} altas este mes</p>
          </div>
          <div className="kpi">
            <p className="kpi-etiqueta">Activos</p>
            <p className="kpi-valor">{resumen?.activos ?? activos}</p>
            <p className="kpi-detalle">pueden usar el sistema</p>
          </div>
          <div className="kpi">
            <p className="kpi-etiqueta">Sin acceso</p>
            <p className="kpi-valor">
              {(resumen?.suspendidos ?? suspendidos) + (resumen?.fallidos ?? 0)}
            </p>
            <p className="kpi-detalle">
              {preparando > 0
                ? `suspendidos o fallidos · ${preparando} en preparación`
                : "suspendidos o fallidos"}
            </p>
          </div>
          <div className="kpi">
            <p className="kpi-etiqueta">En riesgo</p>
            <p className="kpi-valor">{resumen?.enRiesgo ?? 0}</p>
            <p className="kpi-detalle">sin ingreso en 14 días o con factura vencida</p>
          </div>
        </div>

        {cargando ? <Cargando grande>Cargando centros…</Cargando> : null}

        {!cargando && lista.length === 0 ? (
          <div className="vacio">
            <p className="titulo-vacio">Todavía no hay centros</p>
            <p className="ayuda">El primero que des de alta va a poder ingresar con su correo.</p>
          </div>
        ) : null}

        {lista.length > 0 ? (
          <>
            <div className="campo campo-inline">
              <label htmlFor="orden-centros">Ordenar por</label>
              <select
                id="orden-centros"
                value={orden}
                onChange={(evento) => {
                  setOrden(evento.target.value as OrdenCentros);
                  setPagina(0);
                }}
              >
                <option value="created_at">Alta más reciente</option>
                <option value="mrr">Facturación</option>
                <option value="last_access">Último acceso</option>
              </select>
            </div>
            <section className="tabla-envoltura" aria-labelledby="tabla-centros">
              <table>
                <caption id="tabla-centros">Centros con acceso al sistema</caption>
                <thead>
                  <tr>
                    <th scope="col">Centro</th>
                    <th scope="col">Dirección</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Consumo del mes</th>
                    <th scope="col">Último acceso</th>
                    <th scope="col">Alta</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((centro) => (
                    <tr key={centro.id}>
                      <th scope="row">{centro.name}</th>
                      <td data-etiqueta="Dirección">{centro.host ?? "sin dirección"}</td>
                      <td data-etiqueta="Plan">{centro.plan_name ?? "sin plan"}</td>
                      <td data-etiqueta="Consumo del mes">
                        {centro.usage && centro.usage.length > 0 ? (
                          <ul className="ayuda consumo-lista">
                            {centro.usage.map((uso) => (
                              <li key={uso.metric}>
                                {textoMetrica(uso.metric)}: {uso.used}
                                {uso.limit === null ? "" : ` de ${uso.limit}`}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          "sin datos"
                        )}
                      </td>
                      <td data-etiqueta="Último acceso">
                        {centro.last_access_at
                          ? new Date(centro.last_access_at).toLocaleString("es-AR", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })
                          : "nunca"}
                      </td>
                      <td data-etiqueta="Alta">
                        {centro.created_at
                          ? new Date(centro.created_at).toLocaleDateString("es-AR")
                          : "sin dato"}
                      </td>
                      <td data-etiqueta="Estado">{textoEstado(centro.status)}</td>
                      <td data-etiqueta="Acción">
                        <div className="acciones">
                          <button
                            type="button"
                            className="chico secundario"
                            onClick={() => setElegido(centro)}
                          >
                            Abrir
                          </button>
                          {centro.status === "failed" ? (
                            <button
                              type="button"
                              className="chico secundario"
                              onClick={() => void cancelar(centro)}
                              title="Borra lo que llegó a crearse y libera el subdominio"
                            >
                              Cancelar
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            {total > TAMANIO_PAGINA ? (
              <div className="acciones">
                <button
                  type="button"
                  className="secundario chico"
                  onClick={() => setPagina((p) => Math.max(p - 1, 0))}
                  disabled={pagina === 0}
                >
                  Anterior
                </button>
                <p className="ayuda">
                  Página {pagina + 1} de {Math.ceil(total / TAMANIO_PAGINA)} · {total} centros
                </p>
                <button
                  type="button"
                  className="secundario chico"
                  onClick={() => setPagina((p) => p + 1)}
                  disabled={(pagina + 1) * TAMANIO_PAGINA >= total}
                >
                  Siguiente
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {elegido ? (
          <DetalleCentro token={token} centro={elegido} onCambio={() => void cargar(token)} />
        ) : null}

        <section className="tarjeta" aria-labelledby="facturas-titulo">
          <h2 id="facturas-titulo" className="titulo-seccion">
            Facturación
          </h2>
          <div className="accesos">
            <button type="button" onClick={() => void emitir()}>
              Emitir facturas del mes
            </button>
          </div>
          <p className="ayuda">
            Emite una factura por centro activo con plan. No duplica las que ya existen.
          </p>
          <div className="campo">
            <label htmlFor="motivo-anulacion">Motivo de anulación</label>
            <input
              id="motivo-anulacion"
              type="text"
              value={motivoAnulacion}
              onChange={(evento) => setMotivoAnulacion(evento.target.value)}
              placeholder="se emitió por error"
              aria-describedby="motivo-anulacion-ayuda"
            />
            <p id="motivo-anulacion-ayuda" className="ayuda">
              Necesario para anular. Una factura emitida no se edita: se anula y se emite otra.
            </p>
          </div>
          {facturas.length === 0 ? (
            <p className="ayuda">Todavía no hay facturas emitidas.</p>
          ) : (
            <div className="tabla-envoltura">
              <table>
                <caption>Facturas a los centros</caption>
                <thead>
                  <tr>
                    <th scope="col">Número</th>
                    <th scope="col">Centro</th>
                    <th scope="col">Período</th>
                    <th scope="col">Importe</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {facturas.map((factura) => (
                    <tr key={factura.id}>
                      <th scope="row">{factura.number}</th>
                      <td data-etiqueta="Centro">{factura.tenantName}</td>
                      <td data-etiqueta="Período">{factura.periodStart.slice(0, 7)}</td>
                      <td data-etiqueta="Importe">{pesos(factura.amountMinor)}</td>
                      <td data-etiqueta="Estado">{factura.status}</td>
                      <td data-etiqueta="Acción">
                        {factura.status === "issued" ? (
                          <div className="acciones">
                            <button
                              type="button"
                              className="chico secundario"
                              onClick={() => void pagarFactura(factura)}
                            >
                              Marcar pagada
                            </button>
                            <button
                              type="button"
                              className="chico secundario"
                              onClick={() => void anularFactura(factura)}
                              disabled={motivoAnulacion.trim().length < 5}
                            >
                              Anular
                            </button>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="tarjeta" aria-labelledby="planes-titulo">
          <h2 id="planes-titulo" className="titulo-seccion">
            Planes
          </h2>
          <div className="tabla-envoltura">
            <table>
              <caption>Catálogo de planes</caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Precio</th>
                  <th scope="col">Centros</th>
                  <th scope="col">Límites</th>
                  <th scope="col">Módulos</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {catalogo.map((plan) => (
                  <tr key={plan.id}>
                    <th scope="row">{plan.name}</th>
                    <td data-etiqueta="Precio">{pesos(plan.priceMinor)}</td>
                    <td data-etiqueta="Centros">{plan.centros}</td>
                    <td data-etiqueta="Límites">{plan.limites.length}</td>
                    <td data-etiqueta="Módulos">
                      {plan.modules.length > 0 ? plan.modules.join(", ") : "sin restricción"}
                    </td>
                    <td data-etiqueta="Estado">{plan.active ? "Activo" : "Desactivado"}</td>
                    <td data-etiqueta="Acción">
                      <button
                        type="button"
                        className="chico secundario"
                        onClick={() => void alternarPlan(plan)}
                        disabled={plan.active && plan.centros > 0}
                        title={
                          plan.active && plan.centros > 0
                            ? "No se puede desactivar: hay centros usándolo"
                            : undefined
                        }
                      >
                        {plan.active ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="ayuda">
            Un plan en uso no se puede desactivar: primero hay que mover esos centros a otro plan.
          </p>

          {planAbierto ? (
            <FormaPlan
              token={token}
              onCreado={(mensaje) => {
                setAviso(mensaje);
                setPlanAbierto(false);
                void cargar(token);
              }}
              onCancelar={() => setPlanAbierto(false)}
              onError={setError}
            />
          ) : (
            <button type="button" className="secundario" onClick={() => setPlanAbierto(true)}>
              Nuevo plan
            </button>
          )}
        </section>

        <section className="tarjeta" aria-labelledby="flags-titulo">
          <h2 id="flags-titulo" className="titulo-seccion">
            Feature flags
          </h2>
          {listaFlags.length === 0 ? (
            <p className="ayuda">Todavía no hay flags creados.</p>
          ) : (
            <div className="tabla-envoltura">
              <table>
                <caption>Flags del sistema</caption>
                <thead>
                  <tr>
                    <th scope="col">Clave</th>
                    <th scope="col">Alcance</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {listaFlags.map((flag) => (
                    <tr key={`${flag.key}-${flag.tenantId ?? "global"}`}>
                      <th scope="row">{flag.key}</th>
                      <td data-etiqueta="Alcance">
                        {flag.tenantId
                          ? (lista.find((c) => c.id === flag.tenantId)?.name ?? flag.tenantId)
                          : "Global"}
                      </td>
                      <td data-etiqueta="Estado">{flag.enabled ? "Activo" : "Desactivado"}</td>
                      <td data-etiqueta="Acción">
                        <button
                          type="button"
                          className="chico secundario"
                          onClick={() => void alternarFlag(flag)}
                        >
                          {flag.enabled ? "Desactivar" : "Activar"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="ayuda">
            Un flag con alcance "Global" aplica a todos los negocios salvo que tengan uno propio con
            la misma clave: el de negocio gana por encima del global.
          </p>

          {flagAbierto ? (
            <FormaFlag
              token={token}
              centros={lista}
              onCreado={(mensaje) => {
                setAviso(mensaje);
                setFlagAbierto(false);
                void cargar(token);
              }}
              onCancelar={() => setFlagAbierto(false)}
              onError={setError}
            />
          ) : (
            <button type="button" className="secundario" onClick={() => setFlagAbierto(true)}>
              Nuevo flag
            </button>
          )}
        </section>

        <section className="tarjeta" aria-labelledby="alta-centro">
          <h2 id="alta-centro" className="titulo-seccion">
            Dar de alta un centro
          </h2>
          {altaAbierta ? (
            <FormaAlta
              token={token}
              catalogo={catalogo}
              onCreado={(mensaje) => {
                setAviso(mensaje);
                setAltaAbierta(false);
                void cargar(token);
              }}
              onCancelar={() => setAltaAbierta(false)}
              onError={setError}
            />
          ) : (
            <>
              <button type="button" onClick={() => setAltaAbierta(true)}>
                Nuevo centro
              </button>
              <p className="ayuda">
                Crea el negocio, su sucursal inicial y el administrador, y lo deja activo. La clave
                temporal se muestra una sola vez.
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function Ingreso({ onIngresar }: { onIngresar: (token: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function alEnviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const token = await loginOperador(email.trim(), password);
      onIngresar(token);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos ingresar.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="admin">
      <main className="admin-cuerpo admin-angosto">
        <h1>AUREA · consola</h1>
        <p className="ayuda">Acceso de superadmin. No es el ingreso de un centro de estética.</p>
        <form onSubmit={alEnviar}>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="campo">
            <label htmlFor="admin-email">Usuario</label>
            <input
              id="admin-email"
              type="text"
              value={email}
              onChange={(evento) => setEmail(evento.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="admin-password">Contraseña</label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(evento) => setPassword(evento.target.value)}
              autoComplete="current-password"
              aria-describedby="admin-password-ayuda"
              required
            />
            <p id="admin-password-ayuda" className="ayuda">
              La da de alta el responsable del sistema con <code>tools/db/operator-add.mjs</code>.
            </p>
          </div>
          <button type="submit" disabled={enviando}>
            {enviando ? "Ingresando…" : "Ingresar"}
          </button>
        </form>
      </main>
    </div>
  );
}

function FormaAlta({
  token,
  catalogo,
  onCreado,
  onCancelar,
  onError,
}: {
  token: string;
  catalogo: PlanPlataforma[];
  onCreado: (mensaje: string) => void;
  onCancelar: () => void;
  onError: (mensaje: string | null) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [subdominio, setSubdominio] = useState("");
  const [correo, setCorreo] = useState("");
  const [nombreAdmin, setNombreAdmin] = useState("");
  const [planId, setPlanId] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setOcupado(true);
    setErrorLocal(null);
    onError(null);
    try {
      const datos = await altaCentro(token, {
        name: nombre.trim(),
        subdomain: subdominio.trim(),
        adminEmail: correo.trim(),
        adminName: nombreAdmin.trim(),
        ...(planId ? { planId } : {}),
      });
      onCreado(
        `Centro creado y activo. Entregá estas credenciales una sola vez: ${datos.admin.email} / ${datos.admin.temporaryPassword}`,
      );
    } catch (fallo) {
      setErrorLocal(fallo instanceof Error ? fallo.message : "No pudimos crear el centro.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar}>
      {errorLocal ? (
        <p className="error" role="alert">
          {errorLocal}
        </p>
      ) : null}
      <div className="campo">
        <label htmlFor="centro-nombre">Nombre del centro</label>
        <input
          id="centro-nombre"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          placeholder="Estética Pepito"
          required
        />
      </div>
      <div className="campo">
        <label htmlFor="centro-subdominio">Identificador de acceso</label>
        <input
          id="centro-subdominio"
          value={subdominio}
          onChange={(evento) => setSubdominio(evento.target.value.toLowerCase())}
          placeholder="estetica-pepito"
          pattern="[a-z0-9-]{3,40}"
          aria-describedby="centro-subdominio-ayuda"
          required
        />
        <p id="centro-subdominio-ayuda" className="ayuda">
          Minúsculas, números y guiones (no es la dirección física del local: es la palabra con la
          que el centro entra al sistema, por ejemplo en <code>aurea.app/estetica-pepito</code>).
        </p>
        <p className="error-msg">Usá entre 3 y 40 caracteres: minúsculas, números o guiones.</p>
      </div>
      <div className="campo">
        <label htmlFor="centro-correo">Correo del administrador</label>
        <input
          id="centro-correo"
          type="email"
          value={correo}
          onChange={(evento) => setCorreo(evento.target.value)}
          placeholder="duenio@estetica.com"
          autoComplete="off"
          required
        />
        <p className="ayuda">
          Con ese correo entra el dueño del centro. Se le entrega una clave temporal.
        </p>
      </div>
      <div className="campo">
        <label htmlFor="centro-admin">Nombre del administrador</label>
        <input
          id="centro-admin"
          value={nombreAdmin}
          onChange={(evento) => setNombreAdmin(evento.target.value)}
          placeholder="Pepito Pérez"
          required
        />
      </div>
      <div className="campo">
        <label htmlFor="centro-plan">Plan</label>
        <select
          id="centro-plan"
          value={planId}
          onChange={(evento) => setPlanId(evento.target.value)}
        >
          <option value="">Sin plan (se asigna después)</option>
          {catalogo
            .filter((plan) => plan.active)
            .map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} · {pesos(plan.priceMinor)}
              </option>
            ))}
        </select>
        <p className="ayuda">
          Sin plan, la facturación mensual no cuenta a este centro hasta que se le asigne uno.
        </p>
      </div>
      <div className="accesos">
        <button
          type="submit"
          disabled={
            ocupado ||
            !nombre.trim() ||
            subdominio.trim().length < 3 ||
            !correo.trim() ||
            !nombreAdmin.trim()
          }
        >
          {ocupado ? "Creando…" : "Crear centro"}
        </button>
        <button type="button" className="secundario" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormaFlag({
  token,
  centros: centrosDisponibles,
  onCreado,
  onCancelar,
  onError,
}: {
  token: string;
  centros: Centro[];
  onCreado: (mensaje: string) => void;
  onCancelar: () => void;
  onError: (mensaje: string | null) => void;
}) {
  const [key, setKey] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setOcupado(true);
    onError(null);
    try {
      await crearFlag(token, {
        key: key.trim(),
        enabled,
        ...(tenantId ? { tenantId } : {}),
      });
      onCreado(`Flag «${key.trim()}» creado.`);
    } catch (fallo) {
      onError(fallo instanceof Error ? fallo.message : "No pudimos crear el flag.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar}>
      <div className="campo">
        <label htmlFor="flag-key">Clave</label>
        <input
          id="flag-key"
          value={key}
          onChange={(evento) => setKey(evento.target.value)}
          placeholder="nueva-agenda"
          pattern="[a-z0-9_-]{2,60}"
          aria-describedby="flag-key-ayuda"
          required
        />
        <p id="flag-key-ayuda" className="ayuda">
          Minúsculas, números, guiones o guion bajo. Si ya existe con el mismo alcance, se actualiza
          en vez de duplicarse.
        </p>
      </div>
      <div className="campo">
        <label htmlFor="flag-tenant">Alcance</label>
        <select
          id="flag-tenant"
          value={tenantId}
          onChange={(evento) => setTenantId(evento.target.value)}
        >
          <option value="">Global (todos los negocios)</option>
          {centrosDisponibles.map((centro) => (
            <option key={centro.id} value={centro.id}>
              {centro.name}
            </option>
          ))}
        </select>
      </div>
      <div className="campo campo-inline">
        <label htmlFor="flag-enabled">Valor</label>
        <select
          id="flag-enabled"
          value={enabled ? "on" : "off"}
          onChange={(evento) => setEnabled(evento.target.value === "on")}
        >
          <option value="on">Activado</option>
          <option value="off">Desactivado</option>
        </select>
      </div>
      <div className="accesos">
        <button type="submit" disabled={ocupado || key.trim().length < 2}>
          {ocupado ? "Guardando…" : "Guardar flag"}
        </button>
        <button type="button" className="secundario" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormaPlan({
  token,
  onCreado,
  onCancelar,
  onError,
}: {
  token: string;
  onCreado: (mensaje: string) => void;
  onCancelar: () => void;
  onError: (mensaje: string | null) => void;
}) {
  const [code, setCode] = useState("");
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [moneda, setMoneda] = useState("ARS");
  const [seats, setSeats] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setOcupado(true);
    onError(null);
    try {
      await crearPlan(token, {
        code: code.trim(),
        name: nombre.trim(),
        priceMinor: String(Math.round(Number(precio) * 100)),
        currency: moneda,
        ...(seats.trim() ? { limits: [{ metric: "seats", value: Number(seats) }] } : {}),
      });
      onCreado(`Plan «${nombre.trim()}» creado.`);
    } catch (fallo) {
      onError(fallo instanceof Error ? fallo.message : "No pudimos crear el plan.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar}>
      <div className="campo">
        <label htmlFor="plan-code">Código</label>
        <input
          id="plan-code"
          value={code}
          onChange={(evento) => setCode(evento.target.value.toLowerCase())}
          placeholder="profesional-plus"
          pattern="[a-z0-9_-]{2,40}"
          aria-describedby="plan-code-ayuda"
          required
        />
        <p id="plan-code-ayuda" className="ayuda">
          Minúsculas, números, guiones o guion bajo. No se puede cambiar después.
        </p>
      </div>
      <div className="campo">
        <label htmlFor="plan-nombre">Nombre</label>
        <input
          id="plan-nombre"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          placeholder="Profesional Plus"
          required
        />
      </div>
      <div className="campo">
        <label htmlFor="plan-precio">Precio mensual</label>
        <input
          id="plan-precio"
          type="number"
          min="0"
          step="0.01"
          value={precio}
          onChange={(evento) => setPrecio(evento.target.value)}
          placeholder="15000"
          required
        />
      </div>
      <div className="campo">
        <label htmlFor="plan-moneda">Moneda</label>
        <select
          id="plan-moneda"
          value={moneda}
          onChange={(evento) => setMoneda(evento.target.value)}
        >
          <option value="ARS">ARS</option>
          <option value="USD">USD</option>
          <option value="EUR">EUR</option>
          <option value="BRL">BRL</option>
          <option value="CLP">CLP</option>
          <option value="UYU">UYU</option>
        </select>
      </div>
      <div className="campo">
        <label htmlFor="plan-seats">Límite de usuarios (opcional)</label>
        <input
          id="plan-seats"
          type="number"
          min="0"
          value={seats}
          onChange={(evento) => setSeats(evento.target.value)}
          placeholder="sin límite si se deja vacío"
        />
      </div>
      <div className="accesos">
        <button
          type="submit"
          disabled={ocupado || !code.trim() || !nombre.trim() || !precio.trim()}
        >
          {ocupado ? "Creando…" : "Crear plan"}
        </button>
        <button type="button" className="secundario" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
