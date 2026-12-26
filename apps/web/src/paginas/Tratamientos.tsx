import { useEffect, useState } from "react";
import type { Branch } from "../api.ts";
import {
  actualizarCostos,
  type Categoria,
  categorias,
  crearCategoria,
  crearTratamiento,
  deshabilitarEnSucursal,
  fijarPrecio,
  habilitarEnSucursal,
  pesos,
  sucursales,
  type Tratamiento as TratamientoFila,
  tratamientos,
} from "../api.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Catálogo de tratamientos (HU-125).
 *
 * Antes de esta pantalla solo se podía cargar un tratamiento, vía el onboarding inicial. Todo lo
 * que acá se usa (crear, categorizar, precio por sucursal, disponibilidad) ya existía en el
 * backend del módulo `catalog`; esta pantalla es la puerta de entrada que faltaba.
 */
export function Tratamientos({ sesion }: { sesion: Sesion }) {
  const [lista, setLista] = useState<TratamientoFila[]>([]);
  const [cats, setCats] = useState<Categoria[]>([]);
  const [sedes, setSedes] = useState<Branch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [categoryId, setCategoryId] = useState("");
  const [precioInicial, setPrecioInicial] = useState("");
  const [costoProfesionalFijo, setCostoProfesionalFijo] = useState("");
  const [costoProfesionalPorcentual, setCostoProfesionalPorcentual] = useState("");
  const [comisionImporte, setComisionImporte] = useState("");
  const [comisionPorcentual, setComisionPorcentual] = useState("");

  const [nombreCategoria, setNombreCategoria] = useState("");

  const [precioServicio, setPrecioServicio] = useState<Record<string, string>>({});
  const [sucursalPrecio, setSucursalPrecio] = useState<Record<string, string>>({});
  const [sucursalDisponibilidad, setSucursalDisponibilidad] = useState<Record<string, string>>({});
  const [costosServicio, setCostosServicio] = useState<
    Record<
      string,
      { costoFijo: string; costoPct: string; comisionFija: string; comisionPct: string }
    >
  >({});

  useEffect(() => {
    void refresco;
    tratamientos(sesion)
      .then((datos) => setLista(datos.services))
      .catch((fallo: unknown) => {
        setError(fallo instanceof Error ? fallo.message : "No pudimos leer los tratamientos.");
      });
    categorias(sesion)
      .then((datos) => setCats(datos.categories))
      .catch(() => setCats([]));
  }, [sesion, refresco]);

  useEffect(() => {
    sucursales(sesion)
      .then((datos) => setSedes(datos.branches))
      .catch(() => setSedes([]));
  }, [sesion]);

  const porCategoria = new Map<string, TratamientoFila[]>();
  for (const servicio of lista) {
    const clave = servicio.category_id ?? "";
    const grupo = porCategoria.get(clave) ?? [];
    grupo.push(servicio);
    porCategoria.set(clave, grupo);
  }
  const nombreCategoriaDe = (id: string) => cats.find((c) => c.id === id)?.name ?? "Sin categoría";

  async function agregarTratamiento() {
    setError(null);
    setAviso(null);
    try {
      await crearTratamiento(sesion, {
        code: code.trim(),
        name: name.trim(),
        durationMinutes: Number(durationMinutes),
        ...(categoryId ? { categoryId } : {}),
        ...(precioInicial ? { price: precioInicial } : {}),
        ...(costoProfesionalFijo ? { costProfessionalFixed: costoProfesionalFijo } : {}),
        ...(costoProfesionalPorcentual
          ? { costProfessionalPercent: Number(costoProfesionalPorcentual) }
          : {}),
        ...(comisionImporte ? { commissionFixed: comisionImporte } : {}),
        ...(comisionPorcentual ? { commissionPercent: Number(comisionPorcentual) } : {}),
      });
      setAviso(`Tratamiento "${name.trim()}" creado.`);
      setCode("");
      setName("");
      setPrecioInicial("");
      setCostoProfesionalFijo("");
      setCostoProfesionalPorcentual("");
      setComisionImporte("");
      setComisionPorcentual("");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear el tratamiento.");
    }
  }

  async function agregarCategoria() {
    setError(null);
    setAviso(null);
    try {
      await crearCategoria(sesion, { name: nombreCategoria.trim() });
      setAviso(`Categoría "${nombreCategoria.trim()}" creada.`);
      setNombreCategoria("");
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la categoría.");
    }
  }

  async function guardarPrecio(serviceId: string) {
    const monto = precioServicio[serviceId]?.trim();
    if (!monto) return;
    setError(null);
    setAviso(null);
    try {
      await fijarPrecio(sesion, serviceId, {
        amount: monto,
        ...(sucursalPrecio[serviceId] ? { branchId: sucursalPrecio[serviceId] } : {}),
      });
      setAviso("Precio actualizado.");
      setPrecioServicio((actual) => ({ ...actual, [serviceId]: "" }));
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos fijar el precio.");
    }
  }

  async function guardarCostos(serviceId: string) {
    const campos = costosServicio[serviceId];
    setError(null);
    setAviso(null);
    try {
      await actualizarCostos(sesion, serviceId, {
        ...(campos?.costoFijo ? { costProfessionalFixed: campos.costoFijo } : {}),
        ...(campos?.costoPct ? { costProfessionalPercent: Number(campos.costoPct) } : {}),
        ...(campos?.comisionFija ? { commissionFixed: campos.comisionFija } : {}),
        ...(campos?.comisionPct ? { commissionPercent: Number(campos.comisionPct) } : {}),
      });
      setAviso("Costos y comisiones actualizados.");
      setCostosServicio((actual) => ({
        ...actual,
        [serviceId]: { costoFijo: "", costoPct: "", comisionFija: "", comisionPct: "" },
      }));
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(
        fallo instanceof Error ? fallo.message : "No pudimos actualizar costos y comisiones.",
      );
    }
  }

  async function habilitar(serviceId: string) {
    const sede = sucursalDisponibilidad[serviceId];
    if (!sede) return;
    setError(null);
    setAviso(null);
    try {
      await habilitarEnSucursal(sesion, serviceId, sede);
      setAviso("Tratamiento habilitado en la sucursal elegida.");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos habilitar el tratamiento.");
    }
  }

  async function deshabilitar(serviceId: string) {
    const sede = sucursalDisponibilidad[serviceId];
    if (!sede) return;
    setError(null);
    setAviso(null);
    try {
      await deshabilitarEnSucursal(sesion, serviceId, sede);
      setAviso("Tratamiento deshabilitado en la sucursal elegida.");
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos deshabilitar el tratamiento.");
    }
  }

  return (
    <>
      <h1>Tratamientos</h1>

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

      <section className="tarjeta" aria-labelledby="nuevo-tratamiento-titulo">
        <h2 id="nuevo-tratamiento-titulo" className="titulo-seccion">
          Nuevo tratamiento
        </h2>
        <div className="barra">
          <div className="campo campo-inline">
            <label htmlFor="codigo-tratamiento">Código</label>
            <input
              id="codigo-tratamiento"
              value={code}
              onChange={(evento) => setCode(evento.target.value)}
              placeholder="limpieza-facial"
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="nombre-tratamiento">Nombre</label>
            <input
              id="nombre-tratamiento"
              value={name}
              onChange={(evento) => setName(evento.target.value)}
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="duracion-tratamiento">Duración (min)</label>
            <input
              id="duracion-tratamiento"
              type="number"
              min={1}
              value={durationMinutes}
              onChange={(evento) => setDurationMinutes(evento.target.value)}
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="categoria-tratamiento">Categoría</label>
            <select
              id="categoria-tratamiento"
              value={categoryId}
              onChange={(evento) => setCategoryId(evento.target.value)}
            >
              <option value="">Sin categoría</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="campo campo-inline">
            <label htmlFor="precio-inicial">Precio inicial (opcional)</label>
            <input
              id="precio-inicial"
              value={precioInicial}
              onChange={(evento) => setPrecioInicial(evento.target.value)}
              placeholder="15000.00"
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="costo-profesional-fijo">Costo profesional fijo</label>
            <input
              id="costo-profesional-fijo"
              value={costoProfesionalFijo}
              onChange={(evento) => setCostoProfesionalFijo(evento.target.value)}
              placeholder="0.00"
              title="Valor fijo que se abona al profesional por sesión."
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="costo-profesional-porcentual">Costo profesional porcentual</label>
            <input
              id="costo-profesional-porcentual"
              type="number"
              min={0}
              max={100}
              value={costoProfesionalPorcentual}
              onChange={(evento) => setCostoProfesionalPorcentual(evento.target.value)}
              placeholder="0"
              title="Porcentaje del valor de venta de la sesión realizada."
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="comision-importe">Comisión por importe</label>
            <input
              id="comision-importe"
              value={comisionImporte}
              onChange={(evento) => setComisionImporte(evento.target.value)}
              placeholder="0.00"
              title="Valor fijo que se abona al vendedor por cada sesión vendida."
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="comision-porcentual">Comisión porcentual</label>
            <input
              id="comision-porcentual"
              type="number"
              min={0}
              max={100}
              value={comisionPorcentual}
              onChange={(evento) => setComisionPorcentual(evento.target.value)}
              placeholder="0"
              title="Porcentaje que puede combinarse con la comisión fija."
            />
          </div>
          <button
            type="button"
            onClick={() => void agregarTratamiento()}
            disabled={!code.trim() || !name.trim()}
          >
            Crear tratamiento
          </button>
        </div>
      </section>

      <section className="tarjeta" aria-labelledby="nueva-categoria-titulo">
        <h2 id="nueva-categoria-titulo" className="titulo-seccion">
          Nueva categoría
        </h2>
        <div className="barra">
          <div className="campo campo-inline">
            <label htmlFor="nombre-categoria">Nombre</label>
            <input
              id="nombre-categoria"
              value={nombreCategoria}
              onChange={(evento) => setNombreCategoria(evento.target.value)}
            />
          </div>
          <button
            type="button"
            className="secundario"
            onClick={() => void agregarCategoria()}
            disabled={!nombreCategoria.trim()}
          >
            Crear categoría
          </button>
        </div>
      </section>

      {lista.length === 0 ? (
        <div className="vacio">
          <p className="titulo-vacio">Sin tratamientos</p>
          <p className="ayuda">Cuando crees el primer tratamiento va a aparecer acá.</p>
        </div>
      ) : (
        [...porCategoria.entries()].map(([categoriaId, servicios]) => (
          <section key={categoriaId || "sin-categoria"} className="tarjeta">
            <h2 className="titulo-seccion">
              {categoriaId ? nombreCategoriaDe(categoriaId) : "Sin categoría"}
            </h2>
            <ul className="lista-simple">
              {servicios.map((servicio) => (
                <li key={servicio.id} className="barra">
                  <span>
                    {servicio.name} ({servicio.code}) · {servicio.duration_minutes} min ·{" "}
                    {servicio.price ? pesos(servicio.price.amountMinor) : "sin precio"} · costo
                    profesional {pesos(servicio.costs.costProfessionalFixedMinor)} +{" "}
                    {servicio.costs.costProfessionalPercent}% · comisión{" "}
                    {pesos(servicio.costs.commissionFixedMinor)} +{" "}
                    {servicio.costs.commissionPercent}%
                  </span>
                  <span className="campo campo-inline">
                    <input
                      aria-label={`Nuevo precio para ${servicio.name}`}
                      placeholder="precio"
                      value={precioServicio[servicio.id] ?? ""}
                      onChange={(evento) =>
                        setPrecioServicio((actual) => ({
                          ...actual,
                          [servicio.id]: evento.target.value,
                        }))
                      }
                    />
                    <select
                      aria-label={`Sucursal del precio de ${servicio.name}`}
                      value={sucursalPrecio[servicio.id] ?? ""}
                      onChange={(evento) =>
                        setSucursalPrecio((actual) => ({
                          ...actual,
                          [servicio.id]: evento.target.value,
                        }))
                      }
                    >
                      <option value="">Todo el negocio</option>
                      {sedes.map((sede) => (
                        <option key={sede.id} value={sede.id}>
                          {sede.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => void guardarPrecio(servicio.id)}
                    >
                      Fijar precio
                    </button>
                  </span>
                  <span className="campo campo-inline">
                    <select
                      aria-label={`Sucursal para disponibilidad de ${servicio.name}`}
                      value={sucursalDisponibilidad[servicio.id] ?? ""}
                      onChange={(evento) =>
                        setSucursalDisponibilidad((actual) => ({
                          ...actual,
                          [servicio.id]: evento.target.value,
                        }))
                      }
                    >
                      <option value="">Elegir sucursal…</option>
                      {sedes.map((sede) => (
                        <option key={sede.id} value={sede.id}>
                          {sede.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => void habilitar(servicio.id)}
                    >
                      Habilitar ahí
                    </button>
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => void deshabilitar(servicio.id)}
                    >
                      Deshabilitar ahí
                    </button>
                  </span>
                  <span className="campo campo-inline">
                    <input
                      aria-label={`Costo profesional fijo de ${servicio.name}`}
                      placeholder="costo profesional fijo"
                      value={costosServicio[servicio.id]?.costoFijo ?? ""}
                      onChange={(evento) =>
                        setCostosServicio((actual) => ({
                          ...actual,
                          [servicio.id]: {
                            costoFijo: evento.target.value,
                            costoPct: actual[servicio.id]?.costoPct ?? "",
                            comisionFija: actual[servicio.id]?.comisionFija ?? "",
                            comisionPct: actual[servicio.id]?.comisionPct ?? "",
                          },
                        }))
                      }
                    />
                    <input
                      aria-label={`Costo profesional porcentual de ${servicio.name}`}
                      placeholder="costo %"
                      type="number"
                      min={0}
                      max={100}
                      value={costosServicio[servicio.id]?.costoPct ?? ""}
                      onChange={(evento) =>
                        setCostosServicio((actual) => ({
                          ...actual,
                          [servicio.id]: {
                            costoFijo: actual[servicio.id]?.costoFijo ?? "",
                            costoPct: evento.target.value,
                            comisionFija: actual[servicio.id]?.comisionFija ?? "",
                            comisionPct: actual[servicio.id]?.comisionPct ?? "",
                          },
                        }))
                      }
                    />
                    <input
                      aria-label={`Comisión por importe de ${servicio.name}`}
                      placeholder="comisión importe"
                      value={costosServicio[servicio.id]?.comisionFija ?? ""}
                      onChange={(evento) =>
                        setCostosServicio((actual) => ({
                          ...actual,
                          [servicio.id]: {
                            costoFijo: actual[servicio.id]?.costoFijo ?? "",
                            costoPct: actual[servicio.id]?.costoPct ?? "",
                            comisionFija: evento.target.value,
                            comisionPct: actual[servicio.id]?.comisionPct ?? "",
                          },
                        }))
                      }
                    />
                    <input
                      aria-label={`Comisión porcentual de ${servicio.name}`}
                      placeholder="comisión %"
                      type="number"
                      min={0}
                      max={100}
                      value={costosServicio[servicio.id]?.comisionPct ?? ""}
                      onChange={(evento) =>
                        setCostosServicio((actual) => ({
                          ...actual,
                          [servicio.id]: {
                            costoFijo: actual[servicio.id]?.costoFijo ?? "",
                            costoPct: actual[servicio.id]?.costoPct ?? "",
                            comisionFija: actual[servicio.id]?.comisionFija ?? "",
                            comisionPct: evento.target.value,
                          },
                        }))
                      }
                    />
                    <button
                      type="button"
                      className="secundario"
                      onClick={() => void guardarCostos(servicio.id)}
                    >
                      Guardar costos y comisiones
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
