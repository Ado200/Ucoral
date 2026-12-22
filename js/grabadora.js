// Notas de voz: grabas la clase mientras escribes y cada renglón queda enlazado al momento del audio.
// Después tocas el punto junto a un renglón y escuchas lo que se decía cuando lo escribiste.
// El audio se queda en este aparato (js/audio-db.js); el apunte solo guarda la lista y los momentos.
import { guardarAudio, leerAudio, borrarAudios, audiosGuardados } from "./audio-db.js";
import { nuevoId, sinAcentos } from "./datos.js";
import { guardarArchivo, SIN_PLUGIN, enApp } from "./guardar.js";
import { puedeTranscribir, comoEscuchar, escucharGrabacion, parrafos, pulir, apartar, liberar } from "./escucha.js";

export const ANTES = 2;              // al tocar un renglón se escucha desde 2 s antes de que lo escribieras
const GUARDAR_CADA = 20000;          // mientras grabas, lo grabado se guarda cada 20 s (por si se cierra la app)
const BLOQUES = "p,h1,h2,h3,li,blockquote,div";
const VELOCIDADES = [1, 1.25, 1.5, 2, 0.75];

// ---------- Puro (se prueba en Node, sin pantalla) ----------
export function formatoTiempo(seg) {
  seg = Math.max(0, Math.floor(Number(seg) || 0));
  const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(s).padStart(2, "0");
}

// El formato que sí sabe grabar este navegador: Opus en WebM (Chrome, Edge, Firefox, Android) o AAC en MP4 (Safari)
export function tipoGrabacion(soporta = t => !!(globalThis.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t))) {
  return ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find(t => soporta(t)) || "";
}
export const extensionDe = tipo => /mp4|aac|m4a/.test(tipo || "") ? "m4a" : /ogg/.test(tipo || "") ? "ogg" : "webm";

