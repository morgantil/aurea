/**
 * Puerto de envío.
 *
 * El dominio no sabe si detrás hay SMTP, Twilio o WhatsApp. En desarrollo se usa `MemoryAdapter`,
 * que registra los envíos; en producción, si están las credenciales de Twilio, el adaptador real
 * (`TwilioAdapter`, WhatsApp y SMS — el correo real sigue sin adaptador propio, ver `HU-054`).
 */
import { TwilioAdapter } from "./twilio-adapter.ts";

export interface MessagePort {
  send(message: {
    channel: "email" | "sms" | "whatsapp" | "internal";
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }>;
}

/** Adaptador de memoria: no envía nada, guarda lo que se habría enviado. */
export class MemoryAdapter implements MessagePort {
  public readonly sent: { channel: string; to: string; subject?: string; body: string }[] = [];

  async send(message: {
    channel: "email" | "sms" | "whatsapp" | "internal";
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }> {
    this.sent.push(message);
    // único de verdad (no solo por instancia): dos pruebas que corren en paralelo contra la misma
    // base no pueden terminar compartiendo un provider_id, que el webhook de Twilio (HU-056)
    // asume único como lo es un MessageSid real.
    return { providerId: `mem-${crypto.randomUUID()}` };
  }
}

let instancia: MessagePort | undefined;

export function getMessagePort(): MessagePort {
  if (!instancia) {
    const { TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET } = process.env;
    instancia =
      TWILIO_ACCOUNT_SID && TWILIO_API_KEY_SID && TWILIO_API_KEY_SECRET
        ? new TwilioAdapter(TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET)
        : new MemoryAdapter();
  }
  return instancia;
}

export function setMessagePort(port: MessagePort): void {
  instancia = port;
}
