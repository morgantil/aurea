/**
 * Reloj inyectable.
 *
 * Ninguna parte del sistema llama a `new Date()` directamente: el tiempo entra por acá,
 * lo que permite probar vencimientos, moras y cierres sin esperar.
 */

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

/** Reloj fijo para pruebas: el tiempo solo avanza cuando se le dice. */
export class FixedClock implements Clock {
  private current: number;

  constructor(start: Date | string | number) {
    this.current = start instanceof Date ? start.getTime() : new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.current);
  }

  advance(milliseconds: number): Date {
    if (milliseconds < 0) {
      throw new RangeError("el reloj no retrocede");
    }
    this.current += milliseconds;
    return this.now();
  }

  set(time: Date | string | number): Date {
    this.current = time instanceof Date ? time.getTime() : new Date(time).getTime();
    return this.now();
  }
}

/** Fecha de negocio (AAAA-MM-DD) en la zona de la sucursal, no en UTC. */
export function businessDate(instant: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(instant);
}

/** Diferencia en milisegundos, útil para vencimientos. */
export function millisecondsBetween(from: Date, to: Date): number {
  return to.getTime() - from.getTime();
}

export function addDays(instant: Date, days: number): Date {
  return new Date(instant.getTime() + days * 86_400_000);
}
