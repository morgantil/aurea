import { useEffect, useState } from "react";
import {
  crearPaquete,
  editarPaquete,
  type PaqueteDetalle,
  type PaqueteFila,
  type PaqueteItem,
  paquete,
  paquetes,
  pesos,
  type Tratamiento,
  tratamientos,
} from "../api.ts";
import { type Producto, productos } from "../api-inventario.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Protocolos y paquetes (CAT-03): catálogo de "paquetes cerrados" relevado contra SIAP real
 * (Administración → Procedimientos y Productos → Protocolos). El backend ya existía desde
 * HU-106; esta pantalla es la puerta que faltaba para listar, ver y editar lo que ya se podía
 * crear por API.
 */

interface ItemEnEdicion {
  tipo: "service" | "product";
  conceptId: string;
  quantity: string;
  unitPrice: string;
}

function itemVacio(): ItemEnEdicion {
  return { tipo: "service", conceptId: "", quantity: "1", unitPrice: "" };
}

export function Paquetes({ sesion }: { sesion: Sesion }) {
  const [lista, setLista] = useState<PaqueteFila[]>([]);
  const [servicios, setServicios] = useState<Tratamiento[]>([]);
  const [productosDisponibles, setProductosDisponibles] = useState<Producto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);

  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [detail, setDetail] = useState("");
  const [items, setItems] = useState<ItemEnEdicion[]>([itemVacio()]);

  useEffect(() => {
    void refresco;
    paquetes(sesion)
      .then((datos) => setLista(datos.packages))
      .catch((fallo: unknown) => {
        setError(fallo instanceof Error ? fallo.message : "No pudimos leer los paquetes.");
      });
  }, [sesion, refresco]);

  useEffect(() => {
    tratamientos(sesion)
      .then((datos) => setServicios(datos.services))
      .catch(() => setServicios([]));
    productos(sesion)
      .then((datos) => setProductosDisponibles(datos.products))
      .catch(() => setProductosDisponibles([]));
  }, [sesion]);

  function limpiarFormulario() {
    setEditandoId(null);
    setCode("");
    setName("");
    setPrice("");
    setValidFrom("");
    setValidTo("");
    setDetail("");
    setItems([itemVacio()]);
  }

  function cargarParaEditar(fila: PaqueteFila) {
    setError(null);
    setAviso(null);
    paquete(sesion, fila.id)
      .then((detalle: PaqueteDetalle) => {
        setEditandoId(detalle.id);
        setCode(detalle.code);
        setName(detalle.name);
        setPrice((Number(detalle.price.amountMinor) / 100).toFixed(2));
        setValidFrom(detalle.validFrom ?? "");
        setValidTo(detalle.validTo ?? "");
        setDetail(detalle.detail ?? "");
        setItems(
          detalle.items.length > 0
            ? detalle.items.map((item) => ({
                tipo: item.type,
                conceptId: item.conceptId,
                quantity: String(item.quantity),
                unitPrice: (Number(item.unitPrice.amountMinor) / 100).toFixed(2),
              }))
            : [itemVacio()],
        );
      })
      .catch((fallo: unknown) => {
        setError(fallo instanceof Error ? fallo.message : "No pudimos leer el paquete.");
      });
  }

  function actualizarItem(indice: number, cambios: Partial<ItemEnEdicion>) {
    setItems((actual) => actual.map((item, i) => (i === indice ? { ...item, ...cambios } : item)));
  }

  function agregarFilaItem() {
    setItems((actual) => [...actual, itemVacio()]);
  }

  function quitarFilaItem(indice: number) {
    setItems((actual) => actual.filter((_, i) => i !== indice));
  }

  const totalesItems = items.reduce(
    (total, item) => {
      const cantidad = Number(item.quantity) || 0;
      const valor = Number(item.unitPrice) || 0;
      return { cantidad: total.cantidad + cantidad, valor: total.valor + cantidad * valor };
    },
    { cantidad: 0, valor: 0 },
  );

  function itemsParaGuardar(): PaqueteItem[] {
    return items
      .filter((item) => item.conceptId)
      .map((item) => ({
        ...(item.tipo === "service"
          ? { serviceId: item.conceptId }
          : { productId: item.conceptId }),
        quantity: Number(item.quantity) || 0,
        unitPrice: item.unitPrice || "0",
      }));
  }

  async function guardar() {
    setError(null);
    setAviso(null);
    const cuerpoItems = itemsParaGuardar();
    try {
      if (editandoId) {
        await editarPaquete(sesion, editandoId, {
          name: name.trim(),
          price,
          ...(validFrom ? { validFrom } : {}),
          ...(validTo ? { validTo } : {}),
          ...(detail.trim() ? { detail: detail.trim() } : {}),
          items: cuerpoItems,
        });
        setAviso(`Paquete "${name.trim()}" actualizado.`);
      } else {
        await crearPaquete(sesion, {
          code: code.trim(),
          name: name.trim(),
          price,
          ...(validFrom ? { validFrom } : {}),
          ...(validTo ? { validTo } : {}),
          ...(detail.trim() ? { detail: detail.trim() } : {}),
          items: cuerpoItems,
        });
        setAviso(`Paquete "${name.trim()}" creado.`);
      }
      limpiarFormulario();
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos guardar el paquete.");
    }
  }

  return (
    <>
      <h1>Paquetes</h1>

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

      <section className="tarjeta" aria-labelledby="paquete-form-titulo">
        <h2 id="paquete-form-titulo" className="titulo-seccion">
          {editandoId ? "Editar paquete" : "Nuevo paquete"}
        </h2>
        <div className="barra">
          {editandoId ? null : (
            <div className="campo campo-inline">
              <label htmlFor="codigo-paquete">Código</label>
              <input
                id="codigo-paquete"
                value={code}
                onChange={(evento) => setCode(evento.target.value)}
                placeholder="drenaje-x6"
              />
            </div>
          )}
          <div className="campo campo-inline">
            <label htmlFor="nombre-paquete">Nombre</label>
            <input
              id="nombre-paquete"
              value={name}
              onChange={(evento) => setName(evento.target.value)}
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="precio-paquete">Precio cerrado</label>
            <input
              id="precio-paquete"
              value={price}
              onChange={(evento) => setPrice(evento.target.value)}
              placeholder="6000.00"
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="desde-paquete">Desde</label>
            <input
              id="desde-paquete"
              type="date"
              value={validFrom}
              onChange={(evento) => setValidFrom(evento.target.value)}
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="hasta-paquete">Hasta</label>
            <input
              id="hasta-paquete"
              type="date"
              value={validTo}
              onChange={(evento) => setValidTo(evento.target.value)}
            />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="detalle-paquete">Detalle del protocolo</label>
          <textarea
            id="detalle-paquete"
            value={detail}
            onChange={(evento) => setDetail(evento.target.value)}
            rows={2}
          />
        </div>

        <h3 className="titulo-seccion">Contenido del protocolo</h3>
        <table>
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Concepto</th>
              <th>Cantidad</th>
              <th>Valor</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, indice) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: la lista se reemplaza entera al guardar
              <tr key={indice}>
                <td>
                  <select
                    aria-label={`Tipo del ítem ${indice + 1}`}
                    value={item.tipo}
                    onChange={(evento) =>
                      actualizarItem(indice, {
                        tipo: evento.target.value as "service" | "product",
                        conceptId: "",
                      })
                    }
                  >
                    <option value="service">Procedimiento</option>
                    <option value="product">Producto</option>
                  </select>
                </td>
                <td>
                  <select
                    aria-label={`Concepto del ítem ${indice + 1}`}
                    value={item.conceptId}
                    onChange={(evento) =>
                      actualizarItem(indice, { conceptId: evento.target.value })
                    }
                  >
                    <option value="">Elegir…</option>
                    {(item.tipo === "service" ? servicios : productosDisponibles).map((opcion) => (
                      <option key={opcion.id} value={opcion.id}>
                        {opcion.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    aria-label={`Cantidad del ítem ${indice + 1}`}
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(evento) => actualizarItem(indice, { quantity: evento.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={`Valor del ítem ${indice + 1}`}
                    value={item.unitPrice}
                    onChange={(evento) =>
                      actualizarItem(indice, { unitPrice: evento.target.value })
                    }
                    placeholder="800.00"
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="secundario"
                    onClick={() => quitarFilaItem(indice)}
                  >
                    Quitar
                  </button>
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={2}>Totales</td>
              <td>{totalesItems.cantidad}</td>
              <td>{pesos(Math.round(totalesItems.valor * 100))}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
        <div className="barra">
          <button type="button" className="secundario" onClick={agregarFilaItem}>
            Agregar ítem
          </button>
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={!name.trim() || !price || (!editandoId && !code.trim())}
          >
            {editandoId ? "Guardar cambios" : "Crear paquete"}
          </button>
          {editandoId ? (
            <button type="button" className="secundario" onClick={limpiarFormulario}>
              Cancelar edición
            </button>
          ) : null}
        </div>
      </section>

      {lista.length === 0 ? (
        <div className="vacio">
          <p className="titulo-vacio">Sin paquetes</p>
          <p className="ayuda">Cuando crees el primer paquete va a aparecer acá.</p>
        </div>
      ) : (
        <section className="tarjeta">
          <h2 className="titulo-seccion">Paquetes</h2>
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Desde</th>
                <th>Hasta</th>
                <th>Ítems</th>
                <th>Valor</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((fila) => (
                <tr key={fila.id}>
                  <td>{fila.name}</td>
                  <td>{fila.validFrom}</td>
                  <td>{fila.validTo ?? "—"}</td>
                  <td>{fila.itemsCount}</td>
                  <td>{pesos(fila.price.amountMinor)}</td>
                  <td>
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => cargarParaEditar(fila)}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
