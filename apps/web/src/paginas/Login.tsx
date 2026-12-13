import { startAuthentication } from "@simplewebauthn/browser";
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
/**
 * Admite en "Negocio" tanto el identificador del negocio como un alias de host (p. ej.
 * "tienda1"): lo resuelve con el mismo endpoint público que en producción resuelve el dominio
 * real (`/v1/tenant/resolve`, HU-122). Si no hay alias registrado con ese nombre, asume que lo
 * tipeado ya es el identificador — así no se rompe para quien sigue usando el UUID directo.
 */
async function resolverNegocio(entrada: string): Promise<string> {
  try {
    const respuesta = await fetch(`/api/v1/tenant/resolve?host=${encodeURIComponent(entrada)}`);
    if (!respuesta.ok) return entrada;
    const cuerpo = (await respuesta.json()) as { tenantId?: string };
    return cuerpo.tenantId ?? entrada;
  } catch {
    return entrada;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Si no hay alias registrado con ese nombre, `resolverNegocio` devuelve el texto tal cual (para no
 * romper a quien ya usa el identificador real). Pero mandarlo igual como `x-tenant-id` revienta
 * contra Postgres (el RLS castea a UUID) con un 500 genérico — en vez de eso, se corta acá con un
 * mensaje que tiene sentido para quien lo está tipeando.
 */
function esIdentificadorDeNegocio(valor: string): boolean {
  return UUID_RE.test(valor);
}

export function Login({ onIngreso }: { onIngreso: (sesion: Sesion) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mostrarClave, setMostrarClave] = useState(false);
  const [conPasskey, setConPasskey] = useState(false);

  async function alEnviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);

    const datos = new FormData(evento.currentTarget);
    const tenant = await resolverNegocio(String(datos.get("tenant") ?? "").trim());
    const email = String(datos.get("email") ?? "").trim();
    const password = String(datos.get("password") ?? "");

    if (!esIdentificadorDeNegocio(tenant)) {
      setError("No encontramos ese negocio. Revisá el alias o pedí el identificador completo.");
      formRef.current?.querySelector<HTMLInputElement>("#tenant")?.focus();
      return;
    }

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

  /** Login sin contraseña (IAM-04): pide las opciones, abre el selector nativo del navegador. */
  async function alEntrarConPasskey() {
    setError(null);
    const datos = formRef.current ? new FormData(formRef.current) : null;
    const negocioTipeado = String(datos?.get("tenant") ?? "").trim();
    const email = String(datos?.get("email") ?? "").trim();
    if (!negocioTipeado || !email) {
      setError("Completá negocio y correo para entrar con un passkey.");
      return;
    }

    const tenant = await resolverNegocio(negocioTipeado);
    if (!esIdentificadorDeNegocio(tenant)) {
      setError("No encontramos ese negocio. Revisá el alias o pedí el identificador completo.");
      return;
    }

    setConPasskey(true);
    try {
      const opciones = await fetch("/api/v1/auth/passkey/options", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": tenant },
        body: JSON.stringify({ email }),
      });
      if (!opciones.ok) {
        setError("No hay ningún passkey registrado para ese correo en este negocio.");
        return;
      }
      const { challengeId, options } = (await opciones.json()) as {
        challengeId: string;
        options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
      };

      const respuesta = await startAuthentication({ optionsJSON: options });

      const verificacion = await fetch("/api/v1/auth/passkey/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": tenant },
        body: JSON.stringify({ challengeId, response: respuesta }),
      });
      if (!verificacion.ok) {
        const problema = (await verificacion.json().catch(() => null)) as {
          detail?: string;
        } | null;
        setError(problema?.detail ?? "No pudimos verificar el passkey.");
        return;
      }
      const cuerpo = (await verificacion.json()) as { token: string; userId: string };
      onIngreso({ token: cuerpo.token, tenant, userId: cuerpo.userId });
    } catch {
      // el usuario cancela el selector nativo, o el dispositivo no tiene un passkey que sirva
      setError("No se pudo completar el ingreso con passkey.");
    } finally {
      setConPasskey(false);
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
            Identificador o alias del negocio (p. ej. "tienda1"). En producción se resuelve por el
            dominio.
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
        <button
          type="button"
          className="secundario"
          onClick={alEntrarConPasskey}
          disabled={conPasskey}
        >
          {conPasskey ? "Esperando el passkey…" : "Entrar con un passkey"}
        </button>
      </form>
    </main>
  );
}
