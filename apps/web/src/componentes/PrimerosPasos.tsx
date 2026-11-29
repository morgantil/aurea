import { useEffect, useState } from "react";
import { pedir } from "../api.ts";
import { profesionales } from "../api-comisiones.ts";
import { servicios } from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Primeros pasos de un centro nuevo.
 *
 * Un centro recién dado de alta no puede dar turnos: sin tratamientos no hay qué ofrecer y sin
 * profesionales no hay a quién asignar. Este bloque muestra qué falta y permite cargarlo sin salir
 * del panel.
 *
 * El progreso se calcula con datos reales en cada carga: si alguien borra el último tratamiento, el
 * bloque vuelve a aparecer.
 */
export function PrimerosPasos({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [tratamientos, setTratamientos] = useState(0);
  const [cantidadProfesionales, setCantidadProfesionales] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [refresco, setRefresco] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    void refresco;
    let cancelado = false;
    setCargando(true);
    Promise.all([servicios(sesion, branchId), profesionales(sesion)])
      .then(([servs, profs]) => {
        if (cancelado) return;
        setTratamientos(servs.services.length);
        setCantidadProfesionales(
          profs.professionals.filter((p) => p.branch_id === branchId).length,
        );
      })
      .catch(() => {
        if (!cancelado) setError("No pudimos revisar si falta configurar algo.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  async function agregarTratamiento(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    // React recicla el evento: la referencia al formulario se toma antes del primer await
    const formulario = evento.currentTarget;
    setError(null);
    setAviso(null);
    const datos = new FormData(formulario);
    const nombre = String(datos.get("tratamiento") ?? "").trim();
    try {
      await pedir(sesion, "/v1/catalog/services", {
        method: "POST",
        body: JSON.stringify({
          code: nombre
            .toLowerCase()
            .normalize("NFD")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 40),
          name: nombre,
          durationMinutes: Number(datos.get("duracion") ?? 60),
          price: String(datos.get("precio") ?? "0"),
          branchId,
        }),
      });
      formulario.reset();
      setAviso(`Tratamiento "${nombre}" creado.`);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear el tratamiento.");
    }
  }

  async function agregarProfesional(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    setError(null);
    setAviso(null);
    const datos = new FormData(formulario);
    const nombre = String(datos.get("profesional") ?? "").trim();
    try {
      await pedir(sesion, "/v1/scheduling/professionals", {
        method: "POST",
        body: JSON.stringify({ fullName: nombre, branchId }),
      });
      formulario.reset();
      setAviso(`Profesional "${nombre}" creado.`);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear el profesional.");
    }
  }

  if (cargando) return null;

  // cuando termina la configuración se muestra la confirmación: antes desaparecía con el bloque
  if (tratamientos > 0 && cantidadProfesionales > 0) {
    if (!aviso) return null;
    return (
      <p className="exito" role="status">
        {aviso} Ya podés dar turnos.
      </p>
    );
  }

  return (
    <section className="tarjeta" aria-labelledby="primeros-pasos">
      <h2 id="primeros-pasos" className="titulo-seccion">
        Para empezar a trabajar
      </h2>
      <p className="ayuda">
        Sin tratamientos y profesionales no se pueden dar turnos. Son dos minutos.
      </p>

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
        <div className="campo campo-inline" style={{ flex: "1 1 8rem" }}>
          <label htmlFor="pp-servicios">Tratamientos</label>
          <input
            id="pp-servicios"
            value={tratamientos}
            readOnly
            aria-describedby="pp-servicios-estado"
          />
          <p id="pp-servicios-estado" className="ayuda">
            {tratamientos > 0 ? "listo" : "falta"}
          </p>
        </div>
        <div className="campo campo-inline" style={{ flex: "1 1 8rem" }}>
          <label htmlFor="pp-profesionales">Profesionales</label>
          <input
            id="pp-profesionales"
            value={cantidadProfesionales}
            readOnly
            aria-describedby="pp-profesionales-estado"
          />
          <p id="pp-profesionales-estado" className="ayuda">
            {cantidadProfesionales > 0 ? "listo" : "falta"}
          </p>
        </div>
      </div>

      {tratamientos === 0 ? (
        <form onSubmit={agregarTratamiento} aria-labelledby="pp-form-servicio">
          <h3 id="pp-form-servicio" className="titulo-seccion">
            Primer tratamiento
          </h3>
          <div className="campo">
            <label htmlFor="pp-tratamiento">Nombre</label>
            <input id="pp-tratamiento" name="tratamiento" placeholder="Limpieza facial" required />
          </div>
          <div className="barra">
            <div className="campo campo-inline">
              <label htmlFor="pp-duracion">Duración (min)</label>
              <input id="pp-duracion" name="duracion" type="number" min={5} defaultValue={60} />
            </div>
            <div className="campo campo-inline">
              <label htmlFor="pp-precio">Precio</label>
              <input
                id="pp-precio"
                name="precio"
                inputMode="decimal"
                placeholder="450.00"
                required
              />
            </div>
          </div>
          <button type="submit">Crear tratamiento</button>
        </form>
      ) : null}

      {cantidadProfesionales === 0 ? (
        <form onSubmit={agregarProfesional} aria-labelledby="pp-form-profesional">
          <h3 id="pp-form-profesional" className="titulo-seccion">
            Primer profesional
          </h3>
          <div className="campo">
            <label htmlFor="pp-profesional">Nombre y apellido</label>
            <input id="pp-profesional" name="profesional" placeholder="Sofía Ruiz" required />
          </div>
          <button type="submit">Crear profesional</button>
        </form>
      ) : null}
    </section>
  );
}