const clave = t => sinAcentos(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// ¿Es el mismo renglón que se escribió al grabar, aunque lo hayas corregido después?
// (x e y ya vienen sin acentos ni signos; las palabras se calculan una sola vez por renglón)
const palabras = o => o.p || (o.p = new Set(o.k.split(" ")));
function parecidos(x, y) {
  if (!x.k || !y.k) return false;
  if (x.k === y.k) return true;
  const n = Math.min(24, x.k.length, y.k.length);
  if (n >= 10 && x.k.slice(0, n) === y.k.slice(0, n)) return true;
  const px = palabras(x), py = palabras(y);
  let comunes = 0;
  for (const w of py) if (px.has(w)) comunes++;
  return comunes >= 3 && comunes / Math.max(px.size, py.size) >= 0.6;
}
export const mismoRenglon = (a, b) => parecidos({ k: clave(a) }, { k: clave(b) });

// Para cada renglón del apunte, el momento del audio en que lo escribiste ({ id, t }) o null.
// Primero los renglones idénticos y luego los parecidos; cada momento se usa una sola vez.
export function enlazarRenglones(renglones, audios) {
  const marcas = (audios || []).flatMap(a => (a.marcas || []).map(m => ({ id: a.id, t: m.t, k: clave(m.texto), usada: false })));
  const lineas = renglones.map(r => ({ k: clave(r) }));
  const salida = renglones.map(() => null);
  if (!marcas.length) return salida;
  const porClave = new Map();
  for (const m of marcas) porClave.has(m.k) ? porClave.get(m.k).push(m) : porClave.set(m.k, [m]);
  const usar = (m, i) => { m.usada = true; salida[i] = { id: m.id, t: m.t }; };
  lineas.forEach((l, i) => { const m = l.k && (porClave.get(l.k) || []).find(m => !m.usada); if (m) usar(m, i); });
  lineas.forEach((l, i) => { if (salida[i] || !l.k) return; const m = marcas.find(m => !m.usada && parecidos(m, l)); if (m) usar(m, i); });
  return salida;
}

// ---------- En la página ----------
let deps = null, rec = null, notaAbierta = null, velocidad = 1, pendienteMarcas = 0;
let transcripcion = null;            // la grabación que se está pasando a texto: { n, audio, motor, hasta, ultima }
let enlazados = [];                  // [{ b: bloque, id, t, vivo }] los renglones con su momento
const reproductor = { audio: null, id: null, visible: false };   // visible: la píldora de abajo
const urls = new Map();              // id → URL del audio (mientras el apunte está abierto)

const $ = id => document.getElementById(id);
const caja = () => document.querySelector("#editor .rico");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const textoBloque = b => b.textContent.replace(/\s+/g, " ").trim();
const bloquesDe = c => [...c.querySelectorAll(BLOQUES)].filter(b => !b.querySelector(BLOQUES));
const segundos = r => Math.max(0, (performance.now() - r.inicio) / 1000);
const redondear = t => Math.round(t * 10) / 10;

export const puedeGrabar = () => !!(globalThis.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && isSecureContext);
export const grabando = () => !!rec;

// ----- Grabar -----
// Devuelve true si empezó a grabar
export async function grabarEn(n) {
  if (rec || !n) return false;
  if (!puedeGrabar()) { deps.avisar("Este navegador no puede grabar audio."); return false; }
  // En la app el teléfono le da el micrófono a uno solo: si dictas al mismo tiempo, la grabación sale en silencio
  if (enApp() && !apartar("grabar")) { deps.avisar("Primero detén el dictado: tu teléfono usa el micrófono para una cosa a la vez."); return false; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    const nombre = e && e.name;
    deps.avisar(nombre === "NotAllowedError" || nombre === "SecurityError" ? "Ucoral necesita permiso para usar el micrófono."
      : nombre === "NotFoundError" || nombre === "OverconstrainedError" ? "No encontré un micrófono en este aparato."
      : nombre === "NotReadableError" ? "El micrófono lo está usando otra app. Ciérrala e inténtalo otra vez."
      : "No pude usar el micrófono.");
    liberar("grabar");
    return false;
  }
  if (rec || deps.actualizar() !== n) { stream.getTracks().forEach(t => t.stop()); if (!rec) liberar("grabar"); return false; }   // cerraste el apunte mientras pedía permiso
  const tipo = tipoGrabacion();
  let grabadora;
  try { grabadora = new MediaRecorder(stream, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: 32000 }); }
  catch (e) { grabadora = new MediaRecorder(stream); }
  const audio = { id: nuevoId(), creada: Date.now(), dur: 0, tipo: grabadora.mimeType || tipo || "audio/webm", marcas: [] };
  const r = { n, audio, grabadora, stream, partes: [], inicio: performance.now(), marcadas: new WeakMap(), guardado: performance.now(), reloj: 0, medidor: null };
  r.terminado = new Promise(ok => { grabadora.onstop = ok; });
  grabadora.ondataavailable = e => { if (e.data && e.data.size) r.partes.push(e.data); };
  grabadora.onerror = () => { if (rec === r) detenerGrabacion(); };
  stream.getAudioTracks().forEach(t => t.addEventListener("ended", () => { if (rec === r) detenerGrabacion(); }));
  n.audios = [...(n.audios || []), audio];
  rec = r;
  grabadora.start(1000);
  r.reloj = setInterval(() => latido(r), 500);
  medirNivel(r);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // que el navegador no la borre por espacio
  pintarGrabando();
  pintarAudios(n);
  await deps.guardar(n);
  return true;
}

function latido(r) {
  if (rec !== r) return;
  const t = $("edGrabandoTiempo");
  if (t) t.textContent = formatoTiempo(segundos(r));
  if (performance.now() - r.guardado > GUARDAR_CADA) guardarParcial(r);
}

async function guardarParcial(r) {
  r.guardado = performance.now();
  r.audio.dur = redondear(segundos(r));
  actualizarMarcas(r);
  try { await guardarAudio(r.audio.id, r.n.id, new Blob(r.partes, { type: r.audio.tipo })); } catch (e) { /* se intenta otra vez al detener */ }
  if (rec === r) await deps.guardar(r.n);
}

