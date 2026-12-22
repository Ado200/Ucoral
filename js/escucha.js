// Pasar la voz a texto. Si el navegador sabe hacerlo dentro del aparato (Chrome y Edge 139 o más nuevos en
// computadora, Firefox 160 o más nuevo), se hace ahí: tu voz no sale de tu aparato y funciona sin internet.
// La primera vez se baja el español (unos 60 MB). Si el navegador no sabe, Ucoral te pregunta una vez antes de
// usar su servicio de voz (en Chrome y Android es de Google; en Safari y en el iPhone, de Apple).
// Pasar una grabación a texto solo se hace dentro del aparato: una clase entera nunca se manda a otro lado.
// Ojo: el navegador solo se consulta cuando tocas un botón (al abrir la app no se le pregunta nada).
// En la app de Android reconoce el teléfono, no el navegador (js/dictado-app.js): solo dictar, no pasar grabaciones a texto.
import { enApp } from "./guardar.js";
import { telefono, espanolEnTelefono, bajarEnTelefono, ReconocedorApp } from "./dictado-app.js";

const Reconocer = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const IDIOMAS = ["es-MX", "es-US", "es-ES", "es"];
const CLAVE = "ucoral.dictado.servicio";   // "si": aceptaste que el navegador use su servicio de voz para dictar

const navegadorEnAparato = () => !enApp() && !!Reconocer && typeof Reconocer.available === "function" && typeof Reconocer.install === "function";
export const puedeDictar = () => enApp() ? telefono().dicta : !!Reconocer;
export const puedeEnAparato = () => enApp() ? telefono().enAparato : navegadorEnAparato();
// Para pasar una grabación a texto, el reconocedor escucha el audio en lugar del micrófono
export const puedeTranscribir = () => navegadorEnAparato() && typeof globalThis.AudioContext === "function"
  && typeof AudioContext.prototype.createMediaStreamDestination === "function";

// ¿De quién es el servicio de voz? (para decírtelo antes de usarlo)
export const quienRecibe = () => enApp() ? telefono().servicio : quienEscucha();
export function quienEscucha(ua = navigator.userAgent, toques = navigator.maxTouchPoints || 0) {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1)) return "Apple";   // en el iPhone todos usan el de Safari
  if (/Edg\//.test(ua)) return "Microsoft";
  if (/SamsungBrowser/.test(ua)) return "Samsung o Google";
  if (/Chrome|Chromium|CriOS|Android/.test(ua)) return "Google";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Firefox/.test(ua)) return "Apple";
  return "";
}

export function servicioAceptado() {
  try { return localStorage.getItem(CLAVE) === "si"; } catch (e) { return false; }
}
export function aceptarServicio(si) {
  try { if (si) localStorage.setItem(CLAVE, "si"); else localStorage.removeItem(CLAVE); } catch (e) { /* sin almacenamiento: se vuelve a preguntar */ }
}

// ----- El español dentro del aparato -----
let elegido = null;   // el idioma (y la calidad) que sí sirve en este aparato: { lang, quality }
const opciones = e => ({ langs: [e.lang], processLocally: true, ...(e.quality ? { quality: e.quality } : {}) });
async function consultar(e) {
  try { return await Reconocer.available(opciones(e)); } catch (err) { return "unavailable"; }
}

// Cómo está el español dentro de este aparato: "available" (listo), "downloadable" (falta bajarlo),
// "downloading" (se está bajando) o "unavailable" (este navegador no puede). Primero se busca la calidad
// para dictar; si no la hay, la normal (en Chrome es la misma voz de los subtítulos en vivo).
export async function enAparato() {
  if (!puedeEnAparato()) return { estado: "unavailable" };
  if (enApp()) return espanolEnTelefono(IDIOMAS);
  if (elegido) {
    const estado = await consultar(elegido);
    if (estado !== "unavailable") return { ...elegido, estado };
    elegido = null;
  }
  let otro = null;
  for (const quality of ["dictation", ""]) for (const lang of IDIOMAS) {
    const e = { lang, quality }, estado = await consultar(e);
    if (estado === "available") { elegido = e; return { ...e, estado }; }
    if (estado !== "unavailable" && !otro) otro = { ...e, estado };
  }
  if (otro) elegido = { lang: otro.lang, quality: otro.quality };
  return otro || { estado: "unavailable" };
}

// El navegador solo deja bajarlo justo después de que tocas un botón. En la app puede contestar "despues":
// el teléfono lo bajará cuando pueda.
export async function bajarEspanol(e = elegido) {
  if (!e || !puedeEnAparato()) return false;
  if (enApp()) return bajarEnTelefono(e.lang);
  try { return (await Reconocer.install(opciones(e))) === true; } catch (err) { return false; }
}

export function reconocedor({ lang = "es-MX", local = false, parciales = false } = {}) {
  const r = enApp() ? new ReconocedorApp() : new Reconocer();
  r.lang = lang;
  r.continuous = true;
  r.interimResults = parciales;
  if (local) r.processLocally = true;
  return r;
}

