import { useEffect, useState } from "react";
import {
  type AjusteResuelto,
  ajustes,
  CLAVES,
  guardarAjuste,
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
export function Ajustes({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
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
    </>
  );
}
