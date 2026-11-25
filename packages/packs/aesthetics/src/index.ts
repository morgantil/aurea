/**
 * Pack de estética.
 *
 * Un pack no agrega lógica al núcleo: ajusta vocabulario, catálogo y valores por defecto para un
 * rubro. Todo lo que hace acá se puede deshacer sin tocar el núcleo, y eso es lo que permite
 * vender el mismo motor a otro rubro.
 */

/** Diccionario del rubro: donde el núcleo dice "Cliente", la estética dice "Paciente". */
export const TERMINOLOGIA = {
  "party.singular": "Paciente",
  "party.plural": "Pacientes",
  "appointment.singular": "Turno",
  "appointment.plural": "Turnos",
  "professional.singular": "Profesional",
  "professional.plural": "Profesionales",
  "resource.singular": "Gabinete",
  "resource.plural": "Gabinetes",
  "service.singular": "Tratamiento",
  "service.plural": "Tratamientos",
} as const;

/** Configuración inicial del pack, en el formato de la cascada de configuración. */
export const CONFIGURACION = {
  "agenda.slot_minutes": 15,
  "agenda.default_duration_minutes": 60,
  "agenda.allow_overbooking": false,
  "agenda.cancellation_hours": 24,
  "finance.require_cash_close": true,
  "finance.discount_max_percent": 10,
  "records.require_consent": true,
} as const;

export interface ServicioDemo {
  code: string;
  name: string;
  durationMinutes: number;
  priceMinor: number;
  category: string;
}

/**
 * Catálogo de ejemplo. Los precios son en centavos y sirven para que el negocio de demostración
 * tenga algo real sobre lo que operar.
 */
export const SERVICIOS_DEMO: ServicioDemo[] = [
  {
    code: "limpieza-facial",
    name: "Limpieza facial profunda",
    durationMinutes: 60,
    priceMinor: 45_000,
    category: "Facial",
  },
  {
    code: "peeling",
    name: "Peeling químico",
    durationMinutes: 45,
    priceMinor: 38_000,
    category: "Facial",
  },
  {
    code: "radiofrecuencia",
    name: "Radiofrecuencia facial",
    durationMinutes: 50,
    priceMinor: 52_000,
    category: "Aparatología",
  },
  {
    code: "depilacion-laser",
    name: "Depilación láser (zona chica)",
    durationMinutes: 30,
    priceMinor: 28_000,
    category: "Depilación",
  },
  {
    code: "masaje-relajante",
    name: "Masaje relajante",
    durationMinutes: 60,
    priceMinor: 40_000,
    category: "Corporal",
  },
  {
    code: "drenaje",
    name: "Drenaje linfático",
    durationMinutes: 50,
    priceMinor: 42_000,
    category: "Corporal",
  },
];

/** Paquete cerrado: se vende completo y no se edita ítem por ítem. */
export const PAQUETES_DEMO = [
  {
    code: "pack-facial-3",
    name: "Pack facial x3",
    items: ["limpieza-facial", "peeling", "radiofrecuencia"],
    priceMinor: 120_000,
  },
  {
    code: "pack-corporal-4",
    name: "Pack corporal x4",
    items: ["masaje-relajante", "drenaje", "masaje-relajante", "drenaje"],
    priceMinor: 150_000,
  },
];

export interface PacienteDemo {
  fullName: string;
  document: string;
  phone: string;
  email: string;
}

/** Pacientes de demostración. Nombres inventados: nunca datos reales, ni siquiera ofuscados. */
export const PACIENTES_DEMO: PacienteDemo[] = [
  {
    fullName: "Ana Gómez",
    document: "30111222",
    phone: "1140001001",
    email: "ana.gomez@ejemplo.test",
  },
  {
    fullName: "Bruno Pérez",
    document: "30111223",
    phone: "1140001002",
    email: "bruno.perez@ejemplo.test",
  },
  {
    fullName: "Carla Ruiz",
    document: "30111224",
    phone: "1140001003",
    email: "carla.ruiz@ejemplo.test",
  },
  {
    fullName: "Diego Sosa",
    document: "30111225",
    phone: "1140001004",
    email: "diego.sosa@ejemplo.test",
  },
  {
    fullName: "Elena Paz",
    document: "30111226",
    phone: "1140001005",
    email: "elena.paz@ejemplo.test",
  },
  {
    fullName: "Fabio López",
    document: "30111227",
    phone: "1140001006",
    email: "fabio.lopez@ejemplo.test",
  },
  {
    fullName: "Gloria Fernández",
    document: "30111228",
    phone: "1140001007",
    email: "gloria.fernandez@ejemplo.test",
  },
  {
    fullName: "Hugo Díaz",
    document: "30111229",
    phone: "1140001008",
    email: "hugo.diaz@ejemplo.test",
  },
];

/** Verifica que el pack sea coherente consigo mismo antes de aplicarlo. */
export function validarPack(): string[] {
  const problemas: string[] = [];
  const codigos = new Set(SERVICIOS_DEMO.map((servicio) => servicio.code));

  if (codigos.size !== SERVICIOS_DEMO.length) {
    problemas.push("hay códigos de servicio repetidos");
  }
  for (const paquete of PAQUETES_DEMO) {
    for (const item of paquete.items) {
      if (!codigos.has(item)) {
        problemas.push(`el paquete ${paquete.code} referencia ${item}, que no existe`);
      }
    }
    if (paquete.priceMinor <= 0) problemas.push(`el paquete ${paquete.code} no tiene precio`);
  }
  for (const servicio of SERVICIOS_DEMO) {
    if (servicio.durationMinutes <= 0) problemas.push(`${servicio.code} no tiene duración`);
    if (servicio.priceMinor <= 0) problemas.push(`${servicio.code} no tiene precio`);
  }
  return problemas;
}
