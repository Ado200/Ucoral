// Leer el texto de una imagen en tu aparato (Tesseract). La imagen no sale de él: solo se descargan,
// la primera vez, el lector y el paquete de español; sw.js los guarda para que después funcione sin internet.
const LECTOR = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const IDIOMA = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa@1.0.0/4.0.0_best_int";

let lector = null, alAvanzar = null;

function cargarScript(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.crossOrigin = "anonymous";   // pedido con CORS: así sw.js lo puede guardar para usarlo sin conexión
    s.src = src;
    s.onload = ok;
    s.onerror = () => { s.remove(); mal(new Error("No se pudo cargar el lector")); };
    document.head.appendChild(s);
  });
}

function obtenerLector() {
  if (!lector) lector = (async () => {
    if (!window.Tesseract) await cargarScript(LECTOR);
    return window.Tesseract.createWorker("spa", 1, {
      langPath: IDIOMA,
      // El trabajador viene de Ucoral (js/lector-worker.js) para que sw.js lo controle y el lector sirva sin internet
      workerPath: new URL("./lector-worker.js", import.meta.url).href,
      workerBlobURL: false,
      // Cuánto lleva: «descargando el lector» la primera vez y luego «leyendo»
      logger: m => { if (alAvanzar && m && typeof m.progress === "number") alAvanzar(m); }
    });
  })().catch(e => { lector = null; throw e; });   // si falló (sin internet la primera vez), se puede volver a intentar
  return lector;
}

// Una lectura a la vez: el escáner, el horario y la letra a mano comparten el lector y cada uno lo ajusta a su modo
let cola = Promise.resolve();

// Lo que leyó, con sus bloques (cada palabra y renglón con su posición y qué tan seguro está).
// «modo» es cómo acomoda el texto: "3" busca bloques en toda la página (el de siempre), "7" lee un solo renglón.
export function reconocer(imagen, avance = null, { modo = "3" } = {}) {
  const leer = async () => {
    const w = await obtenerLector();
    alAvanzar = avance;
    try {
      await w.setParameters({ tessedit_pageseg_mode: String(modo) });
      return (await w.recognize(imagen, {}, { text: true, blocks: true })).data;
    } finally { alAvanzar = null; }
  };
  const r = cola.then(leer, leer);
  cola = r.catch(() => {});
  return r;
}

// En palabras para quien lee el aviso: «Descargando el lector… 40 %» o «Leyendo el texto… 70 %»
export function textoAvance(m) {
  const p = Math.round((m.progress || 0) * 100);
  return /recogniz/.test(m.status || "") ? `Leyendo el texto… ${p} %` : `Preparando el lector… ${p} %`;
}
