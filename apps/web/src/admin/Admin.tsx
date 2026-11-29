import { useCallback, useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  altaCentro,
  type Centro,
  cambiarEstadoFactura,
  cambiarEstadoPlan,
  centros,
  ErrorAdmin,
  emitirFacturas,
  type FacturaSaaS,
  facturasDelSaas,
  guardarToken,
  leerToken,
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
  const [resumen, setResumen] = useState<ResumenNegocio | null>(null);
  const [catalogo, setCatalogo] = useState<PlanPlataforma[]>([]);
  const [facturas, setFacturas] = useState<FacturaSaaS[]>([]);
  const [motivoAnulacion, setMotivoAnulacion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [altaAbierta, setAltaAbierta] = useState(false);
  const [elegido, setElegido] = useState<Centro | null>(null);

  const cargar = useCallback(async (clave: string) => {
    setCargando(true);
    setError(null);
    try {
      const [datos, numeros, planesDatos] = await Promise.all([
        centros(clave),
        resumenNegocio(clave),
        planes(clave),
      ]);
      setLista(datos);
      setResumen(numeros);
      setCatalogo(planesDatos.planes);
      const facturasDatos = await facturasDelSaas(clave).catch(() => ({ facturas: [] }));
      setFacturas(facturasDatos.facturas);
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
  }, []);

  useEffect(() => {
    if (token) void cargar(token);
  }, [token, cargar]);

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
        </div>

        {cargando ? <p className="ayuda">Cargando centros…</p> : null}

        {!cargando && lista.length === 0 ? (
          <div className="vacio">
            <p className="titulo-vacio">Todavía no hay centros</p>
            <p className="ayuda">El primero que des de alta va a poder ingresar con su correo.</p>
          </div>
        ) : null}

        {lista.length > 0 ? (
          <section className="tabla-envoltura" aria-labelledby="tabla-centros">
            <table>
              <caption id="tabla-centros">Centros con acceso al sistema</caption>
              <thead>
                <tr>
                  <th scope="col">Centro</th>
                  <th scope="col">Dirección</th>
                  <th scope="col">Alta</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Ver</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((centro) => (
                  <tr key={centro.id}>
                    <th scope="row">{centro.name}</th>
                    <td data-etiqueta="Dirección">{centro.host ?? "sin dirección"}</td>
                    <td data-etiqueta="Alta">
                      {centro.created_at
                        ? new Date(centro.created_at).toLocaleDateString("es-AR")
                        : "sin dato"}
                    </td>
                    <td data-etiqueta="Estado">{textoEstado(centro.status)}</td>
                    <td data-etiqueta="Ver">
                      <button
                        type="button"
                        className="chico secundario"
                        onClick={() => setElegido(centro)}
                      >
                        Abrir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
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
        </section>

        <section className="tarjeta" aria-labelledby="alta-centro">
          <h2 id="alta-centro" className="titulo-seccion">
            Dar de alta un centro
          </h2>
          {altaAbierta ? (
            <FormaAlta
              token={token}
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
  const [valor, setValor] = useState("");

  return (
    <div className="admin">
      <main className="admin-cuerpo admin-angosto">
        <h1>AUREA · consola</h1>
        <p className="ayuda">Acceso de superadmin. No es el ingreso de un centro de estética.</p>
        <form
          onSubmit={(evento) => {
            evento.preventDefault();
            if (valor.trim().length >= 20) onIngresar(valor.trim());
          }}
        >
          <div className="campo">
            <label htmlFor="admin-token">Token de superadmin</label>
            <input
              id="admin-token"
              type="password"
              value={valor}
              onChange={(evento) => setValor(evento.target.value)}
              autoComplete="off"
              aria-describedby="admin-token-ayuda"
              required
              minLength={20}
            />
            <p id="admin-token-ayuda" className="ayuda">
              Lo genera el responsable del sistema con <code>tools/db/operator-add.mjs</code>.
            </p>
            <p className="error-msg">Ingresá el token completo, tiene al menos 20 caracteres.</p>
          </div>
          <button type="submit" disabled={valor.trim().length < 20}>
            Ingresar
          </button>
        </form>
      </main>
    </div>
  );
}

function FormaAlta({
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
  const [nombre, setNombre] = useState("");
  const [subdominio, setSubdominio] = useState("");
  const [correo, setCorreo] = useState("");
  const [nombreAdmin, setNombreAdmin] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setOcupado(true);
    onError(null);
    try {
      const datos = await altaCentro(token, {
        name: nombre.trim(),
        subdomain: subdominio.trim(),
        adminEmail: correo.trim(),
        adminName: nombreAdmin.trim(),
      });
      onCreado(
        `Centro creado y activo. Entregá estas credenciales una sola vez: ${datos.admin.email} / ${datos.admin.temporaryPassword}`,
      );
    } catch (fallo) {
      onError(fallo instanceof Error ? fallo.message : "No pudimos crear el centro.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar}>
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
        <label htmlFor="centro-subdominio">Dirección</label>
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
          Minúsculas, números y guiones. Es la dirección con la que entra el centro.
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
