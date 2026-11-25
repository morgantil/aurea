/**
 * Service worker mínimo.
 *
 * Guarda el armazón de la aplicación para que abra sin red y responde con la página en caché
 * cuando la navegación falla. No cachea respuestas de la API: los datos de una clínica no pueden
 * quedar servidos desde una copia vieja.
 */
const CACHE = "aurea-v1";
const ARMAZON = ["/", "/index.html", "/manifest.webmanifest", "/icono.svg"];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ARMAZON))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((clave) => clave !== CACHE).map((clave) => caches.delete(clave))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  const peticion = evento.request;

  // la API nunca se sirve desde caché
  const url = new URL(peticion.url);
  if (url.pathname.startsWith("/api/")) return;
  if (peticion.method !== "GET") return;

  evento.respondWith(
    fetch(peticion)
      .then((respuesta) => {
        const copia = respuesta.clone();
        caches.open(CACHE).then((cache) => cache.put(peticion, copia));
        return respuesta;
      })
      .catch(async () => {
        const enCache = await caches.match(peticion);
        if (enCache) return enCache;
        if (peticion.mode === "navigate") {
          const armazon = await caches.match("/index.html");
          if (armazon) return armazon;
        }
        return new Response("Sin conexión", {
          status: 503,
          headers: { "content-type": "text/plain" },
        });
      }),
  );
});
