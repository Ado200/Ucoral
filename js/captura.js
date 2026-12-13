// Captura: compartir hacia Ucoral, fotos dentro de la nota (comprimidas) y dictado por voz.
// Las fotos viven dentro de la nota: viajan con tus apuntes, cifrados, al sincronizar.
import { escapar } from "./datos.js";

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

// Dictado: el navegador escucha y el texto se agrega al final de la nota (Chrome, Edge y Safari)
const Reconocer = window.SpeechRecognition || window.webkitSpeechRecognition;
let dictando = null;

function pintarDictado(activo) {
  const b = document.getElementById("edDictar");
  if (!b) return;
  b.setAttribute("aria-pressed", String(activo));
  b.textContent = activo ? "Escuchando… (toca para parar)" : "Dictar";
}

function detenerDictado() {
  const r = dictando;
  dictando = null;
  if (r) r.stop();
  pintarDictado(false);
}

function alternarDictado(n, deps) {
  if (dictando) return detenerDictado();
  const r = new Reconocer();
  r.lang = "es-MX";
  r.continuous = true;
  r.interimResults = false;
  r.onresult = e => {
    let nuevo = "";
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) nuevo += e.results[i][0].transcript;
    if (!nuevo.trim() || deps.actualizar() !== n) return;
    const caja = document.getElementById("edTexto"), base = caja.value;
    n.cuerpo = (base.trim() ? base.trimEnd() + " " : "") + nuevo.trim();
    caja.value = n.cuerpo;
    deps.cambiar();
  };
  r.onerror = e => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      deps.avisar("Ucoral necesita permiso para usar el micrófono.");
      detenerDictado();
    }
  };
  // El navegador corta tras un silencio: si sigues dictando, se vuelve a encender
  r.onend = () => { if (dictando === r) r.start(); };
  dictando = r;
  pintarDictado(true);
  r.start();
}

// deps: { actualizar (devuelve la nota abierta), cambiar (guarda), avisar (muestra un aviso), escanear (nota, número de foto) }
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
  dictar.hidden = !Reconocer; // si el navegador no puede dictar, el botón no aparece
  dictar.addEventListener("click", () => { const n = deps.actualizar(); if (n) alternarDictado(n, deps); });
  document.getElementById("editor").addEventListener("close", detenerDictado);
}
