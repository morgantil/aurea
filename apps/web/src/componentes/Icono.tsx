/**
 * Íconos de la navegación.
 *
 * Trazos simples en SVG en línea: no hace falta una librería para trece símbolos, y así no se
 * agrega peso ni una dependencia que después haya que mantener.
 */
const TRAZOS: Record<string, string> = {
  panel: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  agenda: "M4 6h16v14H4zM8 3v4M16 3v4M4 11h16",
  pacientes: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11h4M19 9v4",
  venta: "M3 6h18l-2 9H5zM7 20a1 1 0 100-2 1 1 0 000 2zM18 20a1 1 0 100-2 1 1 0 000 2z",
  cobros: "M3 7h18v10H3zM3 11h18M7 15h4",
  fichas: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5",
  reportes: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  inventario: "M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10",
  comisiones: "M12 3v18M8 7h6a2 2 0 010 4H9a2 2 0 000 4h7",
  comunicacion: "M3 5h18v11H8l-5 4zM7 9h10M7 12h6",
  plan: "M12 3l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z",
  auditoria: "M12 3l8 3v6c0 5-3 8-8 9-5-1-8-4-8-9V6zM9 12l2 2 4-4",
  copiloto: "M4 5h16v10H9l-5 4zM9 10h.01M13 10h.01M17 10h.01",
  ajustes:
    "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  caja: "M3 8h18v11H3zM3 8l3-4h12l3 4M9 12h6",
  tratamientos: "M9 3h6v4H9zM7 7h10l1 14H6zM10 11v6M14 11v6",
};

export function Icono({ nombre, className }: { nombre: string; className?: string }) {
  const trazo = TRAZOS[nombre] ?? TRAZOS.panel;
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={trazo} />
    </svg>
  );
}