// Dictar y pasar una grabación a texto no pueden ir al mismo tiempo (el navegador escucha una cosa a la vez).
// En la app tampoco dictar y grabar: el teléfono le da el micrófono a uno solo y la grabación saldría en silencio.
let ocupado = "";
export function apartar(quien) {
  if (ocupado && ocupado !== quien) return false;
  ocupado = quien;
  return true;
}
export function liberar(quien) { if (ocupado === quien) ocupado = ""; }
export const quienOcupa = () => ocupado;

// En la app, después de ofrecerte bajar el español (y no quedar listo) se puede dictar con el servicio de voz del
// teléfono: algunos teléfonos lo bajan mucho después, o nunca
let yaOfrecido = false;

// Decide cómo escuchar. Devuelve { lang, local } o null si todavía no se puede (falta bajar el español,
// se está bajando o dijiste que no).
// para: "dictar" (puede usar el servicio del navegador si aceptas) o "transcribir" (solo dentro del aparato).
// deps: { confirmar(titulo, texto, boton, estilo), avisar(texto, accion, alTocar, duracion), alBajar(bajando) }
export async function comoEscuchar(deps, para = "dictar") {
  const boton = para === "dictar" ? "Dictar" : "Pasar a texto", app = enApp();
  const e = await enAparato();
  if (e.estado === "available") return { lang: e.lang, local: true };
  const otroCamino = app && telefono().conServicio && (yaOfrecido || servicioAceptado());
  if (e.estado === "downloading" && !otroCamino) {
    yaOfrecido = true;
    deps.avisar("El español se está bajando a tu aparato. Espera un momento y vuelve a intentarlo.");
    return null;
  }
  if (e.estado === "downloadable" && !otroCamino) {
    yaOfrecido = true;
    const si = await deps.confirmar("¿Bajar el español a tu aparato?",
      (para === "dictar" ? "Así tu voz se pasa a texto aquí mismo: no sale de tu aparato y puedes dictar aunque no tengas internet."
        : "Así tus grabaciones se pasan a texto aquí mismo, sin salir de tu aparato.") + (app ? " Se baja una sola vez; mejor con Wi‑Fi." : " Se baja una sola vez (unos 60 MB)."),
      "Bajar español", "normal");
    if (!si) return null;
    if (deps.alBajar) deps.alBajar(true);
    deps.avisar("Bajando el español a tu aparato… Te aviso cuando esté listo.", "", null, 15000);
    const listo = await bajarEspanol(e);
    if (deps.alBajar) deps.alBajar(false);
    deps.avisar(listo === "despues" ? "Tu teléfono bajará el español en cuanto pueda (casi siempre con Wi‑Fi)." + (telefono().conServicio ? " Mientras, toca «Dictar» para usar su servicio de voz." : "")
      : listo ? `Listo: el español ya está en tu aparato. Toca «${boton}» para empezar.`
      : "No se pudo bajar el español. Revisa tu internet y el espacio libre, e inténtalo más tarde.", "", null, 6000);
    return null;
  }
  if (para !== "dictar") {
    deps.avisar("Este navegador no puede pasar grabaciones a texto dentro de tu aparato. Funciona en Chrome o Edge en una computadora.", "", null, 6000);
    return null;
  }
  if (app && !telefono().conServicio) {
    deps.avisar("Tu teléfono no puede pasar tu voz a texto en español.", "", null, 6000);
    return null;
  }
  if (!servicioAceptado()) {
    const quien = quienRecibe(), de = quien ? ` (de ${quien})` : "";
    const si = await deps.confirmar("Tu voz saldría de tu aparato",
      (!app ? `Este navegador no puede pasar tu voz a texto aquí mismo: la manda a su servicio de voz${de} y te regresa el texto.`
        : otroCamino && e.estado !== "unavailable" ? `El español todavía no está en tu teléfono. Mientras, tu voz se puede mandar a su servicio de voz${de}, que regresa el texto.`
        : `Tu teléfono no puede pasar tu voz a texto aquí mismo: la manda a su servicio de voz${de} y te regresa el texto.`)
        + " Ucoral no guarda el audio. Puedes cambiarlo en Ajustes.",
      "Dictar así", "normal");
    if (!si) return null;
    aceptarServicio(true);
  }
  return { lang: "es-MX", local: false };
}

// ----- Pasar una grabación a texto -----
const redondear = t => Math.round(t * 10) / 10;

