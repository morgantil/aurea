/**
 * Validación de la firma `X-Twilio-Signature` (HU-056).
 *
 * Twilio recomienda usar su SDK en vez de reimplementar esto, porque el conjunto de parámetros
 * que manda puede cambiar con el tiempo. Se optó por no sumar el paquete `twilio` completo (trae
 * axios, jsonwebtoken y varias dependencias más solo para esta función) y, en cambio, pasar
 * siempre **todos** los parámetros recibidos —nunca un subconjunto elegido a mano—, que es
 * justamente el error que Twilio señala como más común. El algoritmo está documentado y es
 * estable desde hace más de una década: https://www.twilio.com/docs/usage/security.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string,
): boolean {
  const base = Object.keys(params)
    .sort()
    .reduce((acumulado, clave) => `${acumulado}${clave}${params[clave]}`, url);

  const esperada = createHmac("sha1", authToken).update(base, "utf8").digest("base64");

  const recibida = Buffer.from(signature, "utf8");
  const calculada = Buffer.from(esperada, "utf8");
  return recibida.length === calculada.length && timingSafeEqual(recibida, calculada);
}
