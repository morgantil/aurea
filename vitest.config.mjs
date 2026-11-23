import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/**/*.test.ts", "tools/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "tools/fixtures/**"],
    environment: "node",
    reporters: ["default"],
    // las pruebas de fronteras analizan el árbol completo y tardan varios segundos
    testTimeout: 30000,
  },
});
