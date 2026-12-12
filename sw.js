// Ucoral sin conexión: guarda los archivos de la app y, si no hay internet, los sirve desde el aparato.
// Con internet siempre pide la versión más nueva (y la guarda); sin internet, o si la red tarda, usa la última guardada.
// Al publicar cambios en los archivos de la app, sube el número de CACHE para que los teléfonos borren la copia vieja.
const CACHE = "ucoral-v34";
const ARCHIVOS = [
  "./", "index.html", "ver.html", "manifest.webmanifest",
  // Estilos, en el mismo orden que en index.html
  "css/fuentes.css", "css/ucoral.css", "css/diario.css", "css/renovacion.css", "css/captura.css", "css/compartir.css", "css/barra.css",
  "css/rediseno.css", "css/pulido.css", "css/alma.css", "css/liquido.css", "css/perfecto.css", "css/sistema.css", "css/leyes.css",
  "css/arreglos.css", "css/limpio.css", "css/movil.css", "css/apple.css", "css/final.css", "css/cierre.css", "css/menu-crear.css",
  "css/riel.css", "css/afinado.css", "css/editor.css", "css/editor-final.css", "css/rico.css",
  // Código
  "js/app.js", "js/rico.js", "js/barra.js", "js/datos.js", "js/calculos.js", "js/horario-foto.js", "js/diario.js", "js/captura.js",
  "js/compartir.js", "js/nativo.js", "js/almacen.js", "js/cuenta.js", "js/nube.js", "js/cifrado.js", "js/fusion.js",
  "js/recordatorios.js", "js/config.js", "js/voz.js", "js/voz-worker.js", "js/vendor/piper-tts-web.js", "js/ver.js",
  // Fuente e íconos
  "fuentes/bricolage-latin.woff2", "fuentes/bricolage-latin-ext.woff2",
  "iconos/ucoral.svg", "iconos/icono-192.png", "iconos/icono-512.png", "iconos/mascara-512.png", "iconos/apple-180.png"
];
// El lector de PDF (js/vendor/pdfjs/) pesa casi 2 MB: no se guarda de entrada, solo la primera vez que lo usas.

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("ucoral-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Lo guardado para una petición. Las páginas se guardan sin «?…» (los atajos como ?nuevo=entrega abren la misma página),
// y si una página no está guardada se abre Ucoral.
async function guardada(clave, pagina) {
  const cache = await caches.open(CACHE);
  return (await cache.match(clave, { ignoreSearch: pagina })) || (pagina ? await cache.match("./") : undefined);
}

self.addEventListener("fetch", e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== location.origin) return;
  const pagina = r.mode === "navigate";
  const clave = pagina ? url.origin + url.pathname : r;
  const red = fetch(r, { cache: "no-cache" });
  // Lo que llega de la red se guarda para la próxima vez (solo respuestas completas)
  e.waitUntil(red.then(async resp => {
    if (resp.status !== 200) return;
    const copia = resp.clone();
    await (await caches.open(CACHE)).put(clave, copia);
  }).catch(() => {}));
  e.respondWith((async () => {
    try {
      // Si la red tarda más de 4 s y ya hay algo guardado, se usa eso; si no hay nada guardado, se sigue esperando a la red
      const lento = new Promise(ok => setTimeout(() => ok(null), 4000));
      const primero = await Promise.race([red, lento]);
      if (primero) return primero;
      return (await guardada(clave, pagina)) || await red;
    } catch (err) {
      const copia = await guardada(clave, pagina);
      if (copia) return copia;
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
