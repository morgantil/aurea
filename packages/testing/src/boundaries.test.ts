import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const BIN = resolve("node_modules/dependency-cruiser/bin/dependency-cruiser.mjs");
const CONFIG = ".dependency-cruiser.cjs";

function runDepcruise(target: string): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, [BIN, "--config", CONFIG, target], {
      encoding: "utf8",
      stdio: "pipe",
    });
    return { code: 0, out };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return { code: failure.status ?? 1, out: (failure.stdout ?? "") + (failure.stderr ?? "") };
  }
}

/**
 * Las fronteras se verifican, no se esperan.
 * Si esta prueba se debilita para pasar, el aislamiento entre módulos deja de estar garantizado.
 */
describe("fronteras entre módulos", () => {
  const fixtureA = resolve("packages/modules/zz-fixture-a");
  const fixtureB = resolve("packages/modules/zz-fixture-b");

  afterAll(() => {
    rmSync(fixtureA, { recursive: true, force: true });
    rmSync(fixtureB, { recursive: true, force: true });
  });

  it("el binario de dependency-cruiser existe", () => {
    expect(existsSync(BIN)).toBe(true);
  });

  it("el árbol real no tiene violaciones", () => {
    const { code } = runDepcruise("packages");
    expect(code).toBe(0);
  });

  it("detecta una importación que no pasa por index.ts", () => {
    mkdirSync(fixtureA, { recursive: true });
    mkdirSync(fixtureB, { recursive: true });
    writeFileSync(resolve(fixtureA, "index.ts"), "export const A = 1;\n");
    writeFileSync(
      resolve(fixtureA, "internal.ts"),
      'export const SECRET = "no se importa desde afuera";\n',
    );
    writeFileSync(
      resolve(fixtureB, "index.ts"),
      'import { SECRET } from "../zz-fixture-a/internal";\nexport const B = SECRET;\n',
    );

    const { code, out } = runDepcruise("packages/modules/zz-fixture-b");
    expect(code).not.toBe(0);
    expect(out).toContain("module-public-surface");
  });

  it("permite que un módulo importe su propio interior", () => {
    mkdirSync(fixtureA, { recursive: true });
    writeFileSync(
      resolve(fixtureA, "index.ts"),
      'import { SECRET } from "./internal";\nexport const A = SECRET;\n',
    );
    writeFileSync(resolve(fixtureA, "internal.ts"), 'export const SECRET = "propio";\n');

    const { code } = runDepcruise("packages/modules/zz-fixture-a");
    expect(code).toBe(0);
  });
});
