import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTwilioSignature } from "./twilio-signature.ts";

/** Firma "de verdad", calculada igual que Twilio, para no probar la función contra sí misma. */
function firmar(authToken: string, url: string, params: Record<string, string>): string {
  const base = Object.keys(params)
    .sort()
    .reduce((acumulado, clave) => `${acumulado}${clave}${params[clave]}`, url);
  return createHmac("sha1", authToken).update(base, "utf8").digest("base64");
}

describe("firma de los webhooks de Twilio", () => {
  const authToken = "token-de-prueba";
  const url = "https://api.aurea.test/v1/comms/webhooks/twilio/status";
  const params = { MessageSid: "SM123", MessageStatus: "delivered" };

  it("una firma calculada igual que Twilio valida correctamente", () => {
    const firma = firmar(authToken, url, params);
    expect(verifyTwilioSignature(authToken, url, params, firma)).toBe(true);
  });

  it("una firma alterada no valida", () => {
    const firma = firmar(authToken, url, params);
    expect(verifyTwilioSignature(authToken, url, params, `${firma}x`)).toBe(false);
  });

  it("el mismo cuerpo con otro token no valida", () => {
    const firma = firmar(authToken, url, params);
    expect(verifyTwilioSignature("otro-token", url, params, firma)).toBe(false);
  });

  it("cambiar un parámetro invalida la firma", () => {
    const firma = firmar(authToken, url, params);
    expect(
      verifyTwilioSignature(authToken, url, { ...params, MessageStatus: "failed" }, firma),
    ).toBe(false);
  });

  it("el orden de los parámetros no importa: se ordenan antes de firmar", () => {
    const firma = firmar(authToken, url, params);
    const invertido = { MessageStatus: params.MessageStatus, MessageSid: params.MessageSid };
    expect(verifyTwilioSignature(authToken, url, invertido, firma)).toBe(true);
  });
});