// El punto rojo late con tu voz: así sabes que el micrófono sí está oyendo
function medirNivel(r) {
  try {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    const ctx = new Contexto(), analizador = ctx.createAnalyser();
    analizador.fftSize = 512;
    ctx.createMediaStreamSource(r.stream).connect(analizador);
    const datos = new Uint8Array(analizador.fftSize);
    r.medidor = ctx;
    const paso = () => {
      if (rec !== r) return;
      analizador.getByteTimeDomainData(datos);
      let suma = 0;
      for (const v of datos) suma += (v - 128) ** 2;
      const punto = $("edGrabando");
      if (punto) punto.style.setProperty("--nivel", Math.min(1, Math.sqrt(suma / datos.length) / 40).toFixed(2));
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  } catch (e) { r.medidor = null; }
}

// Los momentos de esta grabación: el renglón y el segundo en que empezaste a escribirlo
function actualizarMarcas(r) {
  const c = caja();
  if (!c || notaAbierta !== r.n) return;   // el editor ya muestra otro apunte: se quedan los que había
  r.audio.marcas = bloquesDe(c).filter(b => r.marcadas.has(b) && textoBloque(b))
    .map(b => ({ t: redondear(r.marcadas.get(b)), texto: textoBloque(b).slice(0, 200) }))
    .sort((a, b) => a.t - b.t);
}

function alEscribir() {
  const r = rec, c = caja();
  if (r && c && notaAbierta === r.n && deps.actualizar() === r.n) {
    const s = getSelection();
    const nodo = s && s.rangeCount ? s.anchorNode : null;
    const el = nodo && (nodo.nodeType === 1 ? nodo : nodo.parentElement);
    const b = el && el.closest(BLOQUES);
    if (b && b !== c && c.contains(b) && !r.marcadas.has(b) && textoBloque(b)) r.marcadas.set(b, segundos(r));
    actualizarMarcas(r);
  }
  programarMarcas();
}

export async function detenerGrabacion() {
  const r = rec;
  if (!r) return;
  rec = null;
  clearInterval(r.reloj);
  actualizarMarcas(r);
  r.audio.dur = redondear(segundos(r));
  if (r.grabadora.state !== "inactive") { try { r.grabadora.stop(); } catch (e) { /* ya estaba parada */ } }
  await Promise.race([r.terminado, new Promise(ok => setTimeout(ok, 4000))]);
  r.stream.getTracks().forEach(t => t.stop());
  liberar("grabar");
  if (r.medidor) r.medidor.close().catch(() => {});
  pintarGrabando();
  const blob = new Blob(r.partes, { type: r.audio.tipo });
  let aviso = "";
  if (!blob.size) {
    r.n.audios = (r.n.audios || []).filter(a => a !== r.audio);
    await borrarAudios(r.audio.id).catch(() => {});
    aviso = "No se grabó nada. Revisa el micrófono e inténtalo otra vez.";
  } else {
    try {
      await guardarAudio(r.audio.id, r.n.id, blob);
      const k = r.audio.marcas.length;
      aviso = `Grabación guardada (${formatoTiempo(r.audio.dur)}).` + (k ? ` ${k === 1 ? "Un renglón quedó enlazado" : k + " renglones quedaron enlazados"}: toca el punto a su lado para oír ese momento.` : "");
    } catch (e) { aviso = "No pude guardar la grabación: el aparato no tiene espacio."; }
  }
  await deps.guardar(r.n);
  if (notaAbierta === r.n) { pintarAudios(r.n); marcarRenglones(); }
  deps.avisar(aviso);
}

function pintarGrabando() {
  const mio = !!rec && rec.n === notaAbierta;
  const b = $("edGrabar"), barra = $("edGrabando");
  if (b) { b.setAttribute("aria-pressed", String(mio)); b.textContent = mio ? "Detener grabación" : "Grabar voz"; }
  if (barra) {
    barra.hidden = !mio;
    if (mio) $("edGrabandoTiempo").textContent = formatoTiempo(segundos(rec));
  }
}

// ----- Escuchar -----
function jugador() {
  if (reproductor.audio) return reproductor.audio;
  const a = new Audio();
  a.preload = "auto";
  a.addEventListener("timeupdate", pintarReproduccion);
  for (const ev of ["play", "pause", "ended", "seeked"]) a.addEventListener(ev, pintarReproduccion);
  reproductor.audio = a;
  return a;
}

async function urlDe(id) {
  if (urls.has(id)) return urls.get(id);
  const blob = await leerAudio(id).catch(() => null);
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urls.set(id, u);
  return u;
}

// El audio grabado en el navegador (WebM) no dice cuánto dura y así no se puede saltar a un momento.
// Pedir el final una vez obliga al navegador a medirlo; desde ahí ya se puede ir a cualquier renglón.
function prepararDuracion(a) {
  return new Promise(ok => {
    let hecho = false;
    const fin = () => { if (hecho) return; hecho = true; clearTimeout(espera); a.removeEventListener("durationchange", medir); ok(); };
    const espera = setTimeout(fin, 5000);
    const medir = () => { if (isFinite(a.duration)) { a.currentTime = 0; fin(); } };
    const conDatos = () => {
      if (isFinite(a.duration)) return fin();
      a.addEventListener("durationchange", medir);
      a.currentTime = 1e101;
    };
    a.addEventListener("error", fin, { once: true });
    if (a.readyState >= 1) conDatos(); else a.addEventListener("loadedmetadata", conDatos, { once: true });
  });
}

async function cargar(id) {
  const a = jugador();
  if (reproductor.id === id) return a;
  const url = await urlDe(id);
  if (!url) { deps.avisar("Esta grabación se quedó en el aparato donde la hiciste."); return null; }
  a.pause();
  reproductor.id = id;
  a.src = url;
  a.defaultPlaybackRate = a.playbackRate = velocidad;
  await prepararDuracion(a);
  return a;
}

export async function reproducir(id, desde = null) {
  if (rec && rec.audio.id === id) return;   // la que se está grabando todavía no se puede oír
  const a = await cargar(id);
  if (!a) return;
  if (desde !== null) a.currentTime = Math.max(0, desde);
  a.playbackRate = velocidad;
  reproductor.visible = true;
  try { await a.play(); } catch (e) { /* el navegador no dejó reproducir */ }
  pintarReproduccion();
}

function pausar() {
  if (reproductor.audio) reproductor.audio.pause();
}

function soltarAudios() {
  pausar();
  if (reproductor.audio) reproductor.audio.removeAttribute("src");
  reproductor.id = null;
  reproductor.visible = false;
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}

function pintarReproduccion() {
  const a = reproductor.audio, id = reproductor.id, sonando = !!a && !!id && !a.paused && !a.ended;
  const lista = $("edAudios");
  if (lista) for (const ficha of lista.querySelectorAll("[data-audio]")) {
    const esta = ficha.dataset.audio === id, audio = notaAbierta && (notaAbierta.audios || []).find(x => x.id === ficha.dataset.audio);
    const play = ficha.querySelector("[data-audio-play]"), barra = ficha.querySelector("[data-audio-barra]"), tiempo = ficha.querySelector("[data-audio-tiempo]");
    if (!audio || !play) continue;
    const t = esta && a ? a.currentTime : 0, total = esta && a && isFinite(a.duration) ? a.duration : audio.dur;
    play.setAttribute("aria-pressed", String(esta && sonando));
    play.setAttribute("aria-label", `${esta && sonando ? "Pausar" : "Escuchar"} ${ficha.dataset.nombre}`);
    ficha.classList.toggle("sonando", esta && sonando);
    if (barra && document.activeElement !== barra) { barra.max = String(Math.max(1, total)); barra.value = String(t); }
    if (tiempo && !(rec && rec.audio === audio)) tiempo.textContent = `${formatoTiempo(t)} / ${formatoTiempo(total)}`;
  }
  // La píldora de abajo: pausar sin bajar hasta la lista (sobre todo en el celular)
  const pildora = $("edSonando"), audio = id && notaAbierta && (notaAbierta.audios || []).find(x => x.id === id);
  if (pildora) {
    pildora.hidden = !audio || !reproductor.visible || (!!rec && rec.n === notaAbierta);
    if (!pildora.hidden) {
      const k = notaAbierta.audios.indexOf(audio), total = isFinite(a.duration) ? a.duration : audio.dur;
      const play = $("edSonandoPlay");
      play.setAttribute("aria-pressed", String(sonando));
      play.setAttribute("aria-label", sonando ? "Pausar" : "Seguir escuchando");
      $("edSonandoTiempo").textContent = `${formatoTiempo(a.currentTime)} / ${formatoTiempo(total)}`;
      $("edSonandoNombre").textContent = `Grabación ${k + 1}`;
    }
  }
  resaltar(sonando ? id : null, a ? a.currentTime : 0);
}

// ----- La lista de grabaciones del apunte -----
function ficha(a, i) {
  const nombre = `grabación ${i + 1}`;
  const vivo = !!rec && rec.audio === a;
  const fecha = new Date(a.creada || Date.now()).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const k = (a.marcas || []).length;
  const tr = transcripcion && transcripcion.audio === a ? transcripcion : null;
  const enTexto = (a.transcrito || 0) >= (a.dur || 0) - 1;   // ya se pasó toda a texto
  const pasar = !puedeTranscribir() || vivo || (enTexto && !tr) ? ""
    : tr ? `<button type="button" class="ed-audio-boton" data-audio-texto-parar="${esc(a.id)}">Parar</button>`
    : `<button type="button" class="ed-audio-boton" data-audio-texto="${esc(a.id)}">${a.transcrito > 0 ? "Seguir pasando a texto" : "Pasar a texto"}</button>`;
  const momentos = k ? `<details class="ed-audio-momentos"><summary>${k === 1 ? "1 renglón enlazado" : k + " renglones enlazados"}</summary><ol>${a.marcas.map(m =>
    `<li><button type="button" data-audio-ir="${esc(a.id)}" data-t="${m.t}"><span class="ed-audio-t">${formatoTiempo(m.t)}</span><span>${esc(m.texto)}</span></button></li>`).join("")}</ol></details>` : "";
  return `<article class="ed-audio${vivo ? " grabando" : ""}" data-audio="${esc(a.id)}" data-nombre="${nombre}">
    <button type="button" class="ed-audio-play" data-audio-play="${esc(a.id)}" aria-pressed="false" aria-label="Escuchar ${nombre}"${vivo ? " disabled" : ""}><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path class="ic-play" d="M8 5.5v13l11-6.5z"/><path class="ic-pausa" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
    <div class="ed-audio-cuerpo">
      <div class="ed-audio-cabeza"><b>Grabación ${i + 1}</b><span>${esc(fecha)}</span></div>
      <input type="range" class="ed-audio-barra" data-audio-barra="${esc(a.id)}" min="0" max="${Math.max(1, a.dur)}" step="0.1" value="0" aria-label="Momento de la ${nombre}"${vivo ? " disabled" : ""}>
      <div class="ed-audio-pie">
        <span class="ed-audio-tiempo" data-audio-tiempo>${vivo ? "Grabando…" : `0:00 / ${formatoTiempo(a.dur)}`}</span>
        <button type="button" class="ed-audio-boton" data-audio-vel aria-label="Velocidad: ${String(velocidad).replace(".", ",")}×">${String(velocidad).replace(".", ",")}×</button>
        <button type="button" class="ed-audio-boton" data-audio-bajar="${esc(a.id)}"${vivo ? " disabled" : ""}>Descargar</button>
        ${pasar}
        <button type="button" class="ed-audio-boton peligro" data-audio-quitar="${esc(a.id)}"${vivo ? " disabled" : ""}>Quitar</button>
      </div>
      ${tr ? `<p class="ed-audio-transcribe" data-audio-transcribe>${esc(progreso(tr))}</p>` : ""}
      ${momentos}
    </div>
  </article>`;
}

export function pintarAudios(n) {
  if (n && notaAbierta !== n) {
    notaAbierta = n;
    if (rec && rec.n !== n) detenerGrabacion();   // abriste otro apunte: la grabación del anterior se guarda
    if (transcripcion && transcripcion.n !== n) detenerTranscripcion();
  }
  const lista = $("edAudios");
  if (!lista) return;
  const audios = (n && n.audios) || [];
  lista.hidden = !audios.length;
  lista.innerHTML = audios.map(ficha).join("");
  pintarGrabando();
  pintarReproduccion();
  programarMarcas();
}

async function descargar(a, i) {
  const blob = await leerAudio(a.id).catch(() => null);
  if (!blob) return deps.avisar("Esta grabación se quedó en el aparato donde la hiciste.");
  const titulo = String((notaAbierta && notaAbierta.titulo) || "").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "Nota de voz";
  try {
    const r = await guardarArchivo(blob, `${titulo} - grabación ${i + 1}.${extensionDe(a.tipo)}`, a.tipo || blob.type);
    if (r.motivo === "sin-plugin") deps.avisar(SIN_PLUGIN);
  } catch (e) { console.error(e); deps.avisar("No se pudo guardar el audio."); }
}

// Las dos versiones de un apunte que se cambió en dos aparatos comparten la misma grabación: ¿otro apunte la usa?
const usaAudio = (n, id) => (n.audios || []).some(x => x.id === id);
const otraQueLaUsa = (id, menos) => ((deps.notas && deps.notas()) || []).find(n => n.id !== menos && usaAudio(n, id));

async function quitar(a, i) {
  const n = notaAbierta;
  if (!n || !(await deps.confirmar(`¿Quitar la grabación ${i + 1}?`, "El audio se borrará de este aparato. El texto del apunte se queda igual.", "Quitar grabación"))) return;
  if (transcripcion && transcripcion.audio === a) { detenerTranscripcion(); await transcripcion.motor.terminado; }
  if (reproductor.id === a.id) soltarAudios();
  n.audios = (n.audios || []).filter(x => x.id !== a.id);
  const otra = otraQueLaUsa(a.id, n.id);
  if (!otra) await borrarAudios(a.id).catch(() => {});
  else {   // la otra versión del apunte la sigue usando: ahora es suya (así se borra cuando se borre esa)
    const blob = await leerAudio(a.id).catch(() => null);
    if (blob) await guardarAudio(a.id, otra.id, blob).catch(() => {});
  }
  deps.cambiar();
  pintarAudios(n);
}

async function alTocar(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const n = notaAbierta, audios = (n && n.audios) || [];
  if (b.dataset.audioIr) return reproducir(b.dataset.audioIr, Math.max(0, Number(b.dataset.t) - ANTES));
  if (b.dataset.audioPlay) {
    const a = reproductor.audio;
    if (a && reproductor.id === b.dataset.audioPlay && !a.paused) return pausar();
    return reproducir(b.dataset.audioPlay, a && reproductor.id === b.dataset.audioPlay && !a.ended ? null : 0);
  }
  if (b.hasAttribute("data-audio-vel")) {
    velocidad = VELOCIDADES[(VELOCIDADES.indexOf(velocidad) + 1) % VELOCIDADES.length];
    if (reproductor.audio) reproductor.audio.defaultPlaybackRate = reproductor.audio.playbackRate = velocidad;
    const texto = String(velocidad).replace(".", ",") + "×";
    document.querySelectorAll("#edAudios [data-audio-vel]").forEach(v => { v.textContent = texto; v.setAttribute("aria-label", "Velocidad: " + texto); });
    return;
  }
  if (b.dataset.audioTextoParar) return detenerTranscripcion();
  const i = audios.findIndex(a => a.id === (b.dataset.audioBajar || b.dataset.audioQuitar || b.dataset.audioTexto));
  if (i < 0) return;
  if (b.dataset.audioTexto) return pasarATexto(audios[i], i);
  if (b.dataset.audioBajar) return descargar(audios[i], i);
  if (b.dataset.audioQuitar) return quitar(audios[i], i);
}

// ----- Pasar una grabación a texto (solo dentro del aparato: js/escucha.js) -----
// Cada párrafo queda enlazado al momento del audio en que se dijo, igual que lo que escribes al grabar.
const progreso = tr => `${tr.parando ? "Parando…" : "Pasando a texto…"} ${formatoTiempo(tr.hasta)} de ${formatoTiempo(tr.audio.dur)}`
  + (tr.ultima ? ` · «${tr.ultima.length > 70 ? "…" + tr.ultima.slice(-70) : tr.ultima}»` : "");

function pintarTranscripcion() {
  const tr = transcripcion, el = tr && document.querySelector(`#edAudios [data-audio="${CSS.escape(tr.audio.id)}"] [data-audio-transcribe]`);
  if (el) el.textContent = progreso(tr);
}

function detenerTranscripcion() {
  const tr = transcripcion;
  if (!tr || !tr.motor || tr.parando) return;
  tr.parando = true;
  tr.motor.detener();
  pintarTranscripcion();
}

async function pasarATexto(a, i) {
  const n = notaAbierta;
  if (!n || transcripcion || (rec && rec.audio === a)) return;
  if (!apartar("transcribir")) return deps.avisar("Primero detén el dictado.");
  let como = null, url = null;
  try {
    como = await comoEscuchar(deps, "transcribir");
    if (como && notaAbierta === n) url = await urlDe(a.id);
  } catch (e) { como = null; }
  if (!como || !url || notaAbierta !== n || transcripcion) {
    liberar("transcribir");
    if (como && !url && notaAbierta === n) deps.avisar("Esta grabación se quedó en el aparato donde la hiciste.");
    return;
  }
  const desde = a.transcrito > 0 && a.transcrito < a.dur - 1 ? a.transcrito : 0;
  const juntar = parrafos();
  const tr = { n, audio: a, hasta: desde, ultima: "", parando: false, motor: null, parrafos: 0, titulo: desde ? "" : `Grabación ${i + 1} en texto` };
  // Un párrafo listo va al final del apunte (solo si sigue abierto: si no, se vuelve a pasar la próxima vez)
  const poner = p => {
    if (!p || deps.actualizar() !== n || notaAbierta !== n || !window.ucoralRico || !$("editor").open) return;
    const texto = pulir(p.texto);
    a.marcas = [...(a.marcas || []), { t: p.t, texto: texto.slice(0, 200) }].sort((x, y) => x.t - y.t);
    a.transcrito = Math.max(a.transcrito || 0, p.fin);
    tr.parrafos++;
    window.ucoralRico.agregar(texto, { titulo: tr.titulo });   // guarda el apunte y vuelve a poner los puntos
    tr.titulo = "";
  };
  transcripcion = tr;
  tr.motor = escucharGrabacion({
    url, desde, lang: como.lang, preparar: prepararDuracion,
    alFrase: f => { tr.ultima = f.texto; poner(juntar.agregar(f)); pintarTranscripcion(); },
    alAvanzar: s => { tr.hasta = s; pintarTranscripcion(); }
  });
  if (notaAbierta === n) pintarAudios(n);
  const fin = await tr.motor.terminado;
  poner(juntar.cerrar());
  if (fin.completo) a.transcrito = a.dur;
  transcripcion = null;
  liberar("transcribir");
  await deps.guardar(n);
  if (notaAbierta === n) { pintarAudios(n); marcarRenglones(); }
  const cual = `la grabación ${i + 1}`;
  deps.avisar(fin.completo
    ? (tr.parrafos ? `Listo: ${cual} ya está en texto (${tr.parrafos === 1 ? "1 párrafo" : tr.parrafos + " párrafos"}). Toca el punto junto a un párrafo para oír ese momento.`
      : `No reconocí palabras en ${cual}.`)
    : fin.error === "service-not-allowed" ? "Falta el español en tu aparato. Toca «Pasar a texto» para bajarlo otra vez."
    : fin.error && !tr.parando ? `Se detuvo al pasar ${cual} a texto. Puedes seguir después desde donde se quedó.`
    : `Se pasó a texto hasta ${formatoTiempo(a.transcrito || 0)}. Toca «Seguir pasando a texto» cuando quieras.`, "", null, 6000);
}

// ----- Los puntos junto a cada renglón (una capa encima del texto: el texto no se toca) -----
function programarMarcas() {
  if (pendienteMarcas) return;
  pendienteMarcas = requestAnimationFrame(() => { pendienteMarcas = 0; marcarRenglones(); });
}

export function marcarRenglones() {
  const c = caja();
  if (!c) return;
  let capa = $("edMarcas");
  const n = notaAbierta, vivo = rec && rec.n === n ? rec : null;
  const audios = ((n && n.audios) || []).filter(a => (a.marcas || []).length && (!vivo || a !== vivo.audio));
  if (!audios.length && !vivo) {   // la mayoría de los apuntes: nada que marcar
    enlazados = [];
    c.classList.remove("con-audio");
    if (capa) { capa.hidden = true; capa.innerHTML = ""; }
    return;
  }
  if (!capa) {
    capa = document.createElement("div");
    capa.id = "edMarcas";
    capa.className = "rico-marcas";
    capa.addEventListener("click", alTocar);
    c.after(capa);
  }
  const bloques = c.hidden ? [] : bloquesDe(c);
  const textos = bloques.map(textoBloque);
  const enlaces = enlazarRenglones(textos, audios);
  if (vivo) bloques.forEach((b, i) => { if (vivo.marcadas.has(b) && textos[i]) enlaces[i] = { id: vivo.audio.id, t: vivo.marcadas.get(b), vivo: true }; });
  enlazados = bloques.map((b, i) => enlaces[i] && { b, texto: textos[i], ...enlaces[i] }).filter(Boolean);
  const hay = !!enlazados.length || !!vivo;
  c.classList.toggle("con-audio", hay);
  capa.hidden = !hay;
  if (!hay) { capa.innerHTML = ""; return; }
  capa.style.top = c.offsetTop + "px";
  capa.style.left = c.offsetLeft + "px";
  capa.style.width = c.offsetWidth + "px";
  capa.innerHTML = `<i class="rico-sonando" hidden></i>` + enlazados.map(e => e.vivo
    ? `<span class="rico-marca viva" style="top:${e.b.offsetTop}px" aria-hidden="true"></span>`
    : `<button type="button" class="rico-marca" tabindex="-1" style="top:${e.b.offsetTop}px" data-audio-ir="${esc(e.id)}" data-t="${e.t}" title="Escuchar desde ${formatoTiempo(e.t)}" aria-label="Escuchar desde ${formatoTiempo(e.t)}: ${esc(e.texto.slice(0, 60))}"></button>`).join("");
  pintarReproduccion();
}

// Mientras suena, el renglón que escribiste en ese momento se ilumina
function resaltar(id, t) {
  const capa = $("edMarcas"), banda = capa && capa.querySelector(".rico-sonando");
  if (!banda) return;
  let actual = null;
  if (id) for (const e of enlazados) if (e.id === id && !e.vivo && e.t <= t + 0.3 && (!actual || e.t >= actual.t)) actual = e;
  banda.hidden = !actual;
  capa.querySelectorAll(".rico-marca.activa").forEach(m => m.classList.remove("activa"));
  if (!actual) return;
  banda.style.top = actual.b.offsetTop + "px";
  banda.style.height = actual.b.offsetHeight + "px";
  const k = enlazados.indexOf(actual), marca = capa.querySelectorAll(".rico-marca")[k];
  if (marca) marca.classList.add("activa");
}

// ----- Copia de seguridad: las grabaciones viajan dentro del archivo, como texto (base64) -----
const aTexto = blob => new Promise((ok, mal) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => mal(f.error); f.readAsDataURL(blob); });

