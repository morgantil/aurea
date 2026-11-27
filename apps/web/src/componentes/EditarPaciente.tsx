import { useState } from "react";
import { type Paciente, pedir } from "../api.ts";
import type { Sesion } from "../sesion.ts";

/**
 * Edición de los datos de contacto del paciente.
 *
 * Solo se envían los campos que se completaron: si alguien corrige el teléfono, el nombre no
 * viaja y no se puede pisar con un valor viejo.
 */
export function EditarPaciente({
  sesion,
  paciente,
  onGuardado,
}: {
  sesion: Sesion;
  paciente: Paciente;
  onGuardado: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState(paciente.full_name);
  const [email, setEmail] = useState(paciente.email ?? "");
  const [telefono, setTelefono] = useState(paciente.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function guardar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      await pedir<{ id: string }>(sesion, `/v1/crm/patients/${paciente.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          fullName: nombre.trim(),
          email: email.trim(),
          phone: telefono.trim(),
        }),
      });
      setAviso("Datos actualizados.");
      setAbierto(false);
      onGuardado();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No pudimos guardar los cambios.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tarjeta" aria-labelledby="editar-paciente">
      <h2 id="editar-paciente" className="titulo-seccion">
        Datos de contacto
      </h2>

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

      {!abierto ? (
        <>
          <dl className="datos">
            <div>
              <dt>Correo</dt>
              <dd>{paciente.email ?? "sin cargar"}</dd>
            </div>
            <div>
              <dt>Teléfono</dt>
              <dd>{paciente.phone ?? "sin cargar"}</dd>
            </div>
          </dl>
          <button type="button" className="secundario" onClick={() => setAbierto(true)}>
            Editar datos
          </button>
        </>
      ) : (
        <form onSubmit={guardar}>
          <div className="campo">
            <label htmlFor="edit-nombre">Nombre y apellido</label>
            <input
              id="edit-nombre"
              value={nombre}
              onChange={(evento) => setNombre(evento.target.value)}
              required
            />
          </div>
          <div className="campo">
            <label htmlFor="edit-email">Correo</label>
            <input
              id="edit-email"
              type="email"
              value={email}
              onChange={(evento) => setEmail(evento.target.value)}
              data-error="edit-email-error"
            />
            <p id="edit-email-error" className="error-msg">
              Ingresá un correo con la forma nombre@dominio.com.
            </p>
          </div>
          <div className="campo">
            <label htmlFor="edit-telefono">Teléfono</label>
            <input
              id="edit-telefono"
              type="tel"
              value={telefono}
              onChange={(evento) => setTelefono(evento.target.value)}
              placeholder="11 4555 6666"
            />
            <p className="ayuda">Se usa para recordatorios por WhatsApp.</p>
          </div>
          <div className="accesos">
            <button type="submit" disabled={ocupado}>
              Guardar
            </button>
            <button
              type="button"
              className="secundario"
              onClick={() => {
                setAbierto(false);
                setNombre(paciente.full_name);
                setEmail(paciente.email ?? "");
                setTelefono(paciente.phone ?? "");
                setError(null);
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
