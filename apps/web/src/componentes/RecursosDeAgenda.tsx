import { useEffect, useState } from "react";
import { crearRecurso, type Recurso, recursos } from "../api-agenda.ts";
import type { Sesion } from "../sesion.ts";

const TIPOS: { valor: Recurso["kind"]; texto: string }[] = [
  { valor: "room", texto: "Sala" },
  { valor: "equipment", texto: "Equipo" },
  { valor: "chair", texto: "Camilla/sillón" },
];

/**
 * Alta y listado de recursos de agenda (AGE-04): salas, camillas, equipos que se pueden reservar
 * junto con el profesional al agendar un turno (ver el selector en "Nuevo turno").
 */
export function RecursosDeAgenda({ sesion, branchId }: { sesion: Sesion; branchId: string }) {
  const [lista, setLista] = useState<Recurso[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<Recurso["kind"]>("room");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [refresco, setRefresco] = useState(0);

  useEffect(() => {
    if (!branchId) return;
    let cancelado = false;
    void refresco;
    recursos(sesion, branchId)
      .then((datos) => {
        if (!cancelado) setLista(datos.resources);
      })
      .catch(() => {
        if (!cancelado) setLista([]);
      });
    return () => {
      cancelado = true;
    };
  }, [sesion, branchId, refresco]);

  async function crear() {
    if (!nombre.trim()) return;
    setOcupado(true);
    setError(null);
    try {
      await crearRecurso(sesion, { branchId, name: nombre.trim(), kind: tipo });
      setNombre("");
      setAbierto(false);
      setRefresco((valor) => valor + 1);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos crear el recurso.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="recursos-titulo">
      <h2 id="recursos-titulo" className="titulo-seccion">
        Recursos (salas, camillas, equipos)
      </h2>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      {lista.length > 0 ? (
        <ul className="lista-simple">
          {lista.map((recurso) => (
            <li key={recurso.id}>
              {recurso.name} — {TIPOS.find((t) => t.valor === recurso.kind)?.texto ?? recurso.kind}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ayuda">Sin recursos cargados: el alta de turno no ofrecerá ninguno.</p>
      )}

      {!abierto ? (
        <button
          type="button"
          className="secundario"
          onClick={() => setAbierto(true)}
          disabled={!branchId}
        >
          Agregar un recurso
        </button>
      ) : (
        <>
          <div className="campo campo-inline">
            <label htmlFor="recurso-nombre">Nombre</label>
            <input
              id="recurso-nombre"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
              placeholder="Camilla 1"
            />
          </div>
          <div className="campo campo-inline">
            <label htmlFor="recurso-tipo">Tipo</label>
            <select
              id="recurso-tipo"
              value={tipo}
              onChange={(evento) => setTipo(evento.target.value as Recurso["kind"])}
            >
              {TIPOS.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.texto}
                </option>
              ))}
            </select>
          </div>
          <div className="accesos">
            <button type="button" onClick={() => void crear()} disabled={ocupado || !nombre.trim()}>
              Crear
            </button>
            <button type="button" className="secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
        </>
      )}
    </section>
  );
}
