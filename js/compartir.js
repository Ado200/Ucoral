// Compartir una nota por enlace de solo lectura, y exportarla a PDF.
// El servidor solo guarda texto cifrado: la llave va después del # del enlace, y el navegador no la manda a nadie.
import { SERVIDOR_COMPARTIR } from "./config.js";
import { escapar } from "./datos.js";
import { imagenCompleta, esImagenSegura } from "./trazos.js";
import { imprimirPagina, SIN_PDF } from "./guardar.js";

const enc = new TextEncoder(), dec = new TextDecoder();
const aTexto = bytes => { const u = new Uint8Array(bytes); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const deTexto = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const servidor = () => SERVIDOR_COMPARTIR.replace(/\/$/, "");
const llaveDe = (b64, usos) => crypto.subtle.importKey("raw", deTexto(b64), { name: "AES-GCM" }, false, usos);
const enlaceDe = c => `${new URL("ver.html", window.Capacitor?.isNativePlatform?.() ? "https://ado200.github.io/Ucoral/" : location.href).href}#${c.id}.${encodeURIComponent(c.llave)}`;
// Las fotos y las hojas a mano (como SVG) van como imágenes
export const imagenesDe = n => [...(n.fotos || []), ...(n.hojas || []).map(imagenCompleta)].filter(esImagenSegura);
const contenidoDe = (n, materia) => ({ titulo: n.titulo, cuerpo: n.cuerpo, items: n.items.map(i => ({ texto: i.texto, hecho: i.hecho })), fotos: imagenesDe(n), fecha: n.fecha, materia });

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
  const r = await fetch(`${servidor()}/s`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(await cifrar(clave, contenidoDe(n, materia))) });
  if (!r.ok) throw new Error("servidor");
  const { id, token } = await r.json();
  return { id, token, llave: aTexto(await crypto.subtle.exportKey("raw", clave)), creada: Date.now() };
}
async function actualizarCopia(c, n, materia) {
  const clave = await llaveDe(c.llave, ["encrypt"]);
  const r = await fetch(`${servidor()}/s/${c.id}`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.token}` }, body: JSON.stringify(await cifrar(clave, contenidoDe(n, materia))) });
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

export function pintarCompartir(n, mostrar = false) {
  const caja = panel();
  if (!caja || !dep) return;
  const c = n && n.compartido;
  caja.hidden = !mostrar;
  caja.innerHTML = c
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

// deps: actualizar (la nota abierta), cambiar (guarda), avisar (muestra un aviso), materiaDe (nombre de la materia)
export function iniciarCompartir(deps) {
  dep = deps;
  document.getElementById("edCompartir").addEventListener("click", () => {
    const n = dep.actualizar();
    if (n) pintarCompartir(n, panel().hidden);
  });
  document.getElementById("edPdf").addEventListener("click", async () => {
    const n = dep.actualizar();
    if (!n) return;
    try { if (!(await imprimirNota(n, dep.materiaDe(n))).ok) dep.avisar(SIN_PDF); }
    catch (e) { console.error(e); dep.avisar("No se pudo abrir la ventana de imprimir."); }
  });
  panel().addEventListener("click", async e => {
    const accion = e.target.closest("[data-compartir]")?.dataset.compartir, n = dep.actualizar();
    if (!accion || !n) return;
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
