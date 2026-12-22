// Captura: compartir hacia Ucoral, fotos dentro de la nota (comprimidas) y dictado por voz.
// Las fotos viven dentro de la nota: viajan con tus apuntes, cifrados, al sincronizar.
import { escapar } from "./datos.js";
import { puedeDictar, puedeEnAparato, comoEscuchar, reconocedor, quienRecibe, servicioAceptado, aceptarServicio, apartar, liberar, quienOcupa, seguirTexto } from "./escucha.js";
import { enApp } from "./guardar.js";
import { conocerTelefono } from "./dictado-app.js";

// Lo que llega desde «Compartir» de otra app (share_target en manifest.webmanifest)
export function leerCompartido() {
  const p = new URLSearchParams(location.search);
  const titulo = (p.get("title") || "").trim(), texto = (p.get("text") || "").trim(), url = (p.get("url") || "").trim();
  if (!titulo && !texto && !url) return null;
  history.replaceState(null, "", location.pathname);
  const cuerpo = [texto, url && !texto.includes(url) ? url : ""].filter(Boolean).join("\n");
  return { titulo: titulo.slice(0, 200), cuerpo };
}

// Se achica a 1280 px y se guarda como JPEG: unos 150 a 250 KB en lugar de varios MB
function comprimir(archivo) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(archivo), img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * escala);
      c.height = Math.round(img.height * escala);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error("no es una imagen")); };
    img.src = url;
  });
}

// Miniaturas de las fotos de la nota abierta en el editor
export function pintarFotos(n) {
  const caja = document.getElementById("edFotos");
  if (!caja) return;
  const fotos = (n && n.fotos) || [];
  caja.hidden = !fotos.length;
  caja.innerHTML = fotos.map((src, i) => `<figure class="ed-foto"><img src="${escapar(src)}" alt="Foto ${i + 1} de la nota"><button type="button" class="ed-foto-quitar" data-foto-quitar="${i}" aria-label="Quitar foto ${i + 1}">×</button><button type="button" class="ed-foto-escanear" data-foto-escanear="${i}" aria-label="Escanear la foto ${i + 1} (recortarla o sacar su texto)" title="Escanear"><svg class="ic" aria-hidden="true"><use href="#i-escaner"/></svg></button></figure>`).join("");
}

// Dictado: lo que dices se agrega al final de la nota. Dentro del aparato si el navegador sabe (js/escucha.js);
// si no, con el servicio de voz del navegador (o del teléfono, en la app de Android), pero solo después de preguntarte una vez.
let dictando = null, cerrando = null, preparando = false, bajando = false;

const ERRORES = {
  "not-allowed": "Ucoral necesita permiso para usar el micrófono.",
  "audio-capture": "No encontré un micrófono en este aparato.",
  "network": "Sin internet este navegador no puede dictar.",
  "language-not-supported": "Tu navegador no sabe dictar en español."
};
const ERRORES_APP = {
  "audio-capture": "No pude usar el micrófono. Quizá lo está usando otra app: ciérrala e inténtalo otra vez.",
  "network": "Sin internet, el servicio de voz de tu teléfono no puede dictar.",
  "language-not-supported": "El servicio de voz de tu teléfono no sabe dictar en español.",
  "servicio-sin-permiso": "El servicio de voz de tu teléfono no tiene permiso para usar el micrófono. Dáselo en los ajustes del teléfono.",
  "silencio": "Dejé de escuchar porque no oí nada. Toca «Dictar» para seguir.",
  "pausa": "Dejé de escuchar al salir de Ucoral. Toca «Dictar» para seguir."
};

function pintarDictado() {
  const b = document.getElementById("edDictar");
  if (!b) return;
  b.setAttribute("aria-pressed", String(!!dictando));
  b.disabled = bajando;
  b.textContent = dictando ? (dictando.local ? "Escuchando en tu aparato… (toca para parar)" : "Escuchando… (toca para parar)")
    : bajando ? "Bajando el español…" : "Dictar";
  // En el celular el botón crece y «toca para parar» quedaba fuera de la fila
  if (dictando) b.scrollIntoView({ block: "nearest", inline: "center" });
}

function detenerDictado() {
  const d = dictando;
  dictando = null;
  if (d) cerrando = d;   // la última frase llega un momento después de parar
  if (d) { try { d.r.stop(); } catch (e) { /* ya estaba parado */ } }
  liberar("dictado");
  pintarDictado();
}

// Se ve al momento en el editor y no le quita el formato a lo que ya escribiste
function agregarDictado(dicho) {
  const caja = document.getElementById("edTexto"), base = caja.value, texto = seguirTexto(base, dicho);
  if (window.ucoralRico && window.ucoralRico.seguir) return window.ucoralRico.seguir(texto);
  caja.value = (base.trim() ? base.trimEnd() + " " : "") + texto;
  caja.dispatchEvent(new Event("input", { bubbles: true }));
}

