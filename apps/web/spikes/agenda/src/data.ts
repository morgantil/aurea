/** Datos sintéticos: 30 recursos y 300 turnos por día. */

export interface Appointment {
  id: string;
  resourceId: string;
  slot: number; // índice de franja de 15 minutos desde las 08:00
  durationSlots: number;
  patient: string;
  service: string;
  color: string;
}

export const RESOURCES = Array.from({ length: 30 }, (_, i) => ({
  id: `r${i + 1}`,
  name: `Consultorio ${i + 1}`,
}));

export const START_HOUR = 8;
export const END_HOUR = 20;
export const SLOT_MINUTES = 15;
export const SLOTS = ((END_HOUR - START_HOUR) * 60) / SLOT_MINUTES; // 48 franjas

const NOMBRES = [
  "Ana Gómez",
  "Bruno Pérez",
  "Carla Ruiz",
  "Diego Sosa",
  "Elena Paz",
  "Fabio López",
  "Gloria Fernández",
  "Hugo Díaz",
  "Irene Castro",
  "Juan Molina",
];
const SERVICIOS = ["Limpieza facial", "Depilación", "Masaje", "Radiofrecuencia", "Peeling"];
const COLORES = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#0d9488"];

/** Genera 300 turnos repartidos en los 30 recursos (10 por recurso). */
export function generateAppointments(seed = 1): Appointment[] {
  let state = seed;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };

  const result: Appointment[] = [];
  for (const resource of RESOURCES) {
    for (let n = 0; n < 10; n++) {
      const durationSlots = random() > 0.5 ? 4 : 2;
      const slot = Math.floor(random() * (SLOTS - durationSlots));
      result.push({
        id: `${resource.id}-${n}`,
        resourceId: resource.id,
        slot,
        durationSlots,
        patient: NOMBRES[Math.floor(random() * NOMBRES.length)] as string,
        service: SERVICIOS[Math.floor(random() * SERVICIOS.length)] as string,
        color: COLORES[Math.floor(random() * COLORES.length)] as string,
      });
    }
  }
  return result;
}

export function slotLabel(slot: number): string {
  const minutes = START_HOUR * 60 + slot * SLOT_MINUTES;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
