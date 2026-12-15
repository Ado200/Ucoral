// Abrir una nota compartida (ver.html), para leerla:
// - #nota=… (con clave, sin servidor): pide la clave y la abre aquí mismo. Nada sale del navegador.
// - #<id>.<llave> (con el servidor de quien la compartió): la trae del servidor y la abre con la llave del enlace.
// - Sin nada: «Abrir un archivo» (.ucoral) que te mandaron, con su clave.
// «Guardar en mis apuntes» la pasa a tu Ucoral de este navegador (la recibe js/app.js con ?recibir).
import { abrirEnlace } from "./compartir.js";
import { abrir, bytesDeEnlace, bytesDeArchivo, limpiarRecibido } from "./con-clave.js";
import { htmlDeNota } from "./exportar.js";
import { escapar } from "./datos.js";
import { Almacen } from "./almacen.js";

const caja = document.getElementById("nota");
const mostrar = html => { caja.innerHTML = html; };

const ERRORES = {
  clave: "Esa clave no abre la nota. Revísala con quien te la mandó (no importan las mayúsculas, los espacios ni los guiones).",
  incompleto: "El enlace llegó incompleto: algunas apps cortan los enlaces largos. Pídele que te mande el archivo de la nota.",
  version: "Esta nota viene de una versión más nueva de Ucoral. Recarga la página e inténtalo otra vez.",
  grande: "Esta nota es demasiado grande para abrirla aquí.",
  navegador: "Tu navegador es muy viejo para abrir esta nota. Ábrela en Chrome, Edge, Firefox o Safari actualizados.",
  danado: "Esta nota está dañada. Pídele que te la mande otra vez."
};
const error = (motivo, deArchivo) => deArchivo && motivo === "incompleto" ? "El archivo llegó incompleto. Pídele que te lo mande otra vez." : ERRORES[motivo] || ERRORES.danado;

function pintarNota(n) {
  const d = htmlDeNota(n);
  document.title = `${d.titulo} · Ucoral`;
  const pie = [n.materia, d.datos].filter(Boolean).join(" · ");
  const faltan = n.sinImagenes === 1 ? "1 foto u hoja a mano que no cabe" : `${n.sinImagenes} fotos y hojas a mano que no caben`;
  mostrar(`<h1>${escapar(d.titulo)}</h1>
    ${pie ? `<p class="pie">${escapar(pie)}</p>` : ""}
    <div class="ver-cuerpo">${d.html}</div>
    ${n.sinImagenes ? `<p class="ver-aviso">Esta nota trae ${faltan} en un enlace. Si las necesitas, pídele el archivo de la nota.</p>` : ""}
    <div class="ver-acciones"><button class="boton" type="button" id="verGuardar">Guardar en mis apuntes</button></div>
    <p id="verEstado" class="ver-estado" role="status" aria-live="polite"></p>`);
  document.getElementById("verGuardar").addEventListener("click", async () => {
    try {
      await Almacen.guardar("meta", { id: "recibida", nota: n, hora: Date.now() });
      location.href = new URL("./?recibir=1", location.href).href;
    } catch (e) {
      console.error(e);
      document.getElementById("verEstado").textContent = "No pude pasarla a tus apuntes en este navegador.";
    }
  });
}

// Pide la clave. Antes revisa lo que no depende de ella (un enlace cortado se avisa sin hacerte escribir nada).
async function pedirClave(bytes, deArchivo = false) {
  try { await abrir(bytes, ""); }
  catch (e) {
    if (e.message !== "clave") return mostrar(`<h1>No pude abrir la nota</h1><p>${escapar(error(e.message, deArchivo))}</p>`);
  }
  document.title = "Nota compartida · Ucoral";
  mostrar(`<h1>Te compartieron una nota</h1>
    <p>Está cifrada: escribe la clave que te dio quien te la mandó.</p>
    <form id="verForma" class="ver-forma">
      <label class="campo">Clave<input id="verClave" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"></label>
      <button class="boton" type="submit">Abrir</button>
    </form>
    <p id="verEstado" class="ver-estado" role="status" aria-live="polite"></p>`);
  const forma = document.getElementById("verForma"), campo = document.getElementById("verClave"), estado = document.getElementById("verEstado");
  campo.focus();
  forma.addEventListener("submit", async e => {
    e.preventDefault();
    if (!campo.value.trim()) { estado.textContent = "Escribe la clave."; return campo.focus(); }
    const boton = forma.querySelector("button");
    boton.disabled = true;
    estado.dataset.tono = "";
    estado.textContent = "Abriendo…";
    try { pintarNota(await abrir(bytes, campo.value)); }
    catch (err) {
      boton.disabled = false;
      estado.dataset.tono = "mal";
      estado.textContent = error(err.message, deArchivo);
      campo.focus();
      campo.select();
    }
  });
}

// Sin enlace: abrir el archivo que te mandaron
function pedirArchivo() {
  document.title = "Abrir una nota compartida · Ucoral";
  mostrar(`<h1>Abrir una nota compartida</h1>
    <p>Si te mandaron una nota de Ucoral en un archivo (.ucoral), ábrela aquí y escribe su clave. El archivo no sale de tu aparato.</p>
    <div class="ver-acciones"><button class="boton" type="button" id="verElegir">Abrir un archivo</button></div>
    <input type="file" id="verArchivo" hidden>
    <p id="verEstado" class="ver-estado" role="status" aria-live="polite"></p>`);
  const archivo = document.getElementById("verArchivo");
  document.getElementById("verElegir").addEventListener("click", () => archivo.click());
  archivo.addEventListener("change", async () => {
    const f = archivo.files[0];
    if (!f) return;
    const bytes = bytesDeArchivo(await f.text().catch(() => ""));
    if (!bytes) {
      const estado = document.getElementById("verEstado");
      estado.dataset.tono = "mal";
      estado.textContent = "Ese archivo no es una nota compartida de Ucoral.";
      archivo.value = "";
      return;
    }
    pedirClave(bytes, true);
  });
}

// Una nota compartida con el servidor de quien la compartió (enlaces de antes)
function abrirDelServidor(fragmento) {
  mostrar("<p>Cargando…</p>");
  abrirEnlace(fragmento).then(x => {
    if (!x) return mostrar("<h1>Este enlace ya no existe</h1><p>Quien compartió la nota lo quitó. Pídele que te mande uno nuevo.</p>");
    const tipo = x.tipo || ((x.items || []).length && !String(x.cuerpo || "").trim() ? "pendientes" : "apunte");
    pintarNota(limpiarRecibido({ ...x, tipo }));
  }).catch(() => mostrar("<h1>No pude abrir la nota</h1><p>Revisa tu conexión e inténtalo otra vez.</p>"));
}

function empezar() {
  const fragmento = location.hash.slice(1);
  const bytes = bytesDeEnlace(fragmento);
  if (bytes) return pedirClave(bytes);
  if (/^nota=/.test(fragmento)) return mostrar(`<h1>No pude abrir la nota</h1><p>${escapar(ERRORES.incompleto)}</p>`);
  if (fragmento) return abrirDelServidor(fragmento);
  pedirArchivo();
}
window.addEventListener("hashchange", empezar);
empezar();
