import { useEffect, useState } from "react";
import {
  type AjustePrecio,
  aplicarAjusteProductos,
  aplicarAjusteServicios,
  type Categoria,
  categorias,
  type ModoRedondeo,
  pesos,
  previsualizarAjusteProductos,
  previsualizarAjusteServicios,
  sucursales,
  type TipoAjuste,
  type VistaPreviaAjusteProductos,
  type VistaPreviaAjusteServicios,
} from "../api.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Actualización masiva de precios (CAT-06): relevado contra SIAP real
 * (Administración → Procedimientos y Productos → Actualizar precios). Misma mecánica: filtros,
 * ajuste fijo o porcentual, redondeo, vista previa obligatoria y un checkbox de confirmación
 * antes de aplicar — sin eso, no hay botón de aplicar que funcione.
 */

const ETIQUETAS_REDONDEO: Record<ModoRedondeo, string> = {
  none: "Sin redondeo",
  integer: "A enteros",
  tens: "A decenas",
  hundreds: "A centenas",
  thousands: "A miles",
};

export function ActualizarPrecios({ sesion }: { sesion: Sesion }) {
  const [tipo, setTipo] = useState<"services" | "products">("services");
  const [categoriasDisponibles, setCategoriasDisponibles] = useState<Categoria[]>([]);
  const [sucursalesDisponibles, setSucursalesDisponibles] = useState<
    { id: string; name: string }[]
  >([]);
  const [categoryId, setCategoryId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [tipoAjuste, setTipoAjuste] = useState<TipoAjuste>("percent");
  const [valorAjuste, setValorAjuste] = useState("");
  const [rounding, setRounding] = useState<ModoRedondeo>("none");
  const [vistaServicios, setVistaServicios] = useState<VistaPreviaAjusteServicios | null>(null);
  const [vistaProductos, setVistaProductos] = useState<VistaPreviaAjusteProductos | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    categorias(sesion)
      .then((datos) => setCategoriasDisponibles(datos.categories))
      .catch(() => setCategoriasDisponibles([]));
    sucursales(sesion)
      .then((datos) => setSucursalesDisponibles(datos.branches))
      .catch(() => setSucursalesDisponibles([]));
  }, [sesion]);

  function limpiarVistaPrevia() {
    setVistaServicios(null);
    setVistaProductos(null);
    setConfirmado(false);
  }

  function ajuste(): AjustePrecio {
    return tipoAjuste === "fixed"
      ? { kind: "fixed", amount: valorAjuste || "0" }
      : { kind: "percent", value: Number(valorAjuste) || 0 };
  }

  async function verVistaPrevia() {
    setError(null);
    setAviso(null);
    limpiarVistaPrevia();
    try {
      if (tipo === "services") {
        const resultado = await previsualizarAjusteServicios(sesion, {
          ...(categoryId ? { categoryId } : {}),
          ...(branchId ? { branchId } : {}),
          adjustment: ajuste(),
          rounding,
        });
        setVistaServicios(resultado);
      } else {
        const resultado = await previsualizarAjusteProductos(sesion, {
          ...(categoryId ? { categoryId } : {}),
          adjustment: ajuste(),
          rounding,
        });
        setVistaProductos(resultado);
      }
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos calcular la vista previa.");
    }
  }

  async function aplicarCambios() {
    setError(null);
    setAviso(null);
    try {
      if (tipo === "services") {
        const resultado = await aplicarAjusteServicios(sesion, {
          ...(categoryId ? { categoryId } : {}),
          ...(branchId ? { branchId } : {}),
          adjustment: ajuste(),
          rounding,
        });
        setAviso(`${resultado.updated} precio(s) de servicio actualizado(s).`);
      } else {
        const resultado = await aplicarAjusteProductos(sesion, {
          ...(categoryId ? { categoryId } : {}),
          adjustment: ajuste(),
          rounding,
        });
        setAviso(`${resultado.updated} precio(s) de producto actualizado(s).`);
      }
      limpiarVistaPrevia();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos aplicar la actualización.");
    }
  }

  const vista = tipo === "services" ? vistaServicios : vistaProductos;
  const hayVistaPrevia = vista !== null;

  return (
    <>
      <h1>Actualizar precios</h1>
      <p className="ayuda">Actualización masiva con vista previa obligatoria antes de aplicar.</p>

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

      <section className="tarjeta" aria-labelledby="ajuste-precios-titulo">
        <h2 id="ajuste-precios-titulo" className="titulo-seccion">
          Parámetros de actualización
        </h2>
        <div className="barra">
          <div className="campo campo-inline">
            <label htmlFor="tipo-actualizar">Actualizar</label>
            <select
              id="tipo-actualizar"
              value={tipo}
              onChange={(evento) => {
                setTipo(evento.target.value as "services" | "products");
                limpiarVistaPrevia();
              }}
            >
              <option value="services">Procedimientos</option>
              <option value="products">Productos</option>
            </select>
          </div>
          <div className="campo campo-inline">
            <label htmlFor="categoria-ajuste">Categoría</label>
            <select
              id="categoria-ajuste"
              value={categoryId}
              onChange={(evento) => {
                setCategoryId(evento.target.value);
                limpiarVistaPrevia();
              }}
            >
              <option value="">Todas</option>
              {categoriasDisponibles.map((categoria) => (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.name}
                </option>
              ))}
            </select>
          </div>
          {tipo === "services" ? (
            <div className="campo campo-inline">
              <label htmlFor="sucursal-ajuste">Sucursal</label>
              <select
                id="sucursal-ajuste"
                value={branchId}
                onChange={(evento) => {
                  setBranchId(evento.target.value);
                  limpiarVistaPrevia();
                }}
              >
                <option value="">Todas</option>
                {sucursalesDisponibles.map((sucursal) => (
                  <option key={sucursal.id} value={sucursal.id}>
                    {sucursal.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="campo campo-inline">
            <label htmlFor="tipo-ajuste">Tipo de cambio</label>
            <select
              id="tipo-ajuste"
              value={tipoAjuste}
              onChange={(evento) => {
                setTipoAjuste(evento.target.value as TipoAjuste);
                limpiarVistaPrevia();
              }}
            >
              <option value="fixed">$</option>
              <option value="percent">%</option>
            </select>
          </div>
          <div className="campo campo-inline">
            <label htmlFor="valor-ajuste">Valor</label>
            <input
              id="valor-ajuste"
              value={valorAjuste}
              onChange={(evento) => {
                setValorAjuste(evento.target.value);
                limpiarVistaPrevia();
              }}
              placeholder={tipoAjuste === "percent" ? "10" : "100.00"}
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="redondeo-ajuste">Redondeo</label>
            <select
              id="redondeo-ajuste"
              value={rounding}
              onChange={(evento) => {
                setRounding(evento.target.value as ModoRedondeo);
                limpiarVistaPrevia();
              }}
            >
              {Object.entries(ETIQUETAS_REDONDEO).map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="barra">
          <button type="button" onClick={() => void verVistaPrevia()} disabled={!valorAjuste}>
            Vista previa
          </button>
        </div>
      </section>

      {hayVistaPrevia ? (
        <section className="tarjeta" aria-labelledby="vista-previa-titulo">
          <h2 id="vista-previa-titulo" className="titulo-seccion">
            Vista previa
          </h2>
          <p className="ayuda">{vista.rows.length} precio(s) encontrado(s)</p>
          <div className="barra">
            <p>
              Actual: <strong>{pesos(vista.totalCurrentMinor)}</strong>
            </p>
            <p>
              Nuevo: <strong>{pesos(vista.totalNewMinor)}</strong>
            </p>
            <p>
              Diferencia:{" "}
              <strong>
                {pesos((BigInt(vista.totalNewMinor) - BigInt(vista.totalCurrentMinor)).toString())}
              </strong>
            </p>
          </div>

          {vista.rows.length === 0 ? (
            <div className="vacio">
              <p className="titulo-vacio">Sin precios afectados</p>
              <p className="ayuda">
                Ningún precio coincide con el filtro, o su vigencia empieza hoy (no es elegible para
                un ajuste masivo el mismo día).
              </p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>Categoría</th>
                  <th>Actual</th>
                  <th>Nuevo</th>
                  <th>Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {tipo === "services"
                  ? vistaServicios?.rows.map((fila) => (
                      <tr key={`${fila.serviceId}-${fila.branchId}`}>
                        <td>{fila.serviceName}</td>
                        <td>{fila.categoryName ?? "—"}</td>
                        <td>{pesos(fila.currentAmountMinor)}</td>
                        <td>{pesos(fila.newAmountMinor)}</td>
                        <td>
                          {pesos(
                            (
                              BigInt(fila.newAmountMinor) - BigInt(fila.currentAmountMinor)
                            ).toString(),
                          )}
                        </td>
                      </tr>
                    ))
                  : vistaProductos?.rows.map((fila) => (
                      <tr key={fila.productId}>
                        <td>{fila.productName}</td>
                        <td>{fila.categoryName ?? "—"}</td>
                        <td>{pesos(fila.currentAmountMinor)}</td>
                        <td>{pesos(fila.newAmountMinor)}</td>
                        <td>
                          {pesos(
                            (
                              BigInt(fila.newAmountMinor) - BigInt(fila.currentAmountMinor)
                            ).toString(),
                          )}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          )}

          {vista.rows.length > 0 ? (
            <div className="barra">
              <label>
                <input
                  type="checkbox"
                  checked={confirmado}
                  onChange={(evento) => setConfirmado(evento.target.checked)}
                />{" "}
                Entiendo que esta actualización modifica precios de forma masiva y no tiene modo de
                deshacerse.
              </label>
              <button type="button" onClick={() => void aplicarCambios()} disabled={!confirmado}>
                Aplicar cambios
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
