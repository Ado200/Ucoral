// Compartir una nota y exportarla a PDF.
// - Con clave, sin servidor (js/con-clave.js): la nota va cifrada dentro del enlace (o de un archivo .ucoral) y solo se
//   abre con la clave, que pasas tú por otro lado. Funciona siempre, sin nada que configurar.
// - Con tu servidor (si lo conectaste): un enlace que se puede actualizar o quitar. El servidor solo guarda texto cifrado:
//   la llave va después del # del enlace, y el navegador no la manda a nadie.
import { SERVIDOR_COMPARTIR } from "./config.js";
import { escapar } from "./datos.js";
import { imagenCompleta, esImagenSegura } from "./trazos.js";
import { imprimirPagina, guardarArchivo, enApp, SIN_PDF, SIN_PLUGIN } from "./guardar.js";
import { claveValida, sugerirClave, prepararClave, contenidoDe, enlaceParaCompartir, sellar, archivoDe } from "./con-clave.js";
import { nombreDeArchivo } from "./exportar.js";

const enc = new TextEncoder(), dec = new TextDecoder();
const aTexto = bytes => { const u = new Uint8Array(bytes); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const deTexto = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const servidor = () => SERVIDOR_COMPARTIR.replace(/\/$/, "");
const llaveDe = (b64, usos) => crypto.subtle.importKey("raw", deTexto(b64), { name: "AES-GCM" }, false, usos);
// La página que abre las notas compartidas (en la app de Android, la de internet)
const paginaVer = () => new URL("ver.html", enApp() ? "https://ado200.github.io/Ucoral/" : location.href).href;
const enlaceDe = c => `${paginaVer()}#${c.id}.${encodeURIComponent(c.llave)}`;
// Las fotos y las hojas a mano (como SVG) van como imágenes
export const imagenesDe = n => [...(n.fotos || []), ...(n.hojas || []).map(imagenCompleta)].filter(esImagenSegura);
const contenidoServidor = (n, materia) => ({ titulo: n.titulo, cuerpo: n.cuerpo, items: n.items.map(i => ({ texto: i.texto, hecho: i.hecho })), fotos: imagenesDe(n), fecha: n.fecha, materia });

async function cifrar(clave, objeto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, enc.encode(JSON.stringify(objeto)));
  return { iv: aTexto(iv), datos: aTexto(datos) };
}
async function descifrar(clave, { iv, datos }) {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: deTexto(iv) }, clave, deTexto(datos))));
}