function empezarDictado(n, deps, { lang, local }) {
  const r = reconocedor({ lang, local });
  const d = { r, local, reinicios: [] };
  r.onresult = e => {
    let nuevo = "";
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) nuevo += e.results[i][0].transcript;
    if ((dictando !== d && cerrando !== d) || !nuevo.trim() || deps.actualizar() !== n) return;
    agregarDictado(nuevo.trim());
  };
  r.onerror = e => {
    if (dictando !== d || e.error === "no-speech" || e.error === "aborted") return;
    const texto = e.error === "service-not-allowed"
      ? (local ? "Falta el español en tu aparato. Toca «Dictar» para bajarlo otra vez." : "Tu navegador no dejó usar su servicio de voz.")
      : (enApp() && ERRORES_APP[e.error]) || ERRORES[e.error] || "El dictado se detuvo. Toca «Dictar» para seguir.";
    detenerDictado();
    deps.avisar(texto);
  };
  // El navegador corta tras un silencio: si sigues dictando, se vuelve a encender (pero no en un ciclo sin fin)
  r.onend = () => {
    if (cerrando === d) cerrando = null;
    if (dictando !== d) return;
    const t = Date.now();
    d.reinicios = d.reinicios.filter(x => t - x < 10000).concat(t);
    if (d.reinicios.length > 5) { detenerDictado(); return deps.avisar("El dictado se detuvo. Toca «Dictar» para seguir."); }
    try { r.start(); } catch (err) { detenerDictado(); }
  };
  dictando = d;
  pintarDictado();
  try { r.start(); } catch (err) { detenerDictado(); deps.avisar("No pude empezar a dictar. Inténtalo otra vez."); }
}

async function alternarDictado(n, deps) {
  if (dictando) return detenerDictado();
  if (preparando || bajando) return;
  if (!apartar("dictado")) return deps.avisar(quienOcupa() === "grabar" ? "Primero detén la grabación: tu teléfono usa el micrófono para una cosa a la vez."
    : "Espera a que termine de pasar la grabación a texto.");
  preparando = true;
  let como = null;
  try { como = await comoEscuchar({ ...deps, alBajar: b => { bajando = b; pintarDictado(); } }, "dictar"); }
  finally { preparando = false; }
  if (!como || deps.actualizar() !== n || !document.getElementById("editor").open) { liberar("dictado"); return pintarDictado(); }
  empezarDictado(n, deps, como);
}

// Ajustes › Dictado: cómo dicta este navegador (o este teléfono) y, si hace falta, el permiso de usar su servicio de voz
export function pintarAjusteDictado() {
  const sec = document.getElementById("ajDictado");
  if (!sec) return;
  sec.hidden = !puedeDictar();
  if (sec.hidden) return;
  const quien = quienRecibe(), de = quien ? ` (de ${quien})` : "", casilla = document.getElementById("ajDictadoServicio");
  if (enApp()) document.getElementById("ajDictadoQuien").textContent = "Dejar que mi teléfono pase mi voz a texto en su servicio";
  document.getElementById("ajDictadoTexto").textContent = enApp()
    ? (puedeEnAparato() ? "Tu teléfono pasa tu voz a texto aquí mismo: no sale de tu aparato y funciona sin internet. La primera vez baja el español."
      : `Tu teléfono no puede pasar tu voz a texto aquí mismo (hace falta Android 13 o más nuevo): la manda a su servicio de voz${de}. Ucoral te pregunta antes de usarlo.`)
    : puedeEnAparato()
    ? "Tu navegador pasa tu voz a texto aquí mismo: no sale de tu aparato y funciona sin internet. La primera vez baja el español (unos 60 MB)."
    : `Este navegador no puede pasar tu voz a texto dentro de tu aparato: la manda a su servicio de voz${de}. Ucoral te pregunta antes de usarlo.`;
  casilla.checked = servicioAceptado();
  casilla.closest("label").hidden = puedeEnAparato() && !casilla.checked;
}

// deps: { actualizar (devuelve la nota abierta), cambiar (guarda), avisar (muestra un aviso), confirmar (pregunta sí o no),
//         escanear (nota, número de foto) }
export function iniciarCaptura(deps) {
  const archivo = document.getElementById("edArchivoFoto");
  document.getElementById("edFoto").addEventListener("click", () => archivo.click());
  archivo.addEventListener("change", async () => {
    const n = deps.actualizar(), elegidas = [...archivo.files];
    archivo.value = "";
    if (!n || !elegidas.length) return;
    const fotos = (await Promise.all(elegidas.map(f => comprimir(f).catch(() => null)))).filter(Boolean);
    if (!fotos.length) return deps.avisar("No pude leer esa foto. Prueba con otra.");
    if (deps.actualizar() !== n) return; // cerraste la nota mientras se procesaba
    n.fotos = [...(n.fotos || []), ...fotos];
    pintarFotos(n);
    deps.cambiar();
  });
  document.getElementById("edFotos").addEventListener("click", e => {
    const esc = e.target.closest("[data-foto-escanear]"), n = deps.actualizar();
    if (esc && n && deps.escanear) return deps.escanear(n, Number(esc.dataset.fotoEscanear));
    const b = e.target.closest("[data-foto-quitar]");
    if (!b || !n) return;
    n.fotos.splice(Number(b.dataset.fotoQuitar), 1);
    pintarFotos(n);
    deps.cambiar();
  });
  const dictar = document.getElementById("edDictar");
  dictar.hidden = !puedeDictar(); // si el navegador no puede dictar, el botón no aparece
  dictar.addEventListener("click", () => { const n = deps.actualizar(); if (n) alternarDictado(n, deps); });
  document.getElementById("editor").addEventListener("close", detenerDictado);
  const casilla = document.getElementById("ajDictadoServicio");
  if (casilla) casilla.addEventListener("change", () => { aceptarServicio(casilla.checked); pintarAjusteDictado(); });
  pintarAjusteDictado();
  // En la app de Android, si se puede dictar lo dice el teléfono (contesta un momento después de abrir)
  if (enApp()) conocerTelefono().then(() => { dictar.hidden = !puedeDictar(); pintarAjusteDictado(); });
}
