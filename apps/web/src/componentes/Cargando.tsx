import type { ReactNode } from "react";

/**
 * Indicador de carga: antes cada pantalla mostraba solo un texto plano ("Cargando…"), que en una
 * red lenta se lee igual a "esto se colgó". El giro deja claro que hay algo en curso.
 *
 * `grande`: cuando el indicador es todo el contenido de la pantalla o tarjeta (no un detalle al
 * lado de otra cosa), se centra y ocupa más espacio en vez de quedar como una línea de texto
 * perdida arriba a la izquierda.
 */
export function Cargando({ children, grande = false }: { children: ReactNode; grande?: boolean }) {
  const texto = (
    <p className="ayuda cargando">
      <span className="spinner" aria-hidden="true" />
      {children}
    </p>
  );
  return grande ? <div className="cargando-grande">{texto}</div> : texto;
}
