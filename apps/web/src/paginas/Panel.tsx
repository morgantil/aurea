import type { Branch } from "../api.ts";
import type { Vista } from "../componentes/Marco.tsx";

/**
 * Panel: resumen y elección de sucursal activa.
 *
 * La sucursal se elige acá y manda en todas las pantallas; se muestra siempre para que nadie
 * trabaje sin saber en qué sede está operando.
 */
export function Panel({
  branches,
  branchId,
  onBranch,
  onVista,
}: {
  branches: Branch[];
  branchId: string;
  onBranch: (id: string) => void;
  onVista: (vista: Vista) => void;
}) {
  return (
    <>
      <h1>Panel</h1>

      <section className="tarjeta" aria-labelledby="sucursal-titulo">
        <h2 id="sucursal-titulo" className="titulo-seccion">
          Sucursal activa
        </h2>

        {branches.length === 0 ? (
          <p className="ayuda">Todavía no hay sucursales cargadas para este negocio.</p>
        ) : (
          <div className="campo">
            <label htmlFor="sucursal">Elegí la sucursal con la que vas a trabajar</label>
            <select
              id="sucursal"
              name="sucursal"
              value={branchId}
              onChange={(evento) => onBranch(evento.target.value)}
              required
            >
              {branches.map((rama) => (
                <option key={rama.id} value={rama.id}>
                  {rama.name} — {rama.legal_name}
                </option>
              ))}
            </select>
            <span className="ayuda">Todo lo que hagas se registra en esta sucursal.</span>
          </div>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="accesos-titulo">
        <h2 id="accesos-titulo" className="titulo-seccion">
          Trabajo del día
        </h2>
        <div className="accesos">
          <button type="button" onClick={() => onVista("agenda")} disabled={!branchId}>
            Ver la agenda
          </button>
          <button
            type="button"
            className="secundario"
            onClick={() => onVista("caja")}
            disabled={!branchId}
          >
            Abrir la caja
          </button>
        </div>
      </section>
    </>
  );
}
