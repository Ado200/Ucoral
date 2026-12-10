// Lectura en voz alta con una voz propia (Piper). El modelo y la síntesis corren en un Worker
// (js/voz-worker.js), así la página no se congela. Descargar la voz sigue siendo cosa de la página.
const LIBRERIA = new URL("./vendor/piper-tts-web.js", import.meta.url).href;
export const VOZ = { id: "es_MX-claude-high", mb: 63 };

let motor = null;
const cargarMotor = async () => motor || (motor = await import(LIBRERIA));

let worker = null, audio = null, parando = false, terminarActual = null, pendiente = null, secuencia = 0;

// Parte el texto en trozos cortos (por frases) para empezar a escuchar pronto
export function trozos(texto, max = 220) {
  const frases = String(texto || "").replace(/\s+/g, " ").trim().match(/[^.!?;:…]+[.!?;:…]*\s*/g) || [];
  const salida = [];
  let actual = "";
  for (const f of frases) {
    if (actual && (actual + f).length > max) { salida.push(actual.trim()); actual = ""; }
    actual += f;
    while (actual.length > max * 1.5) {
      const corte = actual.lastIndexOf(" ", max) > 0 ? actual.lastIndexOf(" ", max) : max;
      salida.push(actual.slice(0, corte).trim());
      actual = actual.slice(corte).trim();
    }
  }
  if (actual.trim()) salida.push(actual.trim());
  return salida.filter(Boolean);
}

export async function vozDescargada() {
  return (await (await cargarMotor()).stored()).includes(VOZ.id);
}

export async function descargarVoz(alProgresar) {
  await (await cargarMotor()).download(VOZ.id, p => alProgresar(Math.round((p.loaded * 100) / p.total)));
}

// El Worker se crea al primer uso y se termina al detener: así se libera la memoria del modelo
function obtenerWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./voz-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    const p = pendiente;
    if (!p || data.id !== p.id) return;
    pendiente = null;
    if (data.error) p.fallar(new Error(data.error));
    else p.ok(data.wav);
  };
  worker.onerror = () => {
    const p = pendiente;
    pendiente = null;
    reiniciarWorker();
    if (p) p.fallar(new Error("El motor de voz falló"));
  };
  return worker;
}

function reiniciarWorker() {
  if (worker) worker.terminate();
  worker = null;
}

function predecir(texto) {
  return new Promise((ok, fallar) => {
    const w = obtenerWorker();
    const id = ++secuencia;
    pendiente = { id, ok, fallar };
    w.postMessage({ id, texto, voiceId: VOZ.id });
  });
}

function reproducir(url) {
  return new Promise(ok => {
    terminarActual = () => { URL.revokeObjectURL(url); ok(); };
    audio = new Audio(url);
    audio.onended = audio.onerror = terminarActual;
    audio.play().catch(terminarActual);
  });
}

// Lee el texto en voz alta; termina cuando acaba o cuando alguien lo detiene
export async function leer(texto) {
  detener();
  parando = false;
  try {
    for (const parte of trozos(texto)) {
      if (parando) break;
      const wav = await predecir(parte);
      if (parando) break;
      await reproducir(URL.createObjectURL(wav));
    }
  } catch (e) {
    if (!parando) throw e;   // si la detuvo alguien, no es un error
  } finally {
    audio = null;
  }
}

export function detener() {
  parando = true;
  if (audio) audio.pause();
  audio = null;
  if (terminarActual) { const f = terminarActual; terminarActual = null; f(); }
  if (pendiente) {
    const p = pendiente;
    pendiente = null;
    reiniciarWorker();       // corta la síntesis en curso al instante
    p.fallar(new Error("parado"));
  }
}
