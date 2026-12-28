import { useEffect, useState } from "react";
import {
  crearEntidadLegal,
  crearSucursal,
  desactivarSucursal,
  type EntidadLegal,
  entidadesLegales,
  sucursales,
} from "../api.ts";
import {
  type AjusteResuelto,
  ajustes,
  ajustesDelNegocio,
  CLAVES,
  CLAVES_NEGOCIO,
  guardarAjuste,
  guardarAjusteDelNegocio,
  textoOrigen,
} from "../api-ajustes.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import type { Sesion } from "../sesion.ts";

/**
 * Ajustes de la sucursal.
 *
 * Cada valor dice **de dónde viene**: si está definido en la sucursal, heredado del negocio o puesto
 * por la plataforma. Sin eso, un cambio «que no toma» es imposible de diagnosticar.
 */
export function Ajustes({
  sesion,
  branchId,
  onSucursalesCambiaron,
}: {
  sesion: Sesion;
  branchId: string;
  onSucursalesCambiaron?: () => void;
}) {
  const [valores, setValores] = useState<Record<string, AjusteResuelto>>({});
  const [edicion, setEdicion] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    // `refresco` es el disparador explícito de recarga; se lee para que la dependencia sea real
    void refresco;
    if (!branchId) return;
    let cancelado = false;
    setCargando(true);
    ajustes(sesion, branchId)
      .then((datos) => {
        if (cancelado) return;
        const mapa: Record<string, AjusteResuelto> = {};
        for (const ajuste of datos.settings) mapa[ajuste.key] = ajuste;
        setValores(mapa);
        setEdicion(
          Object.fromEntries(
            datos.settings.map((ajuste) => [ajuste.key, String(ajuste.value ?? "")]),
          ),
        );
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer la configuración.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  async function guardar(clave: (typeof CLAVES)[number]) {
    setError(null);
    setAviso(null);
    const crudo = edicion[clave.key] ?? "";
    const valor = clave.tipo === "boolean" ? crudo === "true" : Number(crudo);

    if (clave.tipo === "number" && Number.isNaN(valor)) {
      setError("El valor tiene que ser un número.");
      return;
    }

    try {
      await guardarAjuste(sesion, {
        key: clave.key,
        value: valor,
        scopeType: "branch",
        scopeId: branchId,
      });
      setAviso(`Guardado: ${clave.label}.`);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos guardar el ajuste.");
    }
  }

  return (
    <>
      <h1>Ajustes de la sucursal</h1>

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

      {!branchId ? (
        <p className="ayuda">Elegí una sucursal en el panel para configurarla.</p>
      ) : null}

      {cargando ? <Cargando grande>Cargando configuración…</Cargando> : null}

      {!cargando && branchId
        ? CLAVES.map((clave) => {
            const actual = valores[clave.key];
            return (
              <section className="tarjeta" key={clave.key} aria-labelledby={`ajuste-${clave.key}`}>
                <h2 id={`ajuste-${clave.key}`} className="titulo-seccion">
                  {clave.label}
                </h2>

                <div className="campo">
                  <label htmlFor={`campo-${clave.key}`}>Valor</label>
                  {clave.tipo === "boolean" ? (
                    <select
                      id={`campo-${clave.key}`}
                      value={edicion[clave.key] ?? "false"}
                      onChange={(evento) =>
                        setEdicion((previo) => ({ ...previo, [clave.key]: evento.target.value }))
                      }
                    >
                      <option value="true">Sí</option>
                      <option value="false">No</option>
                    </select>
                  ) : (
                    <input
                      id={`campo-${clave.key}`}
                      type="number"
                      min={1}
                      value={edicion[clave.key] ?? ""}
                      onChange={(evento) =>
                        setEdicion((previo) => ({ ...previo, [clave.key]: evento.target.value }))
                      }
                    />
                  )}
                  <span className="ayuda">{clave.ayuda}</span>
                  <span className="ayuda">
                    Origen actual: <strong>{textoOrigen(actual?.source ?? "default")}</strong>
                  </span>
                </div>

                <button type="button" className="secundario" onClick={() => void guardar(clave)}>
                  Guardar en esta sucursal
                </button>
              </section>
            );
          })
        : null}

      <PaisYMonedaDelNegocio sesion={sesion} />
      <SucursalesDelNegocio sesion={sesion} onCambio={onSucursalesCambiaron} />
    </>
  );
}

/**
 * País y moneda del negocio (FIN-16, HU-127).
 *
 * Alcance tenant, no por sucursal: no depende de `branchId`, igual que `SucursalesDelNegocio`.
 * Hoy solo hay una opción válida para cada clave (Argentina/ARS) — el backend la rechaza si se
 * manda otra, así que el select no necesita más validación que mostrar esa única opción.
 */
function PaisYMonedaDelNegocio({ sesion }: { sesion: Sesion }) {
  const [valores, setValores] = useState<Record<string, AjusteResuelto>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    ajustesDelNegocio(sesion)
      .then((datos) => {
        if (cancelado) return;
        const mapa: Record<string, AjusteResuelto> = {};
        for (const ajuste of datos.settings) mapa[ajuste.key] = ajuste;
        setValores(mapa);
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer el país y la moneda.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion]);

  async function guardar(clave: (typeof CLAVES_NEGOCIO)[keyof typeof CLAVES_NEGOCIO]) {
    setError(null);
    setAviso(null);
    const valor = String(valores[clave.key]?.value ?? clave.opciones[0]?.value ?? "");
    try {
      await guardarAjusteDelNegocio(sesion, clave.key, valor);
      setValores((actual) => ({
        ...actual,
        [clave.key]: { key: clave.key, value: valor, source: "tenant" },
      }));
      setAviso(`${clave.label} guardado.`);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : `No pudimos guardar ${clave.label}.`);
    }
  }

  if (cargando) return <Cargando>Cargando país y moneda…</Cargando>;

  return (
    <section className="tarjeta" aria-labelledby="pais-moneda-titulo">
      <h2 id="pais-moneda-titulo" className="titulo-seccion">
        País y moneda del negocio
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

      {Object.values(CLAVES_NEGOCIO).map((clave) => {
        const actual = valores[clave.key];
        const valor = String(actual?.value ?? clave.opciones[0]?.value ?? "");
        return (
          <div className="campo" key={clave.key}>
            <label htmlFor={`negocio-${clave.key}`}>{clave.label}</label>
            <select id={`negocio-${clave.key}`} value={valor} disabled>
              {clave.opciones.map((opcion) => (
                <option key={opcion.value} value={opcion.value}>
                  {opcion.label}
                </option>
              ))}
            </select>
            <span className="ayuda">
              Origen actual: <strong>{textoOrigen(actual?.source ?? "default")}</strong>
            </span>
            <button type="button" className="chico secundario" onClick={() => void guardar(clave)}>
              Guardar
            </button>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Sucursales del negocio (ORG-01/ORG-02, HU-124).
 *
 * No depende de `branchId`: a diferencia de los ajustes de arriba, esto es del negocio entero, no
 * de una sucursal puntual. Todo negocio ya nace con una entidad legal y una sucursal (alta desde
 * `/admin`), así que el caso común es agregar una sucursal más reusando esa entidad legal — el
 * formulario de entidad legal nueva queda oculto salvo que se pida explícitamente.
 */
function SucursalesDelNegocio({ sesion, onCambio }: { sesion: Sesion; onCambio?: () => void }) {
  const [lista, setLista] = useState<
    { id: string; name: string; legal_name: string; active: boolean }[]
  >([]);
  const [entidades, setEntidades] = useState<EntidadLegal[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refresco, setRefresco] = useState(0);
  const [alta, setAlta] = useState(false);
  const [altaEntidad, setAltaEntidad] = useState(false);

  const [nombre, setNombre] = useState("");
  const [legalEntityId, setLegalEntityId] = useState("");
  const [zonaHoraria, setZonaHoraria] = useState("America/Argentina/Buenos_Aires");
  const [direccion, setDireccion] = useState("");
  const [puntoFiscal, setPuntoFiscal] = useState("");

  const [razonSocial, setRazonSocial] = useState("");
  const [identificadorFiscal, setIdentificadorFiscal] = useState("");
  const [condicionImpositiva, setCondicionImpositiva] = useState("");

  useEffect(() => {
    void refresco;
    let cancelado = false;
    setCargando(true);
    Promise.all([sucursales(sesion), entidadesLegales(sesion)])
      .then(([ramas, legales]) => {
        if (cancelado) return;
        setLista(ramas.branches);
        setEntidades(legales.legalEntities);
        setLegalEntityId((actual) => actual || (legales.legalEntities[0]?.id ?? ""));
      })
      .catch((fallo: unknown) => {
        if (!cancelado)
          setError(fallo instanceof Error ? fallo.message : "No pudimos leer las sucursales.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, refresco]);

  async function crear(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setAviso(null);
    try {
      await crearSucursal(sesion, {
        name: nombre.trim(),
        legalEntityId,
        timeZone: zonaHoraria.trim(),
        ...(direccion.trim() ? { address: direccion.trim() } : {}),
        ...(puntoFiscal.trim() ? { fiscalPoint: puntoFiscal.trim() } : {}),
      });
      setAviso(`Sucursal "${nombre}" creada.`);
      setNombre("");
      setDireccion("");
      setPuntoFiscal("");
      setAlta(false);
      setRefresco((valor) => valor + 1);
      onCambio?.();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la sucursal.");
    }
  }

  async function crearEntidad(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setAviso(null);
    try {
      const resultado = await crearEntidadLegal(sesion, {
        legalName: razonSocial.trim(),
        taxId: identificadorFiscal.trim(),
        taxCondition: condicionImpositiva.trim(),
      });
      setAviso(`Entidad legal "${razonSocial}" creada.`);
      setRazonSocial("");
      setIdentificadorFiscal("");
      setCondicionImpositiva("");
      setAltaEntidad(false);
      setLegalEntityId(resultado.id);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear la entidad legal.");
    }
  }

  async function desactivar(id: string, name: string) {
    setError(null);
    setAviso(null);
    try {
      await desactivarSucursal(sesion, id);
      setAviso(`Sucursal "${name}" desactivada.`);
      setRefresco((valor) => valor + 1);
      onCambio?.();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos desactivar la sucursal.");
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="sucursales-negocio">
      <h2 id="sucursales-negocio" className="titulo-seccion">
        Sucursales del negocio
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

      {cargando ? <Cargando grande>Cargando sucursales…</Cargando> : null}

      {!cargando ? (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Entidad legal</th>
              <th>Estado</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((rama) => (
              <tr key={rama.id}>
                <td>{rama.name}</td>
                <td>{rama.legal_name}</td>
                <td>{rama.active ? "Activa" : "Inactiva"}</td>
                <td>
                  {rama.active ? (
                    <button
                      type="button"
                      className="secundario chico"
                      onClick={() => void desactivar(rama.id, rama.name)}
                    >
                      Desactivar
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <div className="accesos">
        <button type="button" onClick={() => setAlta((valor) => !valor)} aria-expanded={alta}>
          {alta ? "Cerrar alta" : "Nueva sucursal"}
        </button>
      </div>

      {alta ? (
        <form onSubmit={crear}>
          <div className="campo">
            <label htmlFor="suc-nombre">Nombre</label>
            <input
              id="suc-nombre"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
              placeholder="Sede Centro"
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="suc-entidad">Entidad legal</label>
            {entidades.length > 0 ? (
              <select
                id="suc-entidad"
                value={legalEntityId}
                onChange={(evento) => setLegalEntityId(evento.target.value)}
                required
              >
                {entidades.map((entidad) => (
                  <option key={entidad.id} value={entidad.id}>
                    {entidad.legal_name}
                  </option>
                ))}
              </select>
            ) : (
              <p className="ayuda">
                Todavía no hay ninguna entidad legal. Creá una abajo antes de poder dar de alta una
                sucursal.
              </p>
            )}
          </div>
          <div className="campo">
            <label htmlFor="suc-zona">Zona horaria (IANA)</label>
            <input
              id="suc-zona"
              value={zonaHoraria}
              onChange={(evento) => setZonaHoraria(evento.target.value)}
              placeholder="America/Argentina/Buenos_Aires"
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="suc-direccion">Dirección (opcional)</label>
            <input
              id="suc-direccion"
              value={direccion}
              onChange={(evento) => setDireccion(evento.target.value)}
            />
          </div>
          <div className="campo">
            <label htmlFor="suc-punto-fiscal">Punto de venta fiscal (opcional)</label>
            <input
              id="suc-punto-fiscal"
              value={puntoFiscal}
              onChange={(evento) => setPuntoFiscal(evento.target.value)}
              placeholder="0001"
            />
          </div>
          <button type="submit" disabled={!legalEntityId}>
            Crear sucursal
          </button>
        </form>
      ) : null}

      <div className="accesos">
        <button
          type="button"
          className="secundario chico"
          onClick={() => setAltaEntidad((valor) => !valor)}
          aria-expanded={altaEntidad}
        >
          {altaEntidad ? "Cerrar" : "Agregar otra entidad legal"}
        </button>
      </div>

      {altaEntidad ? (
        <form onSubmit={crearEntidad}>
          <div className="campo">
            <label htmlFor="ent-razon">Razón social</label>
            <input
              id="ent-razon"
              value={razonSocial}
              onChange={(evento) => setRazonSocial(evento.target.value)}
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="ent-fiscal">Identificador fiscal</label>
            <input
              id="ent-fiscal"
              value={identificadorFiscal}
              onChange={(evento) => setIdentificadorFiscal(evento.target.value)}
              placeholder="30-71234567-8"
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="ent-condicion">Condición impositiva</label>
            <input
              id="ent-condicion"
              value={condicionImpositiva}
              onChange={(evento) => setCondicionImpositiva(evento.target.value)}
              placeholder="responsable_inscripto"
              required
            />
          </div>
          <button type="submit">Crear entidad legal</button>
        </form>
      ) : null}
    </section>
  );
}
