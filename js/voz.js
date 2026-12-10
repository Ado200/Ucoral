// Lectura en voz alta con una voz propia (Piper). Corre en tu aparato y NO usa las voces del navegador
// ni del sistema. La primera vez descarga el motor y la voz; después los reutiliza.
const LIBRERIA = "https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.5/dist/piper-tts-web.js";
export const VOZ = { id: "es_MX-claude-high", mb: 63 };

let motor = null;
const cargarMotor = async () => motor || (motor = await import(LIBRERIA));

let audio = null, parando = false, terminarActual = null;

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
  const partes = trozos(texto);
  const t = await cargarMotor();
  for (const parte of partes) {
    if (parando) break;
    const wav = await t.predict({ text: parte, voiceId: VOZ.id });
    if (parando) break;
    await reproducir(URL.createObjectURL(wav));
  }
  audio = null;
}

export function detener() {
  parando = true;
  if (audio) audio.pause();
  audio = null;
  if (terminarActual) { const f = terminarActual; terminarActual = null; f(); }
}