// Las grabaciones para el archivo de copia: [[id, audio como texto], …] (js/copia.js las escribe una por una)
export async function grabacionesParaCopia(notas) {
  const pares = [], vistas = new Set();
  for (const n of notas) for (const a of n.audios || []) {
    if (vistas.has(a.id)) continue;   // la comparten las dos versiones de un apunte: va una vez
    vistas.add(a.id);
    const blob = await leerAudio(a.id).catch(() => null);
    if (blob) pares.push([a.id, await aTexto(blob)]);
  }
  return pares;
}

export async function restaurarGrabaciones(grabaciones, notas) {
  if (!grabaciones || typeof grabaciones !== "object") return 0;
  const duenas = new Map();
  for (const n of notas) for (const a of n.audios || []) duenas.set(a.id, n.id);
  const ya = new Set((await audiosGuardados().catch(() => [])).map(x => x.id));
  let k = 0;
  for (const [id, texto] of Object.entries(grabaciones)) {
    const m = /^data:(audio\/[\w.+-]+(?:;[\w=.+-]+)*);base64,([A-Za-z0-9+/=]+)$/.exec(String(texto || ""));
    if (!m || !duenas.has(id) || ya.has(id)) continue;
    const binario = atob(m[2]), bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    await guardarAudio(id, duenas.get(id), new Blob([bytes], { type: m[1].split(";")[0] }));
    k++;
  }
  return k;
}

