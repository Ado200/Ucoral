// Ucoral sin conexión: guarda los archivos de la app y, si no hay internet, los sirve desde el aparato.
// Con internet siempre pide la versión más nueva (y la guarda); sin internet, o si la red tarda, usa la última guardada.
// Al publicar cambios en los archivos de la app, sube el número de CACHE para que los teléfonos borren la copia vieja.
const CACHE = "ucoral-v51";
const ARCHIVOS = [
  "./", "index.html", "ver.html", "manifest.webmanifest",
  // Estilos, en el mismo orden que en index.html
  "css/fuentes.css", "css/ucoral.css", "css/diario.css", "css/progreso.css", "css/renovacion.css", "css/captura.css", "css/compartir.css", "css/barra.css",
  "css/rediseno.css", "css/pulido.css", "css/alma.css", "css/liquido.css", "css/perfecto.css", "css/sistema.css", "css/leyes.css",
  "css/arreglos.css", "css/limpio.css", "css/movil.css", "css/apple.css", "css/final.css", "css/cierre.css", "css/menu-crear.css",
  "css/riel.css", "css/afinado.css", "css/editor.css", "css/editor-final.css", "css/rico.css",
  // Código
  "js/app.js", "js/rico.js", "js/barra.js", "js/datos.js", "js/calculos.js", "js/horario-foto.js", "js/diario.js", "js/huella.js", "js/progreso.js", "js/captura.js", "js/escucha.js", "js/resumen.js", "js/widget.js", "js/equipo.js", "js/apoyo.js", "js/copia.js", "js/exportar.js", "js/guardar.js", "js/con-clave.js",
  "js/compartir.js", "js/nativo.js", "js/almacen.js", "js/cuenta.js", "js/nube.js", "js/cifrado.js", "js/fusion.js",
  "js/recordatorios.js", "js/avisos-db.js", "js/push.js", "js/grabadora.js", "js/audio-db.js", "js/ocr.js", "js/lector-worker.js", "js/escaner.js", "js/trazos.js", "js/mano.js", "js/vendor/perfect-freehand.js", "js/config.js", "js/voz.js", "js/voz-worker.js", "js/vendor/piper-tts-web.js", "js/ver.js",
  // Fuente e íconos
  "fuentes/bricolage-latin.woff2", "fuentes/bricolage-latin-ext.woff2",
  "iconos/ucoral.svg", "iconos/icono-192.png", "iconos/icono-512.png", "iconos/mascara-512.png", "iconos/apple-180.png"
];
// El lector de PDF (js/vendor/pdfjs/) pesa casi 2 MB: no se guarda de entrada, solo la primera vez que lo usas.

// El lector de texto de fotos (Tesseract, unos 5 MB) viene de jsdelivr la primera vez que escaneas o lees un horario.
// Se guarda en su propia caja, que no empieza con «ucoral-»: así no se borra al publicar una versión nueva de la app
// y después funciona sin internet. Sus direcciones llevan la versión, así que lo guardado nunca cambia.
const LECTOR = "lector-de-texto-v1";
const DEL_LECTOR = /^https:\/\/cdn\.jsdelivr\.net\/npm\/(tesseract\.js(-core)?@|@tesseract\.js-data\/)/;

async function delLector(r) {
  const caja = await caches.open(LECTOR);
  const guardado = await caja.match(r.url);
  if (guardado) return guardado;
  // Siempre con CORS (aunque lo pida importScripts): así se sabe si llegó bien y no se guarda un error
  const resp = await fetch(r.url, { mode: "cors", credentials: "omit" });
  if (resp.ok) await caja.put(r.url, resp.clone());
  return resp;
}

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
  if (r.method === "GET" && DEL_LECTOR.test(r.url)) return e.respondWith(delLector(r));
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

// ---------- Avisos con Ucoral cerrada (push) ----------
// Tu servidor solo manda un «despierta» a la hora de un aviso, sin texto. Aquí se busca en este aparato qué toca:
// recordatorios.js deja en «ucoral-avisos» lo programado ya con su título y texto (mismo nombre y versión que js/avisos-db.js).
const ADELANTO = 60000;   // el servidor revisa cada minuto: lo que toca en el próximo minuto también se avisa

function baseAvisos() {
  return new Promise((resolver, fallar) => {
    const r = indexedDB.open("ucoral-avisos", 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("avisados")) db.createObjectStore("avisados");
      if (!db.objectStoreNames.contains("programados")) db.createObjectStore("programados", { keyPath: "id" });
    };
    r.onsuccess = () => resolver(r.result);
    r.onerror = () => fallar(r.error);
  });
}
const pedido = (req) => new Promise((resolver, fallar) => { req.onsuccess = () => resolver(req.result); req.onerror = () => fallar(req.error); });

async function avisosQueTocan(ahora) {
  const db = await baseAvisos();
  try {
    const t = db.transaction(["programados", "avisados"], "readwrite");
    const programados = await pedido(t.objectStore("programados").getAll());
    const avisados = t.objectStore("avisados");
    const tocan = [];
    for (const p of programados) {
      if (p.t > ahora + ADELANTO || ahora - p.t > 864e5) continue;
      if ((await pedido(avisados.get(p.id))) === p.t) continue;
      avisados.put(p.t, p.id);
      tocan.push(p);
    }
    await new Promise((ok, mal) => { t.oncomplete = ok; t.onerror = t.onabort = () => mal(t.error); });
    return tocan;
  } finally { db.close(); }
}

self.addEventListener("push", e => e.waitUntil((async () => {
  const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const visible = ventanas.find(v => v.visibilityState === "visible");
  // Con Ucoral a la vista, la app avisa sola (y así no suena dos veces)
  if (visible) { visible.postMessage({ revisarAvisos: true }); return; }
  let tocan = [];
  try { tocan = await avisosQueTocan(Date.now()); } catch (err) { console.warn("Avisos:", err); }
  for (const p of tocan.slice(0, 3)) {
    await self.registration.showNotification(p.titulo, {
      body: p.cuerpo, tag: "ucoral-" + p.id, data: { id: p.id }, timestamp: p.t, lang: "es-MX",
      icon: "iconos/icono-192.png", badge: "iconos/icono-192.png", requireInteraction: true, renotify: true, vibrate: [200, 100, 200]
    });
  }
  // Cada push debe mostrar algo: si no había nada nuevo (ya se avisó) y no queda ningún aviso a la vista, uno general
  if (!tocan.length && !(await self.registration.getNotifications()).length) {
    await self.registration.showNotification("Ucoral", { body: "Abre Ucoral para ver tus recordatorios.", tag: "ucoral-revisar", icon: "iconos/icono-192.png", badge: "iconos/icono-192.png" });
  }
})()));
