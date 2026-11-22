#!/usr/bin/env node
/**
 * Genera el esqueleto de un módulo nuevo.
 * Uso: pnpm gen:module <nombre> [--layer core|platform|optional|pack]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , name, ...rest] = process.argv;
if (!name) {
  console.error("uso: pnpm gen:module <nombre> [--layer core|platform|optional|pack]");
  process.exit(1);
}
if (!/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error("el nombre debe ser kebab-case en minúsculas");
  process.exit(1);
}

const dir = join(process.cwd(), "packages", "modules", name);
if (existsSync(dir)) {
  console.error(`ya existe: ${dir}`);
  process.exit(1);
}

const pkg = {
  name: `@aurea/module-${name}`,
  version: "0.0.0",
  private: true,
  type: "module",
  main: "index.ts",
  scripts: { typecheck: "tsc --noEmit", test: "vitest run" },
};
const tsconfig = {
  extends: "../../../tsconfig.base.json",
  compilerOptions: { outDir: "dist", rootDir: "." },
  include: ["**/*.ts"],
};
const index = `/**
 * Módulo ${name}.
 * Única superficie pública del módulo.
 */
export const MODULE_NAME = "${name}" as const;
`;

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "package.json"), JSON.stringify(pkg, null, 2));
writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(tsconfig, null, 2));
writeFileSync(join(dir, "index.ts"), index);
for (const layer of ["domain", "application", "infrastructure", "interface"]) {
  mkdirSync(join(dir, layer), { recursive: true });
  writeFileSync(join(dir, layer, ".gitkeep"), "");
}
writeFileSync(
  join(dir, "smoke.test.ts"),
  `import { describe, expect, it } from "vitest";
import { MODULE_NAME } from "./index";

describe("${name}", () => {
  it("expone su nombre", () => {
    expect(MODULE_NAME).toBe("${name}");
  });
});
`,
);

console.log("creado:", dir);