// Crea la copia con una llave nueva. Devuelve lo que la nota guarda para actualizarla o quitarla.
async function crearEnlace(n, materia) {
  if (!servidor()) throw new Error("sin-servidor");
  const clave = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const r = await fetch(`${servidor()}/s`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(await cifrar(clave, contenidoServidor(n, materia))) });
  if (!r.ok) throw new Error("servidor");
  const { id, token } = await r.json();
  return { id, token, llave: aTexto(await crypto.subtle.exportKey("raw", clave)), creada: Date.now() };
}
async function actualizarCopia(c, n, materia) {
  const clave = await llaveDe(c.llave, ["encrypt"]);
  const r = await fetch(`${servidor()}/s/${c.id}`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.token}` }, body: JSON.stringify(await cifrar(clave, contenidoServidor(n, materia))) });
  if (!r.ok) throw new Error("servidor");
}
async function revocarCopia(c) {
  const r = await fetch(`${servidor()}/s/${c.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${c.token}` } });
  if (!r.ok) throw new Error("servidor");
}

// Lo que ve quien abre el enlace (ver.html): la nota descifrada con la llave que viene después del #
export async function abrirEnlace(fragmento) {
  const [id, llave] = fragmento.split(".");
  if (!id || !llave || !servidor()) throw new Error("enlace");
  const r = await fetch(`${servidor()}/s/${id}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("servidor");
  return descifrar(await llaveDe(decodeURIComponent(llave), ["decrypt"]), await r.json());
}

// Exportar a PDF: llena una hoja para imprimir y abre el diálogo del navegador («Guardar como PDF»; en la app, el de Android)
export async function imprimirNota(n, materia) {
  const caja = document.getElementById("imprimible");
  const pie = [materia, n.fecha ? new Date(n.fecha).toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" }) : ""].filter(Boolean).join(" · ");
  const items = (n.items || []).filter(i => i.texto.trim());
  caja.innerHTML = `<h1>${escapar(n.titulo || "Apunte")}</h1>
    ${pie ? `<p class="pie">${escapar(pie)}</p>` : ""}
    ${n.cuerpo.trim() ? `<p class="texto">${escapar(n.cuerpo)}</p>` : ""}
    ${items.length ? `<ul>${items.map(i => `<li>${i.hecho ? "☑" : "☐"} ${escapar(i.texto)}</li>`).join("")}</ul>` : ""}
    ${imagenesDe(n).map(f => `<img src="${escapar(f)}" alt="">`).join("")}
    <p class="pie">Ucoral · ${new Date().toLocaleDateString("es-MX")}</p>`;
  await Promise.all([...caja.querySelectorAll("img")].map(i => i.decode().catch(() => {})));
  return imprimirPagina(n.titulo || "Apunte");
}

// Panel «Compartir» del editor
let dep = null;
const panel = () => document.getElementById("edEnlace");

// ---------- Con clave, sin servidor ----------
// La clave sugerida se queda mientras no cierres Ucoral (volver a abrir el panel no la cambia).
// Lo lento (sacar la llave de la clave) se hace al abrir el panel y al cambiar la clave; el enlace sale al momento.
const claves = new Map();
let cc = null;   // { id, clave, preparada (promesa), enlace, sinImagenes, firma, listo, error }
const AVISO_CLAVE = "Pásale la clave por otro lado: en persona, por llamada o en otro chat. Si cambias la nota, vuelve a compartirla.";

function estadoClave(n) {
  if (!cc || cc.id !== n.id) {
    if (!claves.has(n.id)) claves.set(n.id, sugerirClave());
    cc = { id: n.id, clave: claves.get(n.id) };
  }
  return cc;
}
function textoEstado(e) {
  if (!claveValida(e.clave)) return ["La clave necesita al menos 6 letras o números.", "mal"];
  if (e.error) return ["No pude preparar el enlace. Inténtalo otra vez.", "mal"];
  if (!e.listo) return ["Preparando el enlace…", ""];
  if (!e.enlace) return ["Esta nota es muy larga para un enlace: toca «Guardar archivo» y mándale el archivo junto con la clave.", "aviso"];
  if (e.sinImagenes) return [`El enlace lleva el texto; ${e.sinImagenes === 1 ? "la foto u hoja a mano no cabe" : `las ${e.sinImagenes} fotos y hojas a mano no caben`}. Para mandarlas, toca «Guardar archivo». ${AVISO_CLAVE}`, "aviso"];
  return [AVISO_CLAVE, ""];
}
// Pinta lo que cambia (el enlace, los botones y el aviso) sin tocar el campo de la clave mientras escribes
function pintarClave() {
  const caja = panel(), e = cc;
  if (!caja || !e) return;
  const campo = caja.querySelector("#ccEnlace"), estado = caja.querySelector("#ccEstado");
  if (!campo || !estado) return;
  const listo = e.listo && claveValida(e.clave) && !e.error;
  campo.value = listo && e.enlace ? e.enlace : "";
  campo.placeholder = !claveValida(e.clave) ? "Escribe una clave" : !listo ? "Preparando el enlace…" : "No cabe en un enlace";
  caja.querySelectorAll("[data-compartir='clave-copiar'], [data-compartir='clave-enviar']").forEach(b => { b.disabled = !(listo && e.enlace); });
  caja.querySelector("[data-compartir='clave-archivo']").disabled = !listo;
  const [texto, tono] = textoEstado(e);
  estado.textContent = texto;
  estado.dataset.tono = tono;
}
async function prepararEnlace(n) {
  const e = estadoClave(n), clave = e.clave;
  e.listo = false; e.error = false; e.enlace = null;
  pintarClave();
  if (!claveValida(clave)) return;
  try {
    if (!e.preparada || e.claveDe !== clave) { e.claveDe = clave; e.preparada = prepararClave(clave); }
    const preparada = await e.preparada;
    const contenido = contenidoDe(n, dep.materiaDe(n));
    const r = await enlaceParaCompartir(contenido, preparada, paginaVer());
    if (cc !== e || e.clave !== clave) return;   // mientras tanto cambiaste la clave o la nota
    Object.assign(e, { enlace: r.enlace, sinImagenes: r.sinImagenes, firma: JSON.stringify(contenido), listo: true });
  } catch (err) {
    console.error(err);
    if (cc === e && e.clave === clave) { e.error = true; e.preparada = null; }
  }
  if (cc === e) pintarClave();
}
// Antes de copiar o mandar: si la nota cambió desde que se hizo el enlace, se hace otra vez (es rápido)
async function enlaceAlDia(n) {
  const e = estadoClave(n);
  if (!e.listo || e.firma !== JSON.stringify(contenidoDe(n, dep.materiaDe(n)))) await prepararEnlace(n);
  return cc === e && e.listo ? e : null;
}

function htmlClave(n) {
  const e = estadoClave(n);
  return `<div class="cc">
      <p class="ed-enlace-texto">Comparte una copia de esta nota. Va cifrada dentro del enlace, sin pasar por ningún servidor, y solo se abre con la clave.</p>
      <label class="cc-clave" for="ccClave">Clave</label>
      <input id="ccClave" class="ed-enlace-campo cc-campo" value="${escapar(e.clave)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">
      <input id="ccEnlace" class="ed-enlace-campo" readonly aria-label="Enlace con clave">
      <div class="ed-captura">
        <button class="boton suave" type="button" data-compartir="clave-copiar">Copiar enlace</button>
        ${typeof navigator.share === "function" ? '<button class="boton suave" type="button" data-compartir="clave-enviar">Compartir…</button>' : ""}
        <button class="boton suave" type="button" data-compartir="clave-archivo">Guardar archivo</button>
      </div>
      <p id="ccEstado" class="cc-estado" role="status" aria-live="polite"></p>
    </div>`;
}

// ---------- Con tu servidor ----------
function htmlServidor(n) {
  const c = n && n.compartido;
  return c
    ? `<p class="ed-enlace-texto">Quien tenga este enlace puede leer la nota, pero no cambiarla. Los cambios llegan cuando tocas «Actualizar copia».</p>
       <input class="ed-enlace-campo" readonly value="${enlaceDe(c)}" aria-label="Enlace de solo lectura">
       <div class="ed-captura">
         <button class="boton suave" type="button" data-compartir="copiar">Copiar enlace</button>
         <button class="boton suave" type="button" data-compartir="actualizar">Actualizar copia</button>
         <button class="boton peligro-suave" type="button" data-compartir="quitar">Quitar enlace</button>
       </div>`
    : `<p class="ed-enlace-texto">Quien tenga el enlace podrá leer esta nota, pero no cambiarla.</p>
       <div class="ed-captura"><button class="boton suave" type="button" data-compartir="crear">Crear enlace</button></div>`;
}

export function pintarCompartir(n, mostrar = false) {
  const caja = panel();
  if (!caja || !dep) return;
  caja.hidden = !mostrar;
  if (!n) { caja.innerHTML = ""; return; }
  // Sin servidor solo va «con clave»; con servidor, también el enlace que se actualiza (o el que ya tenía la nota)
  const conServidor = !!servidor() || !!n.compartido;
  caja.innerHTML = htmlClave(n) + (conServidor ? `<div class="cc-servidor"><h4 class="cc-titulo">Enlace que se actualiza (con tu servidor)</h4>${htmlServidor(n)}</div>` : "");
  if (!mostrar) return;
  pintarClave();
  if (!cc.listo || cc.firma !== JSON.stringify(contenidoDe(n, dep.materiaDe(n)))) prepararEnlace(n);
}

async function accionClave(accion, n) {
  if (accion === "clave-copiar" || accion === "clave-enviar") {
    const e = await enlaceAlDia(n);
    if (!e || !e.enlace) return;
    if (accion === "clave-enviar") {
      try { await navigator.share({ title: n.titulo || "Nota de Ucoral", text: `Te comparto «${n.titulo || "una nota"}» de Ucoral. La clave te la paso aparte.`, url: e.enlace }); }
      catch (err) { if (err.name !== "AbortError") dep.avisar("No se pudo abrir «Compartir». Copia el enlace y pégalo en tu chat."); }
      return;
    }
    try { await navigator.clipboard.writeText(e.enlace); dep.avisar("Enlace copiado. Pásale la clave por otro lado."); }
    catch (err) { const campo = document.getElementById("ccEnlace"); campo?.focus(); campo?.select(); dep.avisar("No pude copiarlo solo: el enlace quedó marcado, cópialo tú."); }
    return;
  }
  // El archivo lleva todo (fotos y hojas a mano incluidas) y se abre en la misma página que los enlaces
  const e = estadoClave(n);
  if (!claveValida(e.clave)) return;
  if (!e.preparada) { e.claveDe = e.clave; e.preparada = prepararClave(e.clave); }
  const bytes = await sellar(contenidoDe(n, dep.materiaDe(n)), await e.preparada);
  const r = await guardarArchivo(new Blob([archivoDe(bytes, paginaVer())], { type: "application/octet-stream" }), nombreDeArchivo(n.titulo || "Nota", "ucoral"), "application/octet-stream");
  if (r.guardado) dep.avisar("Archivo guardado. Mándaselo junto con la clave: lo abre en " + paginaVer().replace(/^https?:\/\//, "") + " con «Abrir un archivo».", null, null, 9000);
  else if (r.motivo === "sin-plugin") dep.avisar(SIN_PLUGIN);
}

// deps: actualizar (la nota abierta), cambiar (guarda), avisar (muestra un aviso), materiaDe (nombre de la materia)
export function iniciarCompartir(deps) {
  dep = deps;
  document.getElementById("edCompartir").addEventListener("click", () => {
    const n = dep.actualizar();
    if (!n) return;
    const abrir = panel().hidden;
    pintarCompartir(n, abrir);
    // El panel queda abajo de los botones: se trae a la vista para que se vea qué pasó
    if (abrir) panel().scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  document.getElementById("edPdf").addEventListener("click", async () => {
    const n = dep.actualizar();
    if (!n) return;
    try { if (!(await imprimirNota(n, dep.materiaDe(n))).ok) dep.avisar(SIN_PDF); }
    catch (e) { console.error(e); dep.avisar("No se pudo abrir la ventana de imprimir."); }
  });
  // Cambiar la clave: el enlace se vuelve a hacer cuando dejas de escribir
  let espera = null;
  panel().addEventListener("input", e => {
    if (e.target.id !== "ccClave") return;
    const n = dep.actualizar();
    if (!n) return;
    const est = estadoClave(n);
    est.clave = e.target.value;
    claves.set(n.id, est.clave);
    est.listo = false;
    pintarClave();
    clearTimeout(espera);
    espera = setTimeout(() => { if (cc === est && dep.actualizar() === n) prepararEnlace(n); }, 400);
  });
  panel().addEventListener("click", async e => {
    const accion = e.target.closest("[data-compartir]")?.dataset.compartir, n = dep.actualizar();
    if (!accion || !n) return;
    if (accion.startsWith("clave-")) {
      try { await accionClave(accion, n); }
      catch (err) { console.error(err); dep.avisar(err.message === "grande" ? "Esta nota es demasiado grande para compartirla." : "No pude hacerlo. Inténtalo otra vez."); }
      return;
    }
    const materia = dep.materiaDe(n);
    try {
      if (accion === "copiar") { await navigator.clipboard.writeText(enlaceDe(n.compartido)); return dep.avisar("Enlace copiado."); }
      if (accion === "actualizar") { await actualizarCopia(n.compartido, n, materia); return dep.avisar("Copia actualizada."); }
      if (accion === "crear") n.compartido = await crearEnlace(n, materia);
      if (accion === "quitar") { await revocarCopia(n.compartido); delete n.compartido; }
      if (dep.actualizar() === n) { dep.cambiar(); pintarCompartir(n, true); }
    } catch (err) {
      dep.avisar(err.message === "sin-servidor" ? "Para compartir hay que conectar el servidor (ver el README)." : "No pude hacerlo. Revisa tu conexión e inténtalo otra vez.");
    }
  });
}
