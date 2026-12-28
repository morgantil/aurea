import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  ajustar,
  consumirLote,
  crearProducto,
  crearProveedor,
  type FilaStock,
  type FilaValorizado,
  type Lote,
  lotes,
  movimiento,
  movimientos,
  type Proveedor,
  proveedores,
  recibirLote,
  stock,
  textoUnidad,
  valorizado,
} from "../api-inventario.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import { ConsumoPorTratamiento } from "../componentes/ConsumoPorTratamiento.tsx";
import type { Sesion } from "../sesion.ts";

/**
 * Inventario de la sucursal.
 *
 * El stock no se edita a mano: se mueve. Cada cambio queda con su motivo, y el ajuste por conteo
 * registra la diferencia en lugar de pisar la cantidad.
 */
export function Inventario({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [filas, setFilas] = useState<FilaStock[]>([]);
  const [seleccionado, setSeleccionado] = useState<FilaStock | null>(null);
  const [historial, setHistorial] = useState<
    { kind: string; quantity: string; reason: string | null }[]
  >([]);
  const [cantidad, setCantidad] = useState("1");
  const [contado, setContado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [alta, setAlta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refresco, setRefresco] = useState(0);

  const [lotesDelSeleccionado, setLotesDelSeleccionado] = useState<Lote[]>([]);
  const [codigoLote, setCodigoLote] = useState("");
  const [cantidadLote, setCantidadLote] = useState("1");
  const [vencimientoLote, setVencimientoLote] = useState("");
  const [avisoLote, setAvisoLote] = useState("");
  const [consumoCantidad, setConsumoCantidad] = useState<Record<string, string>>({});
  const [consumoMotivo, setConsumoMotivo] = useState<Record<string, string>>({});
  const [autorizarVencido, setAutorizarVencido] = useState<Record<string, boolean>>({});
  const [motivoVencido, setMotivoVencido] = useState<Record<string, string>>({});

  const [listaProveedores, setListaProveedores] = useState<Proveedor[]>([]);
  const [proveedorLote, setProveedorLote] = useState("");
  const [costoLote, setCostoLote] = useState("");
  const [facturaLote, setFacturaLote] = useState("");
  const [nombreProveedorNuevo, setNombreProveedorNuevo] = useState("");
  const [altaProveedor, setAltaProveedor] = useState(false);
  const [valorizadoFilas, setValorizadoFilas] = useState<FilaValorizado[]>([]);
  const [valorizadoTotal, setValorizadoTotal] = useState("0");

  useEffect(() => {
    if (!branchId) return;
    // `refresco` es el disparador explícito de recarga
    void refresco;
    let cancelado = false;
    setCargando(true);
    stock(sesion, branchId)
      .then((datos) => {
        if (!cancelado) setFilas(datos.stock);
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer el stock.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  useEffect(() => {
    // `refresco` es el disparador explícito de recarga; se lee para que la dependencia sea real
    void refresco;
    if (!branchId) return;
    let cancelado = false;
    proveedores(sesion)
      .then((datos) => {
        if (!cancelado) setListaProveedores(datos.suppliers);
      })
      .catch(() => {});
    valorizado(sesion, branchId)
      .then((datos) => {
        if (!cancelado) {
          setValorizadoFilas(datos.rows);
          setValorizadoTotal(datos.totalMinor);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  async function crearProveedorNuevo() {
    if (!nombreProveedorNuevo.trim()) return;
    setError(null);
    setAviso(null);
    try {
      await crearProveedor(sesion, { name: nombreProveedorNuevo.trim() });
      setAviso(`Proveedor "${nombreProveedorNuevo.trim()}" creado.`);
      setNombreProveedorNuevo("");
      const datos = await proveedores(sesion);
      setListaProveedores(datos.suppliers);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear el proveedor.");
    }
  }

  async function ingresar(fila: FilaStock, kind: "in" | "out") {
    setError(null);
    setAviso(null);
    try {
      await movimiento(sesion, {
        branchId,
        productId: fila.productId,
        kind,
        quantity: Number(cantidad),
        ...(kind === "in" ? { reason: "ingreso manual" } : { reason: "consumo manual" }),
      });
      setAviso(`${kind === "in" ? "Ingreso" : "Egreso"} registrado en ${fila.name}.`);
      setRefresco((valor) => valor + 1);
      if (seleccionado?.productId === fila.productId) {
        const detalle = await movimientos(sesion, fila.productId, branchId).catch(() => ({
          movements: [],
        }));
        setHistorial(detalle.movements);
      }
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos registrar el movimiento.");
    }
  }

  async function guardarConteo(fila: FilaStock) {
    setError(null);
    setAviso(null);
    try {
      const resultado = await ajustar(sesion, {
        branchId,
        productId: fila.productId,
        counted: Number(contado),
        reason: motivo,
      });
      setAviso(
        resultado.adjusted
          ? `Ajustado: ${fila.name} queda en ${resultado.quantity}.`
          : `Sin diferencias: ${fila.name} sigue en ${resultado.quantity}.`,
      );
      setContado("");
      setMotivo("");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos ajustar el stock.");
    }
  }

  async function abrir(fila: FilaStock) {
    setSeleccionado(fila);
    setHistorial([]);
    setLotesDelSeleccionado([]);
    const [detalle, lotesDetalle] = await Promise.all([
      movimientos(sesion, fila.productId, branchId).catch(() => ({ movements: [] })),
      lotes(sesion, fila.productId, branchId).catch(() => ({ lots: [] })),
    ]);
    setHistorial(detalle.movements);
    setLotesDelSeleccionado(lotesDetalle.lots);
  }

  async function recargarLotes(productId: string) {
    const lotesDetalle = await lotes(sesion, productId, branchId).catch(() => ({ lots: [] }));
    setLotesDelSeleccionado(lotesDetalle.lots);
  }

  async function recibirLoteNuevo() {
    if (!seleccionado || !codigoLote.trim() || !vencimientoLote) return;
    setError(null);
    setAviso(null);
    try {
      await recibirLote(sesion, {
        branchId,
        productId: seleccionado.productId,
        code: codigoLote.trim(),
        quantity: Number(cantidadLote),
        expiresAt: vencimientoLote,
        ...(avisoLote ? { noticeDays: Number(avisoLote) } : {}),
        ...(proveedorLote ? { supplierId: proveedorLote } : {}),
        ...(costoLote ? { unitCost: costoLote } : {}),
        ...(facturaLote.trim() ? { invoiceNumber: facturaLote.trim() } : {}),
      });
      setAviso(`Lote "${codigoLote.trim()}" recibido.`);
      setCodigoLote("");
      setCantidadLote("1");
      setVencimientoLote("");
      setAvisoLote("");
      setProveedorLote("");
      setCostoLote("");
      setFacturaLote("");
      setRefresco((valor) => valor + 1);
      await recargarLotes(seleccionado.productId);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos recibir el lote.");
    }
  }

  async function consumirLoteElegido(lote: Lote) {
    if (!seleccionado) return;
    const cantidad = consumoCantidad[lote.lotId]?.trim();
    if (!cantidad) return;
    const vencido = lote.status === "vencido";
    if (vencido && !autorizarVencido[lote.lotId]) {
      setError("El lote está vencido: hay que tildar «autorizar igual» y escribir el motivo.");
      return;
    }
    if (vencido && !motivoVencido[lote.lotId]?.trim()) {
      setError("Falta el motivo para autorizar el consumo de un lote vencido.");
      return;
    }
    setError(null);
    setAviso(null);
    try {
      await consumirLote(sesion, lote.lotId, {
        quantity: Number(cantidad),
        ...(consumoMotivo[lote.lotId] ? { reason: consumoMotivo[lote.lotId] } : {}),
        ...(vencido
          ? { allowExpired: true, expiredReason: motivoVencido[lote.lotId]?.trim() }
          : {}),
      });
      setAviso(`Consumo registrado en el lote "${lote.code}".`);
      setConsumoCantidad((actual) => ({ ...actual, [lote.lotId]: "" }));
      setRefresco((valor) => valor + 1);
      await recargarLotes(seleccionado.productId);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos consumir el lote.");
    }
  }

  async function nuevoProducto(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setAviso(null);
    const datos = new FormData(evento.currentTarget);
    try {
      await crearProducto(sesion, {
        code: String(datos.get("codigo") ?? "").trim(),
        name: String(datos.get("nombre") ?? "").trim(),
        unit: String(datos.get("unidad") ?? "unit"),
        cost: String(datos.get("costo") ?? "0"),
        price: String(datos.get("precio") ?? "0"),
        minStock: Number(datos.get("minimo") ?? 0),
      });
      setAviso("Producto creado.");
      setAlta(false);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear el producto.");
    }
  }

  if (!branchId)
    return <p className="ayuda">Elegí una sucursal en el panel para ver el inventario.</p>;
  if (cargando) return <Cargando grande>Cargando inventario…</Cargando>;

  return (
    <>
      <h1>Inventario</h1>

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

      <div className="barra">
        <div className="campo campo-inline">
          <label htmlFor="cantidad">Cantidad para movimientos</label>
          <input
            id="cantidad"
            type="number"
            min={0.001}
            step={0.001}
            value={cantidad}
            onChange={(evento) => setCantidad(evento.target.value)}
          />
        </div>
        <button type="button" onClick={() => setAlta((valor) => !valor)} aria-expanded={alta}>
          {alta ? "Cerrar alta" : "Nuevo producto"}
        </button>
      </div>

      {alta ? (
        <section className="tarjeta" aria-labelledby="alta-producto">
          <h2 id="alta-producto" className="titulo-seccion">
            Nuevo producto
          </h2>
          <form onSubmit={nuevoProducto}>
            <div className="campo">
              <label htmlFor="codigo">Código</label>
              <input id="codigo" name="codigo" required placeholder="crema-hidratante" />
              <span className="ayuda">Minúsculas, números y guiones.</span>
            </div>
            <div className="campo">
              <label htmlFor="nombre">Nombre</label>
              <input id="nombre" name="nombre" required />
            </div>
            <div className="campo">
              <label htmlFor="unidad">Unidad</label>
              <select id="unidad" name="unidad" defaultValue="unit">
                <option value="unit">Unidad</option>
                <option value="ml">Mililitros</option>
                <option value="g">Gramos</option>
                <option value="box">Caja</option>
              </select>
            </div>
            <div className="barra">
              <div className="campo campo-inline">
                <label htmlFor="costo">Costo</label>
                <input id="costo" name="costo" inputMode="decimal" defaultValue="0" />
              </div>
              <div className="campo campo-inline">
                <label htmlFor="precio">Precio</label>
                <input id="precio" name="precio" inputMode="decimal" defaultValue="0" />
              </div>
              <div className="campo campo-inline">
                <label htmlFor="minimo">Mínimo</label>
                <input id="minimo" name="minimo" type="number" min={0} defaultValue={0} />
              </div>
            </div>
            <button type="submit">Crear producto</button>
          </form>
        </section>
      ) : null}

      {filas.length === 0 ? (
        <div className="vacio">
          <p className="titulo-vacio">Sin productos</p>
          <p className="ayuda">Cargá el primero para poder controlar el stock de la sucursal.</p>
        </div>
      ) : (
        <section className="tabla-envoltura" aria-labelledby="tabla-stock">
          <table>
            <caption id="tabla-stock">Stock de la sucursal</caption>
            <thead>
              <tr>
                <th scope="col">Producto</th>
                <th scope="col">Cantidad</th>
                <th scope="col">Mínimo</th>
                <th scope="col">Valor a costo</th>
                <th scope="col">Movimientos</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.productId} aria-selected={seleccionado?.productId === fila.productId}>
                  <th scope="row">
                    {fila.name} <span className="ayuda">({textoUnidad(fila.unit)})</span>
                  </th>
                  <td data-etiqueta="Cantidad">
                    {fila.quantity}
                    {fila.lowStock ? (
                      <span className="etiqueta estado-no_show">bajo mínimo</span>
                    ) : null}
                  </td>
                  <td data-etiqueta="Mínimo">{fila.minStock}</td>
                  <td data-etiqueta="Valor">{pesos(fila.valueMinor)}</td>
                  <td data-etiqueta="Movimientos">
                    <div className="acciones">
                      <button
                        type="button"
                        className="chico secundario"
                        onClick={() => void ingresar(fila, "in")}
                      >
                        Ingresar
                      </button>
                      <button
                        type="button"
                        className="chico secundario"
                        onClick={() => void ingresar(fila, "out")}
                      >
                        Egresar
                      </button>
                      <button
                        type="button"
                        className="chico secundario"
                        onClick={() => void abrir(fila)}
                      >
                        Historial
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section
        className="tarjeta"
        aria-labelledby="proveedores"
        style={{ marginBlockStart: "1.5rem" }}
      >
        <h2 id="proveedores" className="titulo-seccion">
          Proveedores
        </h2>
        <div className="barra">
          <div className="campo campo-inline" style={{ flex: "1 1 16rem" }}>
            <label htmlFor="nombre-proveedor">Nombre</label>
            <input
              id="nombre-proveedor"
              value={nombreProveedorNuevo}
              onChange={(evento) => setNombreProveedorNuevo(evento.target.value)}
              placeholder="Bellesur"
            />
          </div>
          <button
            type="button"
            className="secundario"
            onClick={() => void crearProveedorNuevo()}
            disabled={!nombreProveedorNuevo.trim()}
          >
            Agregar proveedor
          </button>
          <button
            type="button"
            onClick={() => setAltaProveedor((valor) => !valor)}
            aria-expanded={altaProveedor}
          >
            {altaProveedor ? "Ocultar lista" : "Ver lista"}
          </button>
        </div>
        {altaProveedor ? (
          listaProveedores.length === 0 ? (
            <p className="ayuda">Sin proveedores cargados.</p>
          ) : (
            <ul className="lista-simple">
              {listaProveedores.map((proveedor) => (
                <li key={proveedor.supplierId}>{proveedor.name}</li>
              ))}
            </ul>
          )
        ) : null}
      </section>

      <section
        className="tarjeta"
        aria-labelledby="valorizado-stock"
        style={{ marginBlockStart: "1.5rem" }}
      >
        <h2 id="valorizado-stock" className="titulo-seccion">
          Valorizado de stock
        </h2>
        <p className="ayuda">
          Cada lote con costo cargado se valúa a su propio precio de compra (sin promediar).
        </p>
        {valorizadoFilas.length === 0 ? (
          <p className="ayuda">Sin lotes con costo cargado para valorizar.</p>
        ) : (
          <section className="tabla-envoltura">
            <table>
              <caption className="ayuda">Valorizado por lote</caption>
              <thead>
                <tr>
                  <th scope="col">Producto</th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Precio unitario</th>
                  <th scope="col">Cantidad</th>
                  <th scope="col">Valorizado</th>
                </tr>
              </thead>
              <tbody>
                {valorizadoFilas.map((fila) => (
                  <tr key={fila.lotId}>
                    <th scope="row">{fila.productName}</th>
                    <td data-etiqueta="Proveedor">{fila.supplierName ?? "—"}</td>
                    <td data-etiqueta="Precio unitario">{pesos(fila.unitCostMinor)}</td>
                    <td data-etiqueta="Cantidad">{fila.remainingQty}</td>
                    <td data-etiqueta="Valorizado">{pesos(fila.valuedMinor)}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" colSpan={4}>
                    Total
                  </th>
                  <td data-etiqueta="Total">{pesos(valorizadoTotal)}</td>
                </tr>
              </tbody>
            </table>
          </section>
        )}
      </section>

      <ConsumoPorTratamiento sesion={sesion} branchId={branchId} />

      {seleccionado ? (
        <section
          className="tarjeta"
          aria-labelledby="detalle-producto"
          style={{ marginBlockStart: "1.5rem" }}
        >
          <h2 id="detalle-producto" className="titulo-seccion">
            {seleccionado.name}
          </h2>

          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="contado">Stock contado</label>
              <input
                id="contado"
                type="number"
                min={0}
                step={0.001}
                value={contado}
                onChange={(evento) => setContado(evento.target.value)}
              />
            </div>
            <div className="campo campo-inline" style={{ flex: "1 1 16rem" }}>
              <label htmlFor="motivo">Motivo del ajuste</label>
              <input
                id="motivo"
                type="text"
                value={motivo}
                onChange={(evento) => setMotivo(evento.target.value)}
                placeholder="se rompió un frasco"
              />
            </div>
            <button
              type="button"
              className="secundario"
              onClick={() => void guardarConteo(seleccionado)}
              disabled={!contado || !motivo.trim()}
            >
              Ajustar al conteo
            </button>
          </div>

          <h3 className="titulo-seccion">Últimos movimientos</h3>
          {historial.length === 0 ? (
            <p className="ayuda">Sin movimientos registrados.</p>
          ) : (
            <ul className="lista-simple">
              {historial.slice(0, 8).map((movimientoFila) => (
                <li
                  key={`${movimientoFila.kind}-${movimientoFila.quantity}-${movimientoFila.reason ?? "sin-motivo"}`}
                >
                  {movimientoFila.kind === "in"
                    ? "Ingreso"
                    : movimientoFila.kind === "out"
                      ? "Egreso"
                      : "Ajuste"}{" "}
                  · {movimientoFila.quantity} · {movimientoFila.reason ?? "sin motivo"}
                </li>
              ))}
            </ul>
          )}

          <h3 className="titulo-seccion" style={{ marginBlockStart: "1.5rem" }}>
            Lotes
          </h3>
          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="codigo-lote">Código del lote</label>
              <input
                id="codigo-lote"
                value={codigoLote}
                onChange={(evento) => setCodigoLote(evento.target.value)}
                placeholder="L-2026-001"
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="cantidad-lote">Cantidad</label>
              <input
                id="cantidad-lote"
                type="number"
                min={0.001}
                step={0.001}
                value={cantidadLote}
                onChange={(evento) => setCantidadLote(evento.target.value)}
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="vencimiento-lote">Vencimiento</label>
              <input
                id="vencimiento-lote"
                type="date"
                value={vencimientoLote}
                onChange={(evento) => setVencimientoLote(evento.target.value)}
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="aviso-lote">Días de aviso (opcional)</label>
              <input
                id="aviso-lote"
                type="number"
                min={0}
                value={avisoLote}
                onChange={(evento) => setAvisoLote(evento.target.value)}
                placeholder="0"
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="proveedor-lote">Proveedor (compra)</label>
              <select
                id="proveedor-lote"
                value={proveedorLote}
                onChange={(evento) => setProveedorLote(evento.target.value)}
              >
                <option value="">— sin proveedor —</option>
                {listaProveedores.map((proveedor) => (
                  <option key={proveedor.supplierId} value={proveedor.supplierId}>
                    {proveedor.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo campo-inline">
              <label htmlFor="costo-lote">Precio unitario $</label>
              <input
                id="costo-lote"
                inputMode="decimal"
                value={costoLote}
                onChange={(evento) => setCostoLote(evento.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="factura-lote">Nro de factura (opcional)</label>
              <input
                id="factura-lote"
                value={facturaLote}
                onChange={(evento) => setFacturaLote(evento.target.value)}
                placeholder="A-0001-00001234"
              />
            </div>
            <button
              type="button"
              className="secundario"
              onClick={() => void recibirLoteNuevo()}
              disabled={!codigoLote.trim() || !vencimientoLote}
            >
              Recibir lote
            </button>
          </div>

          {lotesDelSeleccionado.length === 0 ? (
            <p className="ayuda">Sin lotes recibidos para este producto en esta sucursal.</p>
          ) : (
            <ul className="lista-simple">
              {lotesDelSeleccionado.map((lote) => (
                <li key={lote.lotId} className="barra">
                  <span>
                    {lote.code} · saldo {lote.remainingQty} · vence {lote.expiresAt}{" "}
                    <span className={`etiqueta estado-${lote.status}`}>
                      {lote.status === "vigente"
                        ? "vigente"
                        : lote.status === "por_vencer"
                          ? "por vencer"
                          : "vencido"}
                    </span>
                  </span>
                  <span className="campo campo-inline">
                    <input
                      aria-label={`Cantidad a consumir del lote ${lote.code}`}
                      placeholder="cantidad"
                      value={consumoCantidad[lote.lotId] ?? ""}
                      onChange={(evento) =>
                        setConsumoCantidad((actual) => ({
                          ...actual,
                          [lote.lotId]: evento.target.value,
                        }))
                      }
                    />
                    <input
                      aria-label={`Motivo del consumo del lote ${lote.code}`}
                      placeholder="motivo (opcional)"
                      value={consumoMotivo[lote.lotId] ?? ""}
                      onChange={(evento) =>
                        setConsumoMotivo((actual) => ({
                          ...actual,
                          [lote.lotId]: evento.target.value,
                        }))
                      }
                    />
                    {lote.status === "vencido" ? (
                      <>
                        <label>
                          <input
                            type="checkbox"
                            checked={autorizarVencido[lote.lotId] ?? false}
                            onChange={(evento) =>
                              setAutorizarVencido((actual) => ({
                                ...actual,
                                [lote.lotId]: evento.target.checked,
                              }))
                            }
                          />{" "}
                          Autorizar igual
                        </label>
                        <input
                          aria-label={`Motivo de la excepción del lote ${lote.code}`}
                          placeholder="motivo de la excepción"
                          value={motivoVencido[lote.lotId] ?? ""}
                          onChange={(evento) =>
                            setMotivoVencido((actual) => ({
                              ...actual,
                              [lote.lotId]: evento.target.value,
                            }))
                          }
                        />
                      </>
                    ) : null}
                    <button
                      type="button"
                      className="chico secundario"
                      onClick={() => void consumirLoteElegido(lote)}
                    >
                      Consumir
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </>
  );
}
