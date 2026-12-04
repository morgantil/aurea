/**
 * Adaptador real: Twilio, API de Messages (WhatsApp y SMS comparten la misma).
 *
 * El correo no pasa por acá: Twilio no es su proveedor. Ver supuestos de `HU-054`.
 */
import type { MessagePort } from "./port.ts";

const BASE_URL = "https://api.twilio.com/2010-04-01";

/** Número de sandbox compartido por Twilio para toda cuenta de prueba — no es un secreto. */
const SANDBOX_WHATSAPP_FROM = "whatsapp:+14155238886";

export class TwilioAdapter implements MessagePort {
  constructor(
    private readonly accountSid: string,
    private readonly apiKeySid: string,
    private readonly apiKeySecret: string,
  ) {}

  async send(message: {
    channel: "email" | "sms" | "whatsapp" | "internal";
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }> {
    if (message.channel === "whatsapp") {
      const from = process.env.TWILIO_WHATSAPP_FROM ?? SANDBOX_WHATSAPP_FROM;
      return this.sendMessage({ from, to: `whatsapp:${message.to}`, body: message.body });
    }
    if (message.channel === "sms") {
      const from = process.env.TWILIO_SMS_FROM;
      if (!from) {
        throw new Error("no existe TWILIO_SMS_FROM: falta un número propio para mandar SMS");
      }
      return this.sendMessage({ from, to: message.to, body: message.body });
    }
    // email/internal: Twilio no es su proveedor, no se intenta — ver supuestos de HU-054
    throw new Error(`no existe un adaptador de Twilio para el canal "${message.channel}"`);
  }

  private async sendMessage(input: {
    from: string;
    to: string;
    body: string;
  }): Promise<{ providerId: string }> {
    const credenciales = Buffer.from(`${this.apiKeySid}:${this.apiKeySecret}`).toString("base64");

    const parametros: Record<string, string> = { From: input.from, To: input.to, Body: input.body };
    // Sin URL pública (desarrollo local) Twilio no tiene a quién avisarle: se manda sin
    // StatusCallback, y el mensaje se queda en "sent" para siempre — HU-056.
    if (process.env.API_PUBLIC_URL) {
      parametros.StatusCallback = `${process.env.API_PUBLIC_URL}/v1/comms/webhooks/twilio/status`;
    }

    const respuesta = await fetch(`${BASE_URL}/Accounts/${this.accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credenciales}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(parametros),
    });

    const cuerpo = (await respuesta.json()) as { sid?: string; message?: string };

    if (!respuesta.ok) {
      throw new Error(`twilio rechazó el envío: ${cuerpo.message ?? respuesta.status}`);
    }

    return { providerId: cuerpo.sid ?? "" };
  }
}
