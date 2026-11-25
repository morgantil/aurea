import { useRef, useState } from "react";
import type { Sesion } from "../sesion.ts";

/**
 * Ingreso con correo y contraseña.
 *
 * Aplicado de la guía: `<form>` real con `method="post"`, etiquetas asociadas por `for`/`id`,
 * `type="email"` con `autocomplete="username"`, `autocomplete="current-password"`, `required`,
 * `spellcheck` y `autocorrect` apagados en identificadores, botón que solo se deshabilita
 * mientras envía, error anunciado y foco en el primer campo inválido.
 */
export function Login({ onIngreso }: { onIngreso: (sesion: Sesion) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mostrarClave, setMostrarClave] = useState(false);

  async function alEnviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);

    const datos = new FormData(evento.currentTarget);
    const tenant = String(datos.get("tenant") ?? "").trim();
    const email = String(datos.get("email") ?? "").trim();
    const password = String(datos.get("password") ?? "");

    setEnviando(true);
    try {
      const respuesta = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": tenant },
        body: JSON.stringify({ email, password }),
      });

      if (!respuesta.ok) {
        const problema = (await respuesta.json().catch(() => null)) as { detail?: string } | null;
        setError(problema?.detail ?? "No pudimos ingresar. Revisá los datos.");
        formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
        return;
      }

      const cuerpo = (await respuesta.json()) as { token?: string; userId?: string };
      if (!cuerpo.token) {
        setError("La respuesta del servidor no trajo la sesión.");
        return;
      }
      if (!cuerpo.userId) {
        setError("La respuesta del servidor no trajo el usuario.");
        return;
      }
      onIngreso({ token: cuerpo.token, tenant, userId: cuerpo.userId });
    } catch {
      setError("No hay conexión con el servidor.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main>
      <h1>Ingresar</h1>

      <form ref={formRef} onSubmit={alEnviar} method="post">
        <div className="campo">
          <label htmlFor="tenant">Negocio</label>
          <input
            id="tenant"
            name="tenant"
            type="text"
            autoComplete="organization"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            required
            aria-describedby="tenant-ayuda"
            defaultValue={import.meta.env.VITE_TENANT_ID ?? ""}
          />
          <span id="tenant-ayuda" className="ayuda">
            Identificador del negocio. En producción se resuelve por el dominio.
          </span>
        </div>

        <div className="campo">
          <label htmlFor="email">Correo</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            required
          />
        </div>

        <div className="campo">
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            name="password"
            type={mostrarClave ? "text" : "password"}
            autoComplete="current-password"
            enterKeyHint="done"
            required
          />
          <div className="fila">
            <button
              type="button"
              className="secundario"
              onClick={() => setMostrarClave((valor) => !valor)}
              aria-pressed={mostrarClave}
            >
              {mostrarClave ? "Ocultar contraseña" : "Mostrar contraseña"}
            </button>
          </div>
        </div>

        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={enviando}>
          {enviando ? "Ingresando…" : "Ingresar"}
        </button>
      </form>
    </main>
  );
}
