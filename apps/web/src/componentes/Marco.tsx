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
  | "caja"
  | "tratamientos"
  | "paquetes"
  | "actualizarPrecios";

const ETIQUETAS: Record<Vista, string> = {
  panel: "Panel",
  agenda: "Agenda",
  pacientes: "Pacientes",
  venta: "Venta",
  cobros: "Cobros",
  fichas: "Fichas",
  reportes: "Reportes",
  inventario: "Inventario",
  comisiones: "Comisiones",
  comunicacion: "Mensajes",
  plan: "Plan",
  auditoria: "Auditoría",
  copiloto: "Copiloto",
  ajustes: "Ajustes",
  caja: "Caja",
  tratamientos: "Tratamientos",
  paquetes: "Paquetes",
  actualizarPrecios: "Actualizar precios",
};

/** Lo que se usa todo el día va siempre visible; el resto, agrupado. */
const PRINCIPALES: Vista[] = ["panel", "agenda", "pacientes", "venta", "cobros", "fichas"];
const SECUNDARIAS: Vista[] = [
  "tratamientos",
  "paquetes",
  "actualizarPrecios",
  "reportes",
  "inventario",
  "comisiones",
  "comunicacion",
  "plan",
  "auditoria",
  "copiloto",
  "ajustes",
  "caja",
];

/**
 * Marco de la aplicación: cabecera, navegación y botón de salir.
 *
 * Con quince secciones una sola fila no alcanza: seis quedaban fuera de vista. Las de uso diario
 * están siempre visibles y el resto se agrupa en «Más», sin JavaScript.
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
  const enSecundarias = SECUNDARIAS.includes(vista);

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="site-logo" href="/" onClick={(evento) => evento.preventDefault()}>
            AUREA
          </a>
          <nav className="site-nav" aria-label="Principal">
            <ul className="site-menu">
              {PRINCIPALES.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    className="enlace-nav"
                    onClick={() => onVista(id)}
                    aria-current={vista === id ? "page" : undefined}
                  >
                    <Icono nombre={id} />
                    {ETIQUETAS[id]}
                  </button>
                </li>
              ))}
            </ul>
            {/*
             * Fuera de `.site-menu` a propósito: ese `<ul>` tiene `overflow-x: auto` para no
             * desbordar con quince secciones, y eso fuerza `overflow-y` a `auto` también (regla
             * del spec de CSS, no un descuido) — cualquier desplegable `position: absolute`
             * dentro quedaba recortado verticalmente. Un `<ul>` propio, sin overflow, deja al
             * desplegable escapar sin tocar el scroll horizontal de arriba.
             */}
            <ul className="site-menu-mas">
              <li>
                <details className="mas">
                  {/*
                   * Siempre dice "Más", aunque la vista activa sea una secundaria: si cambiara al
                   * nombre de la sección (p. ej. "Inventario") deja de leerse como un menú con más
                   * opciones, y el ancho variable corre al resto de la cabecera entre un toque y el
                   * siguiente. El resaltado de "activo" (mismo color que las principales) ya avisa
                   * que hay una sección secundaria elegida, sin tocar el texto.
                   */}
                  <summary className={`enlace-nav ${enSecundarias ? "activo" : ""}`}>
                    <Icono nombre="ajustes" />
                    Más
                  </summary>
                  <ul className="menu-mas">
                    {SECUNDARIAS.map((id) => (
                      <li key={id}>
                        <button
                          type="button"
                          className="enlace-nav"
                          onClick={(evento) => {
                            onVista(id);
                            const detalle = evento.currentTarget.closest("details");
                            detalle?.removeAttribute("open");
                          }}
                          aria-current={vista === id ? "page" : undefined}
                        >
                          <Icono nombre={id} />
                          {ETIQUETAS[id]}
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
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
