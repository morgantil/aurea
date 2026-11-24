import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * La interfaz habla con la API por `/api/*`; en desarrollo Vite reenvía a Fastify.
 * Así el navegador ve un solo origen y no hay CORS ni cookies cruzadas.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: process.env.API_URL ?? "http://127.0.0.1:4000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  build: { outDir: "dist", sourcemap: false },
});
