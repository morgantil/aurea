/**
 * Configuración tipada.
 *
 * Se valida **al arrancar**: si falta una variable, el proceso no levanta. Es preferible
 * fallar en el arranque que descubrir en producción que un parámetro estaba vacío.
 */
import { z } from "zod";
import { DomainError } from "./result.ts";

/** Número entero que llega como texto desde el entorno. */
function intFromEnv(fallback: number, max: number) {
  return z
    .string()
    .optional()
    .transform((value) => (value === undefined || value.trim() === "" ? fallback : Number(value)))
    .refine((value) => Number.isInteger(value) && value > 0 && value <= max, {
      message: `debe ser un entero entre 1 y ${max}`,
    });
}

const booleanFromEnv = z
  .string()
  .optional()
  .transform((value) => value === "true" || value === "1");

export const ConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional().default("development"),
  API_PORT: intFromEnv(4000, 65535),
  WEB_PORT: intFromEnv(3000, 65535),
  DATABASE_URL: z.string().min(1, "DATABASE_URL es obligatoria"),
  LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error", "fatal"])
    .optional()
    .default("info"),
  LOG_PRETTY: booleanFromEnv,
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET necesita al menos 16 caracteres"),
  S3_ENDPOINT: z.string().url().optional(),
  S3_BUCKET: z.string().min(1).optional(),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.string().optional(),
});

export type Config = z.infer<typeof ConfigSchema>;

/**
 * Lee y valida la configuración.
 * Lanza `DomainError` con el detalle de cada variable inválida.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      variable: issue.path.join("."),
      message: issue.message,
    }));
    throw new DomainError("CONFIG_INVALID", "configuración inválida", { issues });
  }
  return parsed.data;
}
