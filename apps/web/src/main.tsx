import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Raiz } from "./App.tsx";
import "./estilos.css";
import "./estilos-pantallas.css";

const raiz = document.getElementById("raiz");
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <Raiz />
    </StrictMode>,
  );
}

/*
 * Service worker: hace la aplicación instalable y permite abrirla sin red.
 * Solo en producción y con soporte: en desarrollo estorba al recargar.
 */
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // si falla, la aplicación funciona igual: el service worker es una mejora
    });
  });
}
