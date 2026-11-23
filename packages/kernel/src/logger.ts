/**
 * Registro estructurado con redacción de datos sensibles.
 *
 * Cada línea lleva el contexto de la solicitud. Los campos sensibles se redactan siempre:
 * un nombre de paciente o un documento nunca deben terminar en un archivo de log.
 */
import pino from "pino";
import { contextForLog } from "./context.ts";

/** Rutas que se redactan por defecto: datos personales y credenciales. */
export const DEFAULT_REDACT_PATHS = [
  "password",
  "token",
  "secret",
  "authorization",
  "*.password",
  "*.token",
  "*.secret",
  "*.authorization",
  "patient.fullName",
  "patient.document",
  "patient.email",
  "patient.phone",
  "*.fullName",
  "*.document",
  "*.email",
  "*.phone",
  "req.headers.authorization",
  "req.headers.cookie",
];

export interface LoggerOptions {
  level?: string;
  pretty?: boolean;
  redactPaths?: string[];
}

export interface Logger {
  trace: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  child: (bindings: Record<string, unknown>) => Logger;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const { level = "info", redactPaths = [] } = options;
  const logger = pino({
    level,
    redact: {
      paths: [...DEFAULT_REDACT_PATHS, ...redactPaths],
      censor: "[redactado]",
    },
    mixin: () => contextForLog() as Record<string, string>,
    base: null,
  });
  return logger as unknown as Logger;
}

/** Registro silencioso: útil en pruebas, no escribe nada. */
export function silentLogger(): Logger {
  const noop = () => {};
  const logger: Logger = {
    trace: noop,
    debug: noop,
    info: noop,
    warn: noop,
    error: noop,
    child: () => logger,
  };
  return logger;
}
