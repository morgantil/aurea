import type { ReactNode } from "react";
import type { Sesion } from "../sesion.ts";
import { Icono } from "./Icono.tsx";

export type Vista =
  | "panel"
  | "agenda"
  | "pacientes"
  | "venta"
  | "cobros"
  | "fichas"
  | "reportes"
  | "inventario"
  | "comisiones"
  | "comunicacion"
  | "plan"
  | "auditoria"
  | "copiloto"
  | "ajustes"
  | "caja";

/**
 * Marco de la aplicación: cabecera, navegación y botón de salir.
 *
 * La navegación es la misma lista semántica en todos los anchos y marca la vista actual con
 * `aria-current="page"`. En pantallas chicas se envuelve debajo del logotipo.
 */
export function Marco({
  sesion,
  vista,
  onVista,
  onSalir,
  children,
}: {
  sesion: Sesion;
  vista: Vista;
  onVista: (vista: Vista) => void;
  onSalir: () => void;
  children: ReactNode;
}) {
  const enlaces: { id: Vista; texto: string }[] = [
    { id: "panel", texto: "Panel" },
    { id: "agenda", texto: "Agenda" },
    { id: "pacientes", texto: "Pacientes" },
    { id: "venta", texto: "Venta" },
    { id: "cobros", texto: "Cobros" },
    { id: "fichas", texto: "Fichas" },
    { id: "reportes", texto: "Reportes" },
    { id: "inventario", texto: "Inventario" },
    { id: "comisiones", texto: "Comisiones" },
    { id: "comunicacion", texto: "Mensajes" },
    { id: "plan", texto: "Plan" },
    { id: "auditoria", texto: "Auditoría" },
    { id: "copiloto", texto: "Copiloto" },
    { id: "ajustes", texto: "Ajustes" },
    { id: "caja", texto: "Caja" },
  ];

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="site-logo" href="/" onClick={(evento) => evento.preventDefault()}>
            AUREA
          </a>
          <nav className="site-nav" aria-label="Principal">
            <ul className="site-menu">
              {enlaces.map((enlace) => (
                <li key={enlace.id}>
                  <button
                    type="button"
                    className="enlace-nav"
                    onClick={() => onVista(enlace.id)}
                    aria-current={vista === enlace.id ? "page" : undefined}
                  >
                    <Icono nombre={enlace.id} />
                    {enlace.texto}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <button type="button" className="secundario" onClick={onSalir}>
            Salir
          </button>
        </div>
      </header>
      <main>{children}</main>
      <p className="ayuda pie">Sesión: {sesion.tenant.slice(0, 8)}…</p>
    </>
  );
}
