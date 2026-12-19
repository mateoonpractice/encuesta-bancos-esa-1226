// Service worker: la app funciona sin conexión. Cambiar VERSION en cada publicación.
const VERSION = "cx26-2026-12-19.5";
const ARCHIVOS = ["./", "index.html", "estilos.css", "config.js", "motor.js", "app.js", "cuestionario.json", "manifest.webmanifest", "icono.svg", "logo-marketing-plus.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;   // Supabase y POST: directo a la red
  if (url.pathname.endsWith("descargar.html") || url.pathname.includes("/vendor/") || url.pathname.endsWith("descargar.js")) return;
  // Red primero (para recibir actualizaciones); si no hay red, caché.
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
