import { useEffect, useState } from "react";
import { pesos } from "../api.ts";
import {
  ajustar,
  crearProducto,
  type FilaStock,
  movimiento,
  movimientos,
  stock,
  textoUnidad,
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
    const detalle = await movimientos(sesion, fila.productId, branchId).catch(() => ({
      movements: [],
    }));
    setHistorial(detalle.movements);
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
        </section>
      ) : null}
    </>
  );
}
