// Ucoral sin conexión: guarda los archivos de la app y, si no hay internet, los sirve desde el aparato.
// Con internet siempre pide la versión más nueva (y la guarda); sin internet usa la última guardada.
const CACHE = "ucoral-v33";
const ARCHIVOS = [
  "./", "index.html", "css/ucoral.css", "css/diario.css", "css/captura.css", "css/compartir.css", "css/renovacion.css", "css/barra.css", "css/rediseno.css", "css/pulido.css", "css/alma.css", "css/liquido.css", "css/perfecto.css", "css/sistema.css", "css/leyes.css", "css/arreglos.css", "css/limpio.css", "css/movil.css", "css/apple.css", "css/final.css", "css/cierre.css", "css/menu-crear.css", "css/riel.css", "css/afinado.css", "css/editor.css", "css/editor-final.css", "js/app.js", "js/voz.js", "js/barra.js", "js/datos.js", "js/diario.js", "js/captura.js", "js/compartir.js", "js/nativo.js", "js/almacen.js", "js/cuenta.js", "js/nube.js", "js/cifrado.js", "js/fusion.js", "js/recordatorios.js", "js/config.js", "manifest.webmanifest",
  "iconos/ucoral.svg", "iconos/icono-192.png", "iconos/icono-512.png", "iconos/mascara-512.png", "iconos/apple-180.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("ucoral-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const red = await Promise.race([
        fetch(r, { cache: "no-cache" }),
        new Promise((_, no) => setTimeout(() => no(new Error("lento")), 4000))
      ]);
      if (red.ok) cache.put(r.mode === "navigate" ? "./" : r, red.clone());
      return red;
    } catch (err) {
      const guardada = await cache.match(r.mode === "navigate" ? "./" : r, { ignoreSearch: r.mode === "navigate" });
      if (guardada) return guardada;
      throw err;
    }
  })());
});

// Al tocar un recordatorio: abre Ucoral (o la trae al frente) en ese apunte
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const id = (e.notification.data && e.notification.data.id) || "";
  const url = new URL("./?abrir=" + encodeURIComponent(id), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ventanas => {
    for (const v of ventanas) if ("focus" in v) { v.postMessage({ abrir: id }); return v.focus(); }
    return self.clients.openWindow(url);
  }));
});