// Borra los audios de apuntes que ya no existen (los borraste para siempre aquí o en otro aparato),
// salvo los que otro apunte sigue usando (la otra versión de un apunte que se cambió en dos aparatos)
export async function limpiarGrabacionesSueltas(notas) {
  const existen = new Set(notas.map(n => n.id));
  const enUso = new Set(notas.flatMap(n => (n.audios || []).map(a => a.id)));
  const sueltas = (await audiosGuardados().catch(() => [])).filter(x => x.nota && !existen.has(x.nota) && !enUso.has(x.id)).map(x => x.id);
  if (sueltas.length) await borrarAudios(sueltas).catch(() => {});
  return sueltas.length;
}

// deps: { actualizar (la nota abierta), cambiar (guarda la nota abierta), guardar (guarda cualquier nota),
//         avisar (muestra un aviso), confirmar (pregunta sí o no), notas (todos los apuntes) }
export function iniciarGrabadora(d) {
  deps = d;
  const boton = $("edGrabar"), menu = document.querySelector('#menuNuevo [data-nuevo="voz"]');
  boton.hidden = !puedeGrabar();   // si el navegador no puede grabar, ni el botón ni «Nota de voz» aparecen
  if (menu) menu.hidden = !puedeGrabar();
  boton.addEventListener("click", () => { if (rec) return detenerGrabacion(); const n = deps.actualizar(); if (n) grabarEn(n); });
  $("edGrabandoParar").addEventListener("click", () => detenerGrabacion());
  $("edSonandoPlay").addEventListener("click", () => {
    const a = reproductor.audio;
    if (a && !a.paused) pausar(); else if (reproductor.id) reproducir(reproductor.id, a && a.ended ? 0 : null);
  });
  $("edSonandoCerrar").addEventListener("click", () => { pausar(); reproductor.visible = false; pintarReproduccion(); });
  $("edAudios").addEventListener("click", alTocar);
  $("edAudios").addEventListener("input", async e => {
    const barra = e.target.closest("[data-audio-barra]");
    if (!barra) return;
    const a = await cargar(barra.dataset.audioBarra);
    if (a) { a.currentTime = Number(barra.value); pintarReproduccion(); }
  });
  const c = caja();
  if (c) {
    c.addEventListener("input", alEscribir);
    new ResizeObserver(programarMarcas).observe(c);
  }
  $("edTexto").addEventListener("input", programarMarcas);   // el texto cambió desde fuera (dictado, plantilla)
  $("editor").addEventListener("close", () => { detenerTranscripcion(); soltarAudios(); if (rec) detenerGrabacion(); });
  // Si cambias de app o se apaga la pantalla, lo grabado hasta ahí queda guardado
  document.addEventListener("visibilitychange", () => { if (document.hidden && rec) guardarParcial(rec); });
  addEventListener("pagehide", () => { if (rec) guardarParcial(rec); });
}
