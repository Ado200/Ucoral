// Dictar en la app de Android. Ahí el navegador de la app (WebView) no reconoce la voz, así que lo hace el teléfono
// con el plugin UcoralDictado (scripts/android/java/: Dictado.java escucha y DictadoPlugin.java lo une con la app). Este archivo le da a js/escucha.js lo mismo
// que le da un navegador: saber si puede, bajar el español y un reconocedor que se enciende y se apaga.
import { enApp } from "./guardar.js";

const plugin = () => enApp() ? window.Capacitor.Plugins?.UcoralDictado || null : null;
const NADA = { dicta: false, enAparato: false, conServicio: false, servicio: "" };
let puede = NADA;

// Lo que este teléfono puede hacer. Se pregunta una vez al abrir la app: no toca el micrófono ni baja nada.
export async function conocerTelefono() {
  try { puede = { ...NADA, ...(await plugin()?.capacidades()) }; } catch (e) { puede = NADA; }
  return puede;
}
export const telefono = () => puede;

// Cómo está el español dentro del teléfono: { estado, lang }, con los mismos nombres que usa el navegador
export async function espanolEnTelefono(idiomas) {
  try {
    const r = await plugin().consultar({ idiomas });
    return { estado: r.estado, ...(r.idioma ? { lang: r.idioma } : {}) };
  } catch (e) { return { estado: "unavailable" }; }
}

// true: ya está. false: no se pudo. "despues": el teléfono lo bajará cuando pueda.
// Android 13 muestra su propia ventana y no avisa cómo terminó: se le pregunta cada 2 s durante un minuto.
export async function bajarEnTelefono(lang, { cada = 2000, veces = 30 } = {}) {
  let r;
  try { r = await plugin().bajar({ idioma: lang }); } catch (e) { return false; }
  if (r.estado === "listo") return true;
  if (r.estado === "programado") return "despues";
  let estado = "";
  for (let i = 0; i < veces; i++) {
    await new Promise(ok => setTimeout(ok, cada));
    ({ estado } = await espanolEnTelefono([lang]));
    if (estado === "available") return true;
  }
  return estado === "downloading" ? "despues" : false;
}

// Los avisos del teléfono llegan aquí con el número de la sesión; cada reconocedor atiende solo los suyos
let numero = 0, escuchando = false;
const sesiones = new Map();
function atender() {
  if (escuchando) return;
  escuchando = true;
  plugin().addListener("texto", d => sesiones.get(d.sesion)?.texto(d.texto));
  plugin().addListener("fin", d => sesiones.get(d.sesion)?.fin(d.error || ""));
}

// Se usa igual que SpeechRecognition del navegador (lo que usa js/captura.js de él).
// El plugin sigue escuchando entre frase y frase: «onend» llega solo cuando de verdad se acabó.
export class ReconocedorApp {
  constructor() {
    this.lang = "es-MX";
    this.processLocally = false;
    this.onresult = this.onerror = this.onend = null;
    this.sesion = 0;
  }
  start() {
    if (this.sesion) throw new DOMException("Ya está escuchando", "InvalidStateError");
    atender();
    const sesion = this.sesion = ++numero;
    const acabar = error => {
      if (!sesiones.delete(sesion)) return;
      this.sesion = 0;
      if (error && this.onerror) this.onerror({ error });
      if (this.onend) this.onend();
    };
    sesiones.set(sesion, {
      texto: t => { if (this.onresult) this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }); },
      fin: acabar
    });
    plugin().empezar({ sesion, idioma: this.lang, enAparato: this.processLocally })
      .catch(e => acabar(e && e.code === "not-allowed" ? "not-allowed" : "se-detuvo"));
  }
  // Lo último que dijiste todavía llega a «onresult» y después «onend»
  stop() {
    if (this.sesion) plugin().parar({ sesion: this.sesion }).catch(() => {});
  }
}
