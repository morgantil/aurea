import { useEffect, useState } from "react";
import { buscarPacientes, cobro, type Paciente, pesos, textoEstadoPaciente } from "../api.ts";
import {
  agregarLinea,
  convertir,
  nuevoPresupuesto,
  type Presupuesto,
  type Servicio,
  servicios,
  verPresupuesto,
} from "../api-ventas.ts";
import type { Sesion } from "../sesion.ts";

const MEDIOS = [
  { valor: "cash", texto: "Efectivo" },
  { valor: "card", texto: "Tarjeta" },
  { valor: "transfer", texto: "Transferencia" },
];

/**
 * Venta de mostrador.
 *
 * Cuatro pasos visibles en una sola pantalla: paciente, tratamientos, total y cobro. El botón de
 * cobrar no aparece hasta que hay algo que cobrar, y muestra el importe: nunca se cobra a ciegas.
 */
export function Venta({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Paciente[]>([]);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [catalogo, setCatalogo] = useState<Servicio[]>([]);
  const [presupuesto, setPresupuesto] = useState<Presupuesto | null>(null);
  const [medio, setMedio] = useState("cash");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [recibo, setRecibo] = useState<{ number: string; total: string } | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let cancelado = false;
    servicios(sesion, branchId)
      .then((datos) => {
        if (!cancelado) setCatalogo(datos.services);
      })
      .catch(() => {
        if (!cancelado) setCatalogo([]);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId]);

  useEffect(() => {
    if (consulta.trim().length < 2) {
      setResultados([]);
      return;
    }
    let cancelado = false;
    const temporizador = setTimeout(() => {
      buscarPacientes(sesion, consulta)
        .then((datos) => {
          if (!cancelado) setResultados(datos.patients.slice(0, 6));
        })
        .catch(() => {
          if (!cancelado) setResultados([]);
        });
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [sesion, consulta]);

  async function elegirPaciente(elegido: Paciente) {
    setPaciente(elegido);
    setResultados([]);
    setConsulta(elegido.full_name);
    setRecibo(null);
    setAviso(null);
    setError(null);
    setOcupado(true);
    try {
      const creado = await nuevoPresupuesto(sesion, branchId, elegido.id);
      const conLineas = await verPresupuesto(sesion, creado.quoteId);
      setPresupuesto(conLineas);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos abrir la venta.");
    } finally {
      setOcupado(false);
    }
  }

  async function sumar(servicio: Servicio) {
    if (!presupuesto || !servicio.price) return;
    setOcupado(true);
    setError(null);
    try {
      await agregarLinea(sesion, presupuesto.id, {
        description: servicio.name,
        quantity: 1,
        unitPrice: (Number(servicio.price.amountMinor) / 100).toFixed(2),
        serviceId: servicio.id,
      });
      setPresupuesto(await verPresupuesto(sesion, presupuesto.id));
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos agregar el tratamiento.");
    } finally {
      setOcupado(false);
    }
  }

  async function cobrar() {
    if (!presupuesto || !paciente) return;
    setOcupado(true);
    setError(null);
    try {
      const venta = await convertir(sesion, presupuesto.id);
      const pago = await cobro(sesion, {
        patientId: paciente.id,
        branchId,
        method: medio,
        amount: (Number(venta.totalMinor) / 100).toFixed(2),
      });
      const imputado = await import("../api.ts").then((m) =>
        m.pedir<{ receiptNumber: string }>(
          sesion,
          `/v1/collections/payments/${pago.paymentId}/apply`,
          {
            method: "POST",
            body: JSON.stringify({ patientId: paciente.id, branchId }),
          },
        ),
      );
      setRecibo({ number: imputado.receiptNumber, total: venta.totalMinor });
      setPresupuesto(null);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos cobrar la venta.");
    } finally {
      setOcupado(false);
    }
  }

  const total = presupuesto ? Number(presupuesto.totalMinor) : 0;

  return (
    <>
      <h1>Venta</h1>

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
      {recibo ? (
        <p className="exito" role="status">
          Venta cobrada. Recibo {recibo.number} por {pesos(recibo.total)}.
        </p>
      ) : null}

      <section className="tarjeta" aria-labelledby="paso-paciente">
        <h2 id="paso-paciente" className="titulo-seccion">
          1 · Paciente
        </h2>
        <div className="campo">
          <label htmlFor="paciente">Buscar paciente</label>
          <input
            id="paciente"
            name="paciente"
            type="search"
            value={consulta}
            onChange={(evento) => {
              setConsulta(evento.target.value);
              if (paciente) setPaciente(null);
            }}
            placeholder="Nombre, documento o teléfono"
            autoComplete="off"
          />
        </div>

        {resultados.length > 0 ? (
          <ul className="lista-simple" aria-label="Resultados de búsqueda">
            {resultados.map((candidato) => (
              <li key={candidato.id}>
                <button
                  type="button"
                  className="secundario chico"
                  onClick={() => void elegirPaciente(candidato)}
                >
                  {candidato.full_name} · {candidato.document ?? "sin documento"} ·{" "}
                  {textoEstadoPaciente(candidato.status)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {paciente ? (
          <p className="ayuda" role="status">
            Paciente seleccionado: <strong>{paciente.full_name}</strong>
          </p>
        ) : null}
      </section>

      <section className="tarjeta" aria-labelledby="paso-tratamientos">
        <h2 id="paso-tratamientos" className="titulo-seccion">
          2 · Tratamientos
        </h2>

        {!presupuesto ? (
          <p className="ayuda">Elegí un paciente para empezar la venta.</p>
        ) : (
          <>
            <div className="accesos">
              {catalogo.slice(0, 8).map((servicio) => (
                <button
                  key={servicio.id}
                  type="button"
                  className="secundario"
                  disabled={ocupado}
                  onClick={() => void sumar(servicio)}
                >
                  {servicio.name} · {pesos(servicio.price?.amountMinor ?? "0")}
                </button>
              ))}
            </div>

            {presupuesto.lines.length === 0 ? (
              <p className="ayuda" style={{ marginBlockStart: "1rem" }}>
                Todavía no agregaste nada. El total aparece cuando haya al menos un tratamiento.
              </p>
            ) : (
              <ul className="lista-simple" style={{ marginBlockStart: "1rem" }}>
                {presupuesto.lines.map((linea) => (
                  <li key={linea.id}>
                    {linea.description} · {pesos(linea.totalMinor)}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="tarjeta" aria-labelledby="paso-cobro">
        <h2 id="paso-cobro" className="titulo-seccion">
          3 · Cobro
        </h2>

        <dl className="datos">
          <div className="destacado">
            <dt>Total a cobrar</dt>
            <dd>{pesos(presupuesto?.totalMinor ?? "0")}</dd>
          </div>
        </dl>

        <div className="campo">
          <label htmlFor="medio">Medio de pago</label>
          <select
            id="medio"
            name="medio"
            value={medio}
            onChange={(evento) => setMedio(evento.target.value)}
          >
            {MEDIOS.map((opcion) => (
              <option key={opcion.valor} value={opcion.valor}>
                {opcion.texto}
              </option>
            ))}
          </select>
          <span className="ayuda">
            El cobro en efectivo requiere una caja abierta en la sucursal.
          </span>
        </div>

        <button
          type="button"
          onClick={() => void cobrar()}
          disabled={!presupuesto || total <= 0 || ocupado}
        >
          {ocupado ? "Cobrando…" : `Cobrar ${pesos(presupuesto?.totalMinor ?? "0")}`}
        </button>
      </section>
    </>
  );
}