// Arregla lo que devuelve el reconocedor: sin espacios de más y con mayúscula al principio
const conMayuscula = t => t.replace(/^([¿¡"«“(]*)(\p{Ll})/u, (m, signos, letra) => signos + letra.toLocaleUpperCase("es"));
export const pulir = texto => conMayuscula(String(texto || "").replace(/\s+/g, " ").trim());

// Lo que dictas empieza con mayúscula si abre el apunte o va después de un punto
export function seguirTexto(antes, texto) {
  const t = String(texto || "").replace(/\s+/g, " ").trim(), previo = String(antes || "").trimEnd();
  return !previo || /[.!?…]["»”)]*$/.test(previo) ? conMayuscula(t) : t;
}

// Junta las frases en párrafos: uno nuevo después de una pausa larga o cuando ya va muy largo.
// agregar(frase) devuelve el párrafo que se cerró (o null); cerrar() devuelve el último.
export function parrafos({ pausa = 2.5, largo = 400 } = {}) {
  let actual = null;
  return {
    agregar(p) {
      const texto = String(p.texto || "").replace(/\s+/g, " ").trim();
      if (!texto) return null;
      if (actual && (p.t - actual.fin > pausa || actual.texto.length >= largo)) {
        const listo = actual;
        actual = { t: p.t, fin: p.fin, texto };
        return listo;
      }
      if (!actual) actual = { t: p.t, fin: p.fin, texto };
      else { actual.texto += " " + texto; actual.fin = p.fin; }
      return null;
    },
    cerrar() { const listo = actual; actual = null; return listo; },
    get pendiente() { return actual ? actual.texto : ""; }
  };
}

// El audio suena «por dentro» (no se oye) y el reconocedor lo escucha a velocidad normal: una grabación de
// 10 minutos tarda unos 10 minutos. Cada frase llega con el segundo en que empezó (más o menos: el reconocedor
// avisa un poco después de que empiezas a hablar).
// { url, desde, lang, preparar (deja saltar a un momento del audio), alFrase({ t, fin, texto }), alAvanzar(segundo) }
// Devuelve { detener(), terminado: Promise<{ hasta, completo, error }> }
export function escucharGrabacion({ url, desde = 0, lang, preparar, alFrase, alAvanzar }) {
  const audio = new Audio();
  audio.preload = "auto";
  const ctx = new AudioContext();
  const salida = ctx.createMediaStreamDestination();
  ctx.createMediaElementSource(audio).connect(salida);
  const pista = salida.stream.getAudioTracks()[0];
  const r = reconocedor({ lang, local: true, parciales: true });
  let parado = false, acabo = false, inicio = null, ultimoFin = desde, error = "", reinicios = [];
  let resolver;
  const terminado = new Promise(ok => { resolver = ok; });
  const ahora = () => audio.currentTime || 0;

  r.onresult = e => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (inicio === null) inicio = Math.max(ultimoFin, ahora() - 1.5);
      if (!res.isFinal) continue;
      const frase = { t: redondear(inicio), fin: redondear(Math.max(inicio, ahora())), texto: String(res[0].transcript || "").trim() };
      inicio = null;
      ultimoFin = frase.fin;
      if (frase.texto) alFrase(frase);
    }
  };
  r.onerror = e => {
    if (e.error === "no-speech" || e.error === "aborted") return;
    error = e.error || "error";
    terminar();
  };
  r.onend = () => {
    if (parado) return cerrar();
    const t = Date.now();
    reinicios = reinicios.filter(x => t - x < 10000).concat(t);
    if (reinicios.length > 5) { error = "se-detuvo"; return terminar(); }
    try { r.start(pista); } catch (err) { error = "se-detuvo"; terminar(); }
  };
  audio.addEventListener("timeupdate", () => { if (!parado) alAvanzar(ahora()); });
  audio.addEventListener("ended", () => { acabo = true; terminar(); });
  audio.addEventListener("error", () => { error = "audio"; terminar(); });

  let cerrado = false, espera = 0;
  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    clearTimeout(espera);
    audio.pause();
    audio.removeAttribute("src");
    ctx.close().catch(() => {});
    resolver({ hasta: redondear(acabo ? ahora() : ultimoFin), completo: acabo && !error, error });
  }
  // Al terminar, el reconocedor todavía entrega la última frase: se le da un momento
  function terminar() {
    if (parado) return;
    parado = true;
    audio.pause();
    try { r.stop(); } catch (err) { /* ya estaba parado */ }
    espera = setTimeout(cerrar, 4000);
  }

  (async () => {
    try {
      // Si el navegador no deja sonar el audio todavía, no se queda esperando para siempre
      await Promise.race([ctx.resume(), new Promise(ok => setTimeout(ok, 3000))]);
      if (ctx.state !== "running") throw new Error("el audio no pudo sonar");
      audio.src = url;
      if (desde > 0) {
        if (preparar) await preparar(audio);
        audio.currentTime = desde;
      }
      if (parado) return;
      await new Promise((ok, mal) => {
        r.onstart = () => ok();
        try { r.start(pista); } catch (err) { mal(err); }
        setTimeout(ok, 1500);   // si el navegador no avisa que empezó, igual se sigue
      });
      if (parado) return;
      await audio.play();
    } catch (err) {
      error = error || "no-empezo";
      if (!parado) terminar();
    }
  })();

  return { detener: terminar, terminado };
}
