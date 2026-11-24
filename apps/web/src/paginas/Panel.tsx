import { useEffect, useState } from "react";
import type { Sesion } from "../sesion.ts";

interface Sucursal {
  id: string;
  name: string;
  legal_name: string;
  active: boolean;
}

/**
 * Panel: cabecera con navegación y selector de sucursal.
 *
 * Una sola lista semántica de navegación en todos los anchos; en pantallas chicas se abre como
 * popover del botón y `aria-current="page"` marca dónde está la persona.
 */
export function Panel({ sesion, onSalir }: { sesion: Sesion; onSalir: () => void }) {
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [sucursalId, setSucursalId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let cancelado = false;

    fetch("/api/v1/org/branches", {
      headers: {
        authorization: `Bearer ${sesion.token}`,
        "x-tenant-id": sesion.tenant,
        "x-user-id": "",
      },
    })
      .then(async (respuesta) => {
        if (cancelado) return;
        if (!respuesta.ok) {
          const problema = (await respuesta.json().catch(() => null)) as { detail?: string } | null;
          setError(problema?.detail ?? "No pudimos cargar las sucursales.");
          return;
        }
        const datos = (await respuesta.json()) as { branches?: Sucursal[] };
        const activas = (datos.branches ?? []).filter((sucursal) => sucursal.active);
        setSucursales(activas);
        if (activas[0]) setSucursalId(activas[0].id);
      })
      .catch(() => {
        if (!cancelado) setError("No hay conexión con el servidor.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });

    return () => {
      cancelado = true;
    };
  }, [sesion]);

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="site-logo" href="/">
            AUREA
          </a>
          <nav className="site-nav" aria-label="Principal">
            <button
              className="menu-button"
              type="button"
              popoverTarget="menu-principal"
              aria-controls="menu-principal"
            >
              Menú
            </button>
            <ul id="menu-principal" className="site-menu" popover="auto">
              <li>
                <a href="/" aria-current="page">
                  Panel
                </a>
              </li>
              <li>
                <a href="/pacientes">Pacientes</a>
              </li>
              <li>
                <a href="/agenda">Agenda</a>
              </li>
              <li>
                <a href="/caja">Caja</a>
              </li>
            </ul>
          </nav>
          <button type="button" className="secundario" onClick={onSalir}>
            Salir
          </button>
        </div>
      </header>

      <main>
        <h1>Panel</h1>

        <section className="tarjeta" aria-labelledby="sucursal-titulo">
          <h2 id="sucursal-titulo" className="titulo-seccion">
            Sucursal activa
          </h2>

          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}

          {cargando ? <p className="ayuda">Cargando sucursales…</p> : null}

          {!cargando && sucursales.length === 0 && !error ? (
            <p className="ayuda">Todavía no hay sucursales cargadas para este negocio.</p>
          ) : null}

          {sucursales.length > 0 ? (
            <div className="campo">
              <label htmlFor="sucursal">Elegí la sucursal con la que vas a trabajar</label>
              <select
                id="sucursal"
                name="sucursal"
                value={sucursalId}
                onChange={(evento) => setSucursalId(evento.target.value)}
                required
              >
                {sucursales.map((sucursal) => (
                  <option key={sucursal.id} value={sucursal.id}>
                    {sucursal.name} — {sucursal.legal_name}
                  </option>
                ))}
              </select>
              <span className="ayuda">
                Todo lo que hagas se registra en esta sucursal. Podés cambiarla cuando quieras.
              </span>
            </div>
          ) : null}
        </section>

        <section className="tarjeta" aria-labelledby="siguiente-titulo">
          <h2 id="siguiente-titulo" className="titulo-seccion">
            Qué sigue
          </h2>
          <p className="ayuda" style={{ margin: 0 }}>
            Pacientes, agenda y caja llegan en las próximas fases. Esta es la base del sistema:
            sesión, negocio y sucursal funcionando de punta a punta.
          </p>
        </section>
      </main>
    </>
  );
}
