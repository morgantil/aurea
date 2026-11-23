/**
 * Definición y registro de módulos.
 *
 * Un módulo declara qué es, de qué depende y qué expone. El registro valida al arrancar:
 * identificadores duplicados, dependencias inexistentes y ciclos. Un ciclo entre módulos
 * es imposible de razonar y hay que impedirlo antes de que exista.
 */
import { DomainError } from "./result.ts";

export interface ModuleManifest {
  /** Identificador único del módulo. */
  id: string;
  /** Módulos de los que depende. */
  dependsOn?: string[];
  /** Clave de funcionalidad para activarlo por negocio. */
  featureKey?: string;
  /** Permisos que declara, con su descripción. */
  permissions?: Record<string, string>;
  /** Claves de configuración que acepta. */
  settings?: string[];
  /** Migraciones que aporta, en orden. */
  migrations?: string[];
  /** Rutas HTTP que expone. */
  routes?: string[];
  /** Manejadores de eventos que consume. */
  handlers?: string[];
  /** Trabajos programados. */
  jobs?: string[];
  /** API pública que expone a otros módulos. */
  publicApi?: string[];
}

const ID_RE = /^[a-z][a-z0-9-]*$/;

export function defineModule(manifest: ModuleManifest): ModuleManifest {
  if (!ID_RE.test(manifest.id)) {
    throw new DomainError("VALIDATION_FAILED", `identificador de módulo inválido: ${manifest.id}`, {
      id: manifest.id,
    });
  }
  const dependsOn = manifest.dependsOn ?? [];
  if (new Set(dependsOn).size !== dependsOn.length) {
    throw new DomainError("VALIDATION_FAILED", `dependencias repetidas en ${manifest.id}`);
  }
  if (dependsOn.includes(manifest.id)) {
    throw new DomainError(
      "MODULE_CIRCULAR_DEPENDENCY",
      `el módulo ${manifest.id} depende de sí mismo`,
    );
  }
  return { ...manifest, dependsOn };
}

export interface Registry {
  get(id: string): ModuleManifest | undefined;
  all(): ModuleManifest[];
  /** Orden de arranque: las dependencias primero. */
  order(): string[];
}

/**
 * Construye el registro validando duplicados, dependencias faltantes y ciclos.
 * Devuelve el orden de arranque ya resuelto.
 */
export function createRegistry(manifests: ModuleManifest[]): Registry {
  const byId = new Map<string, ModuleManifest>();

  for (const manifest of manifests) {
    if (byId.has(manifest.id)) {
      throw new DomainError("MODULE_DUPLICATED", `módulo duplicado: ${manifest.id}`, {
        id: manifest.id,
      });
    }
    byId.set(manifest.id, manifest);
  }

  for (const manifest of manifests) {
    for (const dependency of manifest.dependsOn ?? []) {
      if (!byId.has(dependency)) {
        throw new DomainError(
          "MODULE_MISSING_DEPENDENCY",
          `${manifest.id} depende de ${dependency}, que no está registrado`,
          { module: manifest.id, dependency },
        );
      }
    }
  }

  // orden topológico por búsqueda en profundidad, detectando ciclos en el camino
  const ordered: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(id: string, path: string[]): void {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      const cycle = [...path.slice(path.indexOf(id)), id].join(" -> ");
      throw new DomainError("MODULE_CIRCULAR_DEPENDENCY", `dependencia circular: ${cycle}`, {
        cycle,
      });
    }
    visiting.add(id);
    const manifest = byId.get(id) as ModuleManifest;
    for (const dependency of manifest.dependsOn ?? []) {
      visit(dependency, [...path, id]);
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  }

  for (const manifest of manifests) {
    visit(manifest.id, []);
  }

  return {
    get: (id) => byId.get(id),
    all: () => [...byId.values()],
    order: () => [...ordered],
  };
}
