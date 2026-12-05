/**
 * Puerto de envío.
 *
 * El dominio no sabe qué hay detrás de cada canal. Cada canal elige su propio adaptador real de
 * forma independiente — `whatsapp`/`sms` con Twilio (`HU-054`), `email` con SendGrid (`HU-064`) —
 * y cae a `MemoryAdapter` si no tiene credenciales. Antes de `HU-064` había un solo adaptador
 * para todos los canales: con Twilio configurado, un envío por `email` fallaba siempre (Twilio no
 * es su proveedor). `CompositeAdapter` enruta por canal para que nunca vuelva a pasar.
 */
import { SendGridAdapter } from "./sendgrid-adapter.ts";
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

type Channel = "email" | "sms" | "whatsapp" | "internal";

/** Enruta cada canal a su propio adaptador — ver el porqué en el comentario de arriba. */
export class CompositeAdapter implements MessagePort {
  constructor(
    private readonly porCanal: Partial<Record<Channel, MessagePort>>,
    private readonly porDefecto: MessagePort,
  ) {}

  async send(message: {
    channel: Channel;
    to: string;
    subject?: string;
    body: string;
  }): Promise<{ providerId: string }> {
    const puerto = this.porCanal[message.channel] ?? this.porDefecto;
    return puerto.send(message);
  }
}

let instancia: MessagePort | undefined;

export function getMessagePort(): MessagePort {
  if (!instancia) {
    const { TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET } = process.env;
    const telefonia =
      TWILIO_ACCOUNT_SID && TWILIO_API_KEY_SID && TWILIO_API_KEY_SECRET
        ? new TwilioAdapter(TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET)
        : new MemoryAdapter();

    const { SENDGRID_API_KEY, SENDGRID_FROM_EMAIL } = process.env;
    const correo =
      SENDGRID_API_KEY && SENDGRID_FROM_EMAIL
        ? new SendGridAdapter(SENDGRID_API_KEY, SENDGRID_FROM_EMAIL)
        : new MemoryAdapter();

    instancia = new CompositeAdapter(
      { whatsapp: telefonia, sms: telefonia, email: correo },
      new MemoryAdapter(),
    );
  }
  return instancia;
}

export function setMessagePort(port: MessagePort): void {
  instancia = port;
}
