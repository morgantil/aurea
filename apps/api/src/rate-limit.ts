import type { FastifyInstance } from "fastify";

/**
 * Límite de solicitudes para los endpoints de autenticación sin sesión (HU-154,
 * `docs/seguridad.md` §1 fila 4 — "atacante externo", "límite de intentos").
 *
 * El bloqueo de cuenta de `iam.login` (`MAX_ATTEMPTS_BEFORE_LOCK`, ver
 * `packages/modules/iam/src/application/iam.ts`) frena la fuerza bruta contra *una cuenta que ya
 * existe* después de varios intentos fallidos. No frena nada de esto:
 *  - probar contraseñas contra muchas cuentas distintas (ninguna llega a bloquearse individualmente);
 *  - golpear el endpoint de recuperación de contraseña o de redención de invitación, que ni
 *    siquiera tienen noción de "intentos fallidos" por cuenta;
 *  - agotar recursos del servidor con volumen puro, sin que falle una sola credencial.
 *
 * Por eso esto es un límite de *solicitudes por IP y por ruta*, no por cuenta — complementa al
 * bloqueo de cuenta, no lo reemplaza.
 *
 * No se usa `@fastify/rate-limit` por no estar disponible sin acceso de red en este entorno (ver
 * `HU-152`, mismo motivo para las cabeceras de seguridad) — si se instala más adelante, reemplaza
 * esto sin cambiar el contrato (mismas rutas, mismo código de estado).
 */

/** Ventana de un minuto, 10 solicitudes por IP y por ruta — ver Decisión de diseño de la historia. */
const VENTANA_MS = 60_000;
const LIMITE_POR_VENTANA = 10;

/** Rutas de autenticación sin sesión, alcanzables por cualquiera sin credencial previa. */
const RUTAS_LIMITADAS = new Set([
  "/v1/auth/login",
  "/v1/auth/password-reset/request",
  "/v1/auth/password-reset/redeem",
  "/v1/auth/invite/redeem",
  "/v1/auth/passkey/options",
  "/v1/auth/passkey/verify",
]);

/**
 * `login` y `passkey/verify` son las dos rutas que *verifican* una credencial: un 401 es un
 * intento fallido real (el candidato a fuerza bruta), un 200 es alguien que ya tenía la clave
 * correcta — eso no es lo que este límite tiene que frenar, y contarlo igual rompería cualquier
 * flujo legítimo con más de diez logins seguidos desde la misma IP (una oficina entera detrás de
 * un NAT, o — el caso que lo hizo visible acá mismo — una batería de pruebas de aceptación que
 * inicia sesión una vez por caso). El resto de las rutas limitadas no tiene esa señal de
 * "fallo" tan clara (`password-reset/request` siempre contesta igual, exista o no el correo —
 * `IAM-09`, no-enumeración — así que ahí sí se cuenta todo, sin distinguir resultado.
 */
const RUTAS_CONTAR_SOLO_FALLOS = new Set(["/v1/auth/login", "/v1/auth/passkey/verify"]);

interface Ventana {
  contador: number;
  venceEn: number;
}

/** Exportado para que la prueba pueda limpiar el estado entre casos sin reiniciar el servidor. */
export const estadoLimite = new Map<string, Ventana>();

export function registrarLimiteDeAutenticacion(app: FastifyInstance): void {
  // onRequest: decide si esta solicitud entra o se corta, según lo acumulado por las anteriores.
  app.addHook("onRequest", async (request, reply) => {
    const url = request.url.split("?")[0] ?? request.url;
    if (!RUTAS_LIMITADAS.has(url)) return;

    const clave = `${request.ip}:${url}`;
    const ahora = Date.now();
    const ventana = estadoLimite.get(clave);
    if (!ventana || ventana.venceEn <= ahora) return; // ventana vencida o inexistente: no hay nada acumulado todavía

    if (ventana.contador >= LIMITE_POR_VENTANA) {
      const segundosRestantes = Math.max(1, Math.ceil((ventana.venceEn - ahora) / 1000));
      reply.header("Retry-After", String(segundosRestantes));
      reply.code(429).type("application/problem+json").send({
        title: "Demasiadas solicitudes",
        detail: "se superó el límite de intentos para este endpoint; esperá antes de reintentar",
        status: 429,
      });
    }
  });

  // onResponse: ya se conoce el resultado, ahí se decide si esta solicitud suma al contador.
  app.addHook("onResponse", async (request, reply) => {
    const url = request.url.split("?")[0] ?? request.url;
    if (!RUTAS_LIMITADAS.has(url)) return;
    if (reply.statusCode === 429) return; // ya se contó (o se cortó) en onRequest, no se duplica

    if (RUTAS_CONTAR_SOLO_FALLOS.has(url)) {
      // solo cuenta la credencial equivocada (401) — ni la cuenta ya bloqueada por intentos
      // fallidos (403, eso ya lo frena `iam.login`) ni el segundo factor pendiente (412, no es
      // un intento de adivinar nada, es el segundo paso de un login que ya acertó la contraseña).
      if (reply.statusCode !== 401) return;
    }

    const clave = `${request.ip}:${url}`;
    const ahora = Date.now();
    const ventana = estadoLimite.get(clave);
    if (!ventana || ventana.venceEn <= ahora) {
      estadoLimite.set(clave, { contador: 1, venceEn: ahora + VENTANA_MS });
      return;
    }
    ventana.contador += 1;
  });
}
