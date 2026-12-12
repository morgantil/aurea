import { useEffect, useState } from "react";
import { agenda, type Branch, hoy, pesos } from "../api.ts";
import { antiguedad } from "../api-cobros.ts";
import { mesActual, tablero } from "../api-reportes.ts";
import { Cargando } from "../componentes/Cargando.tsx";
import type { Vista } from "../componentes/Marco.tsx";
import { PrimerosPasos } from "../componentes/PrimerosPasos.tsx";
import type { Sesion } from "../sesion.ts";

interface Resumen {
  facturadoMes: string;
  turnosHoy: number;
  deuda: string;
  atendidos: number;
  variacion: number;
  direccion: "up" | "down" | "flat";
}

/**
 * Panel: el estado del negocio de un vistazo.
 *
 * Cuatro números que el dueño mira al entrar —facturado del mes, turnos de hoy, deuda pendiente y
 * la variación contra el mes anterior— más la sucursal activa, que condiciona todo lo demás.
 */
export function Panel({
  sesion,
  branches,
  cargandoSucursales,
  branchId,
  onBranch,
  onVista,
}: {
  sesion: Sesion;
  branches: Branch[];
  cargandoSucursales: boolean;
  branchId: string;
  onBranch: (id: string) => void;
  onVista: (vista: Vista) => void;
}) {
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const [tableroMes, turnos, deudas] = await Promise.all([
          tablero(sesion, mesActual()),
          branchId ? agenda(sesion, branchId, hoy()) : Promise.resolve({ appointments: [] }),
          antiguedad(sesion),
        ]);
        if (cancelado) return;
        setResumen({
          facturadoMes: tableroMes.revenue.totalMinor,
          turnosHoy: turnos.appointments.length,
          deuda: deudas.totals.total,
          atendidos: tableroMes.appointments.attended,
          variacion: tableroMes.revenue.variation.percent,
          direccion: tableroMes.revenue.variation.direction,
        });
      } catch (fallo) {
        if (!cancelado) {
          setError(fallo instanceof Error ? fallo.message : "No pudimos cargar el resumen.");
        }
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId]);

  return (
    <>
      <h1>Panel</h1>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      <PrimerosPasos sesion={sesion} branchId={branchId} />

      <div className="kpis">
        <div className="kpi">
          <p className="kpi-etiqueta">Facturado del mes</p>
          <p className="kpi-valor">{pesos(resumen?.facturadoMes ?? "0")}</p>
          <p className={`kpi-detalle ${resumen?.direccion === "down" ? "baja" : ""}`}>
            {resumen
              ? resumen.direccion === "flat"
                ? "igual que el mes anterior"
                : `${resumen.variacion > 0 ? "+" : ""}${resumen.variacion} % vs. anterior`
              : "calculando…"}
          </p>
        </div>
        <div className="kpi">
          <p className="kpi-etiqueta">Turnos de hoy</p>
          <p className="kpi-valor">{resumen?.turnosHoy ?? 0}</p>
          <p className="kpi-detalle">en la sucursal activa</p>
        </div>
        <div className="kpi">
          <p className="kpi-etiqueta">Deuda pendiente</p>
          <p className="kpi-valor">{pesos(resumen?.deuda ?? "0")}</p>
          <p className="kpi-detalle">de todos los pacientes</p>
        </div>
        <div className="kpi">
          <p className="kpi-etiqueta">Atendidos del mes</p>
          <p className="kpi-valor">{resumen?.atendidos ?? 0}</p>
          <p className="kpi-detalle">turnos marcados como atendidos</p>
        </div>
      </div>

      <section className="tarjeta" aria-labelledby="sucursal-titulo">
        <h2 id="sucursal-titulo" className="titulo-seccion">
          Sucursal activa
        </h2>

        {cargandoSucursales ? (
          <Cargando grande>Cargando sucursales…</Cargando>
        ) : branches.length === 0 ? (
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
            onClick={() => onVista("venta")}
            disabled={!branchId}
          >
            Cobrar una venta
          </button>
          <button type="button" className="secundario" onClick={() => onVista("cobros")}>
            Ver quién debe
          </button>
          <button type="button" className="secundario" onClick={() => onVista("reportes")}>
            Reportes
          </button>
        </div>
      </section>
    </>
  );
}
