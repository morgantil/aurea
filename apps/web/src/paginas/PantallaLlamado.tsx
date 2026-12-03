import { useEffect, useState } from "react";

interface Cola {
  current: { ticketNumber: number } | null;
  next: { ticketNumber: number }[];
}

/**
 * Pantalla pública de llamado (AGE-11): sin sesión, pensada para un televisor en la sala de
 * espera. Se entra por `/llamado?tenant=<id>&branch=<id>` y se refresca sola — "actualizada en
 * pocos segundos" es el criterio de aceptación real, no un canal en tiempo real.
 */
export function PantallaLlamado({ tenantId, branchId }: { tenantId: string; branchId: string }) {
  const [cola, setCola] = useState<Cola | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;

    async function pedir() {
      try {
        const respuesta = await fetch(
          `/api/v1/scheduling/checkins/public?branchId=${encodeURIComponent(branchId)}`,
          { headers: { "x-tenant-id": tenantId } },
        );
        if (!respuesta.ok) throw new Error("No pudimos leer la cola.");
        const datos = (await respuesta.json()) as Cola;
        if (!cancelado) {
          setCola(datos);
          setError(null);
        }
      } catch {
        if (!cancelado) setError("Sin conexión con el sistema. Reintentando…");
      }
    }

    void pedir();
    const intervalo = setInterval(() => void pedir(), 4000);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, [tenantId, branchId]);

  return (
    <main className="pantalla-llamado">
      <p className="pantalla-llamado-actual-etiqueta">Atendiendo ahora</p>
      <p className="pantalla-llamado-actual-numero">
        {cola?.current ? cola.current.ticketNumber : "—"}
      </p>

      <p className="pantalla-llamado-siguientes-etiqueta">Siguientes</p>
      <p className="pantalla-llamado-siguientes-numeros">
        {cola && cola.next.length > 0
          ? cola.next.map((turno) => turno.ticketNumber).join("  ·  ")
          : "—"}
      </p>

      {error ? <p className="pantalla-llamado-error">{error}</p> : null}
    </main>
  );
}
