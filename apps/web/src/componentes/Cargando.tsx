import type { ReactNode } from "react";

/**
 * Indicador de carga: antes cada pantalla mostraba solo un texto plano ("Cargando…"), que en una
 * red lenta se lee igual a "esto se colgó". El giro deja claro que hay algo en curso.
 */
export function Cargando({ children }: { children: ReactNode }) {
  return (
    <p className="ayuda cargando">
      <span className="spinner" aria-hidden="true" />
      {children}
    </p>
  );
}
