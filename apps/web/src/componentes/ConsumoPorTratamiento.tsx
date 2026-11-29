import { useEffect, useState } from "react";
import { pedir } from "../api.ts";
import { type Producto, productos } from "../api-inventario.ts";
import { servicios } from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";

interface FilaConsumo {
  product_id: string;
  name: string;
  unit: string;
  quantity: string;
}

/**
 * Qué insumos descuenta cada tratamiento.
 *
 * Sin esto el inventario descuenta solo lo que alguien cargó por SQL. La cantidad es por sesión
 * atendida, así que un facial con 5 ml de crema descuenta 5 ml cada vez.
 */
export function ConsumoPorTratamiento({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [catalogo, setCatalogo] = useState<{ id: string; name: string }[]>([]);
  const [insumos, setInsumos] = useState<Producto[]>([]);
  const [servicio, setServicio] = useState("");
  const [filas, setFilas] = useState<FilaConsumo[]>([]);
  const [producto, setProducto] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!branchId) return;
    let cancelado = false;
    Promise.all([servicios(sesion, branchId), productos(sesion)])
      .then(([servs, prods]) => {
        if (cancelado) return;
        setCatalogo(servs.services);
        setInsumos(prods.products);
        const primero = servs.services[0];
        if (primero) setServicio((valor) => valor || primero.id);
        const primerProducto = prods.products[0];
        if (primerProducto) setProducto((valor) => valor || primerProducto.id);
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos cargar los datos.");
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId]);

  useEffect(() => {
    if (!servicio) return;
    void refresco;
    let cancelado = false;
    pedir<{ items: FilaConsumo[] }>(sesion, `/v1/inventory/services/${servicio}/consumption`)
      .then((datos) => {
        if (!cancelado) setFilas(datos.items);
      })
      .catch(() => {
        if (!cancelado) setFilas([]);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, servicio, refresco]);

  async function agregar() {
    if (!servicio || !producto) return;
    setError(null);
    setAviso(null);
    try {
      await pedir(sesion, `/v1/inventory/services/${servicio}/consumption`, {
        method: "POST",
        body: JSON.stringify({ productId: producto, quantity: Number(cantidad) }),
      });
      setAviso("Consumo configurado.");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos configurar el consumo.");
    }
  }

  async function quitar(productId: string) {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await pedir(sesion, `/v1/inventory/services/${servicio}/consumption/${productId}`, {
        method: "DELETE",
      });
      setAviso("Insumo quitado del tratamiento.");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos quitarlo.");
    } finally {
      setOcupado(false);
    }
  }

  if (!branchId) return null;

  return (
    <section className="tarjeta" aria-labelledby="consumo-titulo">
      <h2 id="consumo-titulo" className="titulo-seccion">
        Consumo por tratamiento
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

      <div className="campo">
        <label htmlFor="servicio-consumo">Tratamiento</label>
        <select
          id="servicio-consumo"
          value={servicio}
          onChange={(evento) => setServicio(evento.target.value)}
        >
          {catalogo.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      {filas.length === 0 ? (
        <p className="ayuda">Este tratamiento no descuenta insumos todavía.</p>
      ) : (
        <ul className="lista-simple">
          {filas.map((fila) => (
            <li key={fila.product_id}>
              {fila.name} · <strong>{fila.quantity}</strong> {fila.unit} por sesión{" "}
              <button
                type="button"
                className="chico secundario"
                onClick={() => void quitar(fila.product_id)}
                disabled={ocupado}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="barra">
        <div className="campo campo-inline" style={{ flex: "1 1 14rem" }}>
          <label htmlFor="insumo-consumo">Insumo</label>
          <select
            id="insumo-consumo"
            value={producto}
            onChange={(evento) => setProducto(evento.target.value)}
          >
            {insumos.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="campo campo-inline">
          <label htmlFor="cantidad-consumo">Cantidad por sesión</label>
          <input
            id="cantidad-consumo"
            type="number"
            min={0.001}
            step={0.001}
            value={cantidad}
            onChange={(evento) => setCantidad(evento.target.value)}
          />
        </div>
        <button
          type="button"
          className="secundario"
          onClick={() => void agregar()}
          disabled={!insumos.length}
        >
          Configurar consumo
        </button>
      </div>
      <p className="ayuda">
        Se descuenta del stock de la sucursal cuando el turno se marca como atendido.
      </p>
    </section>
  );
}
