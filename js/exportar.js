// Exportar una materia: Word (.docx), Markdown (.md, o .zip si lleva fotos) y PDF (la hoja para imprimir →
// «Guardar como PDF»). Todo se arma en tu aparato; nada se sube a ningún lado.
// La materia primero se vuelve un documento sencillo (títulos, párrafos, listas, tareas, imágenes) y de ahí sale
// cada formato. Esa parte no usa la pantalla y se prueba en Node (pruebas/exportar-calculos.mjs); leer el formato
// del editor, preparar las imágenes y guardar el archivo necesitan el navegador (pruebas/exportar.mjs).
import { TIPOS, CLASES_ENTREGA, AVANCES, resumenCalificaciones } from "./datos.js";
import { imagenCompleta, esImagenSegura } from "./trazos.js";
import { enApp, guardarArchivo, imprimirPagina, SIN_PLUGIN, SIN_PDF } from "./guardar.js";

const SECCIONES = [["apunte", "Apuntes"], ["entrega", "Entregas"], ["pendientes", "Pendientes"], ["idea", "Ideas"]];
const aBytes = d => typeof d === "string" ? new TextEncoder().encode(d) : d;
const unir = trozos => { const r = new Uint8Array(trozos.reduce((s, t) => s + t.length, 0)); let i = 0; for (const t of trozos) { r.set(t, i); i += t.length; } return r; };
const fechaLarga = ms => new Date(ms).toLocaleDateString("es-MX", { dateStyle: "long" });
const fechaYHora = ms => new Date(ms).toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" });
const numero = v => Number(v).toLocaleString("es-MX", { maximumFractionDigits: 2 });
const tiene = v => v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));
const yLista = xs => xs.length > 1 ? xs.slice(0, -1).join(", ") + " y " + xs.at(-1) : xs[0] || "";
const duracion = s => { const t = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const textoDe = partes => partes.map(p => p.salto ? "\n" : p.texto || "").join("");

// ---------- ZIP (el .docx es un ZIP; el Markdown con fotos también) ----------
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Archivos guardados tal cual (sin comprimir: las fotos ya vienen comprimidas), con nombres en UTF-8
export function zip(archivos, fecha = new Date()) {
  const f = new Date(fecha);
  const hora = (f.getHours() << 11) | (f.getMinutes() << 5) | (f.getSeconds() >> 1);
  const dia = ((Math.min(2107, Math.max(1980, f.getFullYear())) - 1980) << 9) | ((f.getMonth() + 1) << 5) | f.getDate();
  const trozos = [], centrales = [];
  let lugar = 0;
  for (const a of archivos) {
    const nombre = new TextEncoder().encode(a.nombre), datos = aBytes(a.datos), crc = crc32(datos);
    const local = new Uint8Array(30 + nombre.length), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true);
    l.setUint16(10, hora, true); l.setUint16(12, dia, true); l.setUint32(14, crc, true);
    l.setUint32(18, datos.length, true); l.setUint32(22, datos.length, true); l.setUint16(26, nombre.length, true);
    local.set(nombre, 30);
    const central = new Uint8Array(46 + nombre.length), c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(12, hora, true); c.setUint16(14, dia, true); c.setUint32(16, crc, true);
    c.setUint32(20, datos.length, true); c.setUint32(24, datos.length, true); c.setUint16(28, nombre.length, true);
    c.setUint32(42, lugar, true);
    central.set(nombre, 46);
    trozos.push(local, datos);
    centrales.push(central);
    lugar += local.length + datos.length;
  }
  const fin = new Uint8Array(22), e = new DataView(fin.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, archivos.length, true); e.setUint16(10, archivos.length, true);
  e.setUint32(12, centrales.reduce((s, x) => s + x.length, 0), true); e.setUint32(16, lugar, true);
  return unir([...trozos, ...centrales, fin]);
}

// ---------- Del texto a bloques ----------
// Un bloque es { tipo: "parrafo" | "titulo" | "cita" | "elemento" | "tarea" | "linea" | "imagen", partes, … }.
// Las partes son pedazos de texto con su formato ({ texto, b, i, u, s, sub, sup, color, fondo }) o saltos de renglón ({ salto: true }).
// Los renglones que empiezan con guion, asterisco, viñeta o «1.» son listas, escritas a mano o con la barra de formato.
const VINETA = /^([ \t\u00a0]*)[-*•](?:[ \t\u00a0]+|$)/, NUMERO = /^([ \t\u00a0]*)(\d{1,3})[.)](?:[ \t\u00a0]+|$)/;
const sangriaDe = s => s.replace(/\t/g, "    ").length;
function quitarInicio(partes, n) {
  const r = [];
  for (const p of partes) {
    if (n <= 0 || p.salto) { r.push(p); continue; }
    const t = p.texto || "";
    if (t.length <= n) { n -= t.length; continue; }
    r.push({ ...p, texto: t.slice(n) });
    n = 0;
  }
  return r;
}
const sinEspacioFinal = partes => {
  const r = partes.map(p => ({ ...p }));
  while (r.length && !r.at(-1).salto && !(r.at(-1).texto || "").trimEnd()) r.pop();
  if (r.length && !r.at(-1).salto) r.at(-1).texto = r.at(-1).texto.trimEnd();
  return r;
};

// Los renglones (del texto o del editor con formato) se juntan en bloques: renglones seguidos = un párrafo
function bloquesDeRenglones(renglones) {
  const bloques = [];
  let previo = null, pila = [], nLista = 0;
  const cortar = () => { previo = null; pila = []; };
  for (const r of renglones) {
    if (r.tipo === "linea") { bloques.push({ tipo: "linea" }); cortar(); continue; }
    const partes = sinEspacioFinal(r.partes || []), texto = textoDe(partes);
    if (r.tipo === "elemento") { bloques.push({ tipo: "elemento", lista: r.lista, ordenada: !!r.ordenada, nivel: r.nivel || 0, inicio: 1, partes }); cortar(); continue; }
    if (!texto.trim()) { cortar(); continue; }
    if (r.tipo === "titulo") { bloques.push({ tipo: "titulo", nivel: r.nivel || 1, partes, ...(r.alineado ? { alineado: r.alineado } : {}) }); cortar(); continue; }
    const v = r.tipo === "parrafo" && (texto.match(VINETA) || texto.match(NUMERO));
    if (v) {
      const ordenada = v.length === 3, s = sangriaDe(v[1]);
      let k = 0;
      while (k < pila.length && s > pila[k].ind) k++;
      pila.length = Math.min(pila.length, k + 1);
      if (pila[k] && pila[k].ordenada !== ordenada) pila.length = k;
      if (!pila[k]) pila[k] = { ordenada, id: "t" + ++nLista, inicio: ordenada ? Number(v[2]) : 1 };
      pila[k].ind = s;
      bloques.push({ tipo: "elemento", lista: pila[k].id, ordenada, nivel: k, inicio: pila[k].inicio, partes: sinEspacioFinal(quitarInicio(partes, v[0].length)) });
      previo = null;
      continue;
    }
    pila = [];
    const tipo = r.tipo === "cita" ? "cita" : "parrafo";
    if (previo && previo.tipo === tipo && (previo.alineado || "") === (r.alineado || "") && (previo.sangria || 0) === (r.sangria || 0)) {
      previo.partes.push({ salto: true }, ...partes);
      continue;
    }
    previo = { tipo, partes: [...partes], ...(r.alineado ? { alineado: r.alineado } : {}), ...(r.sangria ? { sangria: r.sangria } : {}) };
    bloques.push(previo);
  }
  return bloques;
}

export const bloquesDeTexto = texto => bloquesDeRenglones(String(texto || "").replace(/\r\n?/g, "\n").split("\n").map(l => ({ tipo: "parrafo", partes: l ? [{ texto: l }] : [] })));

// ---------- La materia como documento ----------
const tieneAlgo = n => {
  const t = TIPOS[n.tipo];
  return !!(String(n.titulo || "").trim() || (t.texto && String(n.cuerpo || "").trim()) || (t.lista && (n.items || []).some(i => String(i.texto || "").trim()))
    || (n.fotos || []).length || (n.hojas || []).length || (n.audios || []).length);
};
const porCreada = (a, b) => (a.creada || 0) - (b.creada || 0);
const ORDEN = { entrega: (a, b) => (a.fecha || Infinity) - (b.fecha || Infinity) || porCreada(a, b) };

// Lo que se exporta de una materia y en qué orden: apuntes (del más viejo al más nuevo, como un cuaderno), entregas
// (por cuándo se entregan; las que no tienen fecha al final), pendientes e ideas. Nunca el Diario ni la papelera.
export function notasParaExportar(materia, notas) {
  const de = (notas || []).filter(n => n && n.materia === materia.id && !n.borrada && TIPOS[n.tipo] && !TIPOS[n.tipo].oculto && tieneAlgo(n));
  return SECCIONES.flatMap(([tipo]) => de.filter(n => n.tipo === tipo).sort(ORDEN[tipo] || porCreada));
}

// Sin título, una nota toma su primer renglón (sin la viñeta o el número de lista; nunca el texto que la app esconde)
const MARCA_LISTA = /^(?:[-*•]|\d{1,3}[.)])[ \t\u00a0]+/;
const primerRenglon = n => TIPOS[n.tipo].texto ? (String(n.cuerpo || "").split("\n").map(l => l.trim()).find(Boolean) || "").replace(MARCA_LISTA, "").trim() : "";
function tituloDe(n) {
  const t = String(n.titulo || "").trim();
  if (t) return t;
  const linea = primerRenglon(n);
  if (linea.length <= 60) return linea || "Sin título";
  const corte = linea.slice(0, 60);
  return (corte.slice(0, corte.lastIndexOf(" ") > 30 ? corte.lastIndexOf(" ") : 60)).trimEnd() + "…";
}
// Si ese renglón cupo entero en el título, abajo no se repite (las ideas casi nunca tienen título).
// Solo de un párrafo o un subtítulo: una lista o una cita se quedan enteras.
function sinRenglonDelTitulo(n, bloques) {
  const linea = String(n.titulo || "").trim() ? "" : primerRenglon(n), [primero, ...resto] = bloques;
  if (!linea || linea.length > 60 || !primero || (primero.tipo !== "parrafo" && primero.tipo !== "titulo")) return bloques;
  const corte = primero.partes.findIndex(p => p.salto);
  if ((corte < 0 ? primero.partes : primero.partes.slice(0, corte)).map(p => p.texto || "").join("").trim() !== linea) return bloques;
  const despues = corte < 0 ? [] : primero.partes.slice(corte + 1);
  while (despues.length && (despues[0].salto || !String(despues[0].texto || "").trim())) despues.shift();
  return despues.length ? [{ ...primero, partes: despues }, ...resto] : resto;
}

function datosDe(n) {
  const etiquetas = (n.etiquetas || []).filter(Boolean).map(e => "#" + e).join(" ");
  const d = n.tipo === "entrega"
    ? [CLASES_ENTREGA[n.clase] || "Entrega", n.fecha ? `Para el ${fechaYHora(n.fecha)}` : "Sin fecha", AVANCES[n.avance] || ""]
    : [n.creada || n.editada ? fechaLarga(n.creada || n.editada) : ""];
  return [...d, etiquetas].filter(Boolean).join(" · ");
}

const textoAudios = as => `${as.length === 1 ? "Nota de voz" : `${as.length} notas de voz`} (${yLista(as.map(a => duracion(a.dur)))}). El audio no va en este archivo: se escucha en Ucoral.`;

function bloquesDeCalificaciones(m) {
  const lista = (m.calificaciones || []).filter(c => c && (String(c.nombre || "").trim() || tiene(c.valor)));
  if (!lista.length) return [];
  const categorias = new Map((m.categorias || []).map(k => [k.id, k.nombre]));
  const bloques = lista.map(c => {
    const extra = categorias.get(c.categoria) ? ` (${categorias.get(c.categoria)})` : c.peso > 0 ? ` (vale ${numero(c.peso)} %)` : "";
    return { tipo: "elemento", lista: "calificaciones", ordenada: false, nivel: 0, inicio: 1, partes: [{ texto: `${String(c.nombre || "").trim() || "Sin nombre"}: ${tiene(c.valor) ? numero(c.valor) : "sin calificación"}${extra}` }] };
  });
  const r = resumenCalificaciones(m.calificaciones, m.categorias);
  if (r.promedio !== null) bloques.push({ tipo: "parrafo", partes: [{ texto: "Promedio: ", b: true }, { texto: `${numero(r.promedio)} de ${m.escala === 100 ? 100 : 10}${r.ponderado ? " (ponderado)" : ""}` }] });
  return bloques;
}

// Una nota como parte de un documento: su título, sus datos y sus bloques (texto, pendientes, imágenes y notas de voz)
function notaComoDocumento(n, { bloquesDe = x => bloquesDeTexto(x.cuerpo), imagenesDe = () => [], conImagenes = true, renumerar = b => b } = {}) {
  const t = TIPOS[n.tipo] || TIPOS.apunte, bloques = [];
  if (t.texto) bloques.push(...renumerar(sinRenglonDelTitulo(n, bloquesDe(n))));
  if (t.lista) for (const i of n.items || []) {
    const texto = String(i.texto || "").trim();
    if (texto) bloques.push({ tipo: "tarea", hecha: !!i.hecho, partes: [{ texto: texto + (i.fecha ? ` (para el ${fechaLarga(i.fecha)})` : "") }] });
  }
  if (conImagenes) for (const im of imagenesDe(n) || []) bloques.push({ ...im, tipo: "imagen" });
  const audios = (n.audios || []).filter(Boolean);
  if (audios.length) bloques.push({ tipo: "parrafo", partes: [{ texto: textoAudios(audios), i: true }] });
  return { titulo: tituloDe(n), datos: datosDe(n), bloques };
}

// opciones: bloquesDe(nota) → bloques del texto; imagenesDe(nota) → [{ mime, datos, ancho, alto, src, nombre }];
// conImagenes; encabezado (profesor, horario…); ahora
export function documentoDeMateria(materia, notas, { bloquesDe = n => bloquesDeTexto(n.cuerpo), imagenesDe = () => [], conImagenes = true, encabezado = [], ahora = Date.now() } = {}) {
  let nLista = 0;
  // Cada lista con su número en todo el documento (así cada lista numerada empieza en 1), sin brincar niveles
  const renumerar = bloques => {
    const mapa = new Map();
    let previo = null;
    return bloques.map(b => {
      if (b.tipo !== "elemento") { previo = null; return b; }
      if (!mapa.has(b.lista)) mapa.set(b.lista, ++nLista);
      return previo = { ...b, lista: mapa.get(b.lista), nivel: Math.min(b.nivel || 0, previo ? previo.nivel + 1 : 0) };
    });
  };
  const comoDocumento = n => notaComoDocumento(n, { bloquesDe, imagenesDe, conImagenes, renumerar });
  const lista = notasParaExportar(materia, notas), secciones = [];
  for (const [tipo, titulo] of SECCIONES) {
    const deTipo = lista.filter(n => n.tipo === tipo);
    if (deTipo.length) secciones.push({ titulo, notas: deTipo.map(comoDocumento) });
  }
  const califs = renumerar(bloquesDeCalificaciones(materia));
  if (califs.length) secciones.push({ titulo: "Calificaciones", bloques: califs });
  return {
    titulo: String(materia.nombre || "").trim() || "Materia",
    datos: (encabezado || []).map(x => String(x || "").trim()).filter(Boolean).join(" · "),
    pie: `Exportado de Ucoral el ${fechaLarga(ahora)}.`,
    secciones
  };
}

// Pedazos seguidos con el mismo formato se juntan (así el Markdown y el Word quedan limpios)
const FORMATOS = ["b", "i", "u", "s", "sub", "sup", "color", "fondo"];
const mismoFormato = (a, b) => FORMATOS.every(k => (a[k] || "") === (b[k] || ""));
function juntar(partes) {
  const r = [];
  for (const p of partes || []) {
    if (p.salto) { r.push({ salto: true }); continue; }
    if (!p.texto) continue;
    const u = r.at(-1);
    if (u && !u.salto && mismoFormato(u, p)) u.texto += p.texto;
    else r.push({ ...p });
  }
  return r;
}
const hexValido = c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.slice(1).toUpperCase() : "";

// ---------- Markdown ----------
const PUNTUACION = /[\p{P}\p{S}]/u, ESPACIO = /\s/u;
const escaparMd = t => String(t).replace(/[\\`*_[\]<>~|#]/g, "\\$&").replace(/&(?=#?[0-9A-Za-z]+;)/g, "\\&");
// Al empezar un renglón, lo que se leería como título, lista, cita o raya sigue siendo texto
const escaparInicio = t => t.replace(/^([-+=])/, "\\$1").replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2");
const ETIQUETAS_HTML = [["b", "strong"], ["i", "em"], ["s", "s"], ["u", "u"], ["sub", "sub"], ["sup", "sup"]];
const MARCAS_MD = { b: "**", i: "*", s: "~~" };
const marcasDe = p => [...ETIQUETAS_HTML.map(([k]) => k).filter(k => p[k]), ...(hexValido(p.fondo) ? ["fondo"] : [])];

function enLineaMd(partes, continuacion = "") {
  const r = juntar(partes);
  while (r.length && r.at(-1).salto) r.pop();
  let out = "", inicio = true;
  r.forEach((p, k) => {
    if (p.salto) { out += "\\\n" + continuacion; inicio = true; return; }
    let t = escaparMd(p.texto.replace(/[\r\n]+/g, " "));
    if (inicio) t = t.replace(/^[ \t\u00a0]+/, "");
    if (!t) return;
    const marcas = marcasDe(p);
    if (!marcas.length) { out += inicio ? escaparInicio(t) : t; inicio = false; return; }
    const [, antes, centro, despues] = t.match(/^(\s*)([\s\S]*?)(\s*)$/u);
    if (!centro) { out += t; inicio = false; return; }
    // ** * ~~ solo si este pedazo tiene un formato y sus vecinos ninguno, y si Markdown los va a entender ahí
    // (p. ej. «palabra**"cita"**pegada» no se lee como negrita); si no, HTML, que siempre funciona
    const simple = q => !q || q.salto || !marcasDe(q).length;
    const previo = antes ? " " : inicio ? "" : out.at(-1) || "";
    const sigue = r[k + 1];
    const siguiente = despues ? " " : !sigue || sigue.salto ? "" : escaparMd(sigue.texto)[0] || "";
    const abre = !PUNTUACION.test(centro[0]) || !previo || ESPACIO.test(previo) || PUNTUACION.test(previo);
    const cierra = !PUNTUACION.test(centro.at(-1)) || !siguiente || ESPACIO.test(siguiente) || PUNTUACION.test(siguiente);
    let envuelto;
    if (marcas.length === 1 && MARCAS_MD[marcas[0]] && simple(r[k - 1]) && simple(sigue) && abre && cierra) envuelto = MARCAS_MD[marcas[0]] + centro + MARCAS_MD[marcas[0]];
    else {
      const etiquetas = [...ETIQUETAS_HTML.filter(([k2]) => p[k2]).map(([, e]) => e), ...(hexValido(p.fondo) ? ["mark"] : [])];
      envuelto = etiquetas.map(e => `<${e}>`).join("") + centro + etiquetas.reverse().map(e => `</${e}>`).join("");
    }
    out += antes + envuelto + despues;
    inicio = false;
  });
  return out;
}
const lineaMd = t => escaparMd(String(t).replace(/\s+/g, " ").trim());
const slug = t => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "apunte";

export function aMarkdown(doc) {
  const imagenes = [], rutas = new Set(), salida = [];
  const bloquesMd = (bloques, nota) => {
    let previo = null, marcaAlterna = false, numeros = new Map(), k = 0;
    for (const b of bloques) {
      let texto = null, pegado = false;
      if (b.tipo === "elemento" || b.tipo === "tarea") {
        const lista = b.tipo === "tarea" ? "tareas" : b.lista, nivel = b.tipo === "tarea" ? 0 : b.nivel;
        const mismaLista = previo && (previo.tipo === "elemento" || previo.tipo === "tarea") && (nivel > 0 || previo.nivel > 0 || previo.lista === lista);
        if (previo && (previo.tipo === "elemento" || previo.tipo === "tarea") && !mismaLista) marcaAlterna = !marcaAlterna;   // dos listas seguidas no se juntan
        else if (!mismaLista) marcaAlterna = false;
        const sangria = "    ".repeat(nivel);
        let marca;
        if (b.tipo === "elemento" && b.ordenada) {
          const n = (numeros.has(lista + ":" + nivel) ? numeros.get(lista + ":" + nivel) : (b.inicio || 1) - 1) + 1;
          numeros.set(lista + ":" + nivel, n);
          marca = n + (marcaAlterna ? ")" : ".");
        } else marca = marcaAlterna ? "*" : "-";
        if (b.tipo === "tarea") marca += b.hecha ? " [x]" : " [ ]";
        const contenido = enLineaMd(b.partes, sangria + " ".repeat(marca.length + 1));
        texto = sangria + marca + (contenido ? " " + contenido : "");
        pegado = mismaLista;
        previo = { tipo: b.tipo, lista, nivel };
      } else {
        previo = null;
        if (b.tipo === "parrafo") texto = enLineaMd(b.partes);
        else if (b.tipo === "titulo") texto = "#".repeat(Math.min(6, 3 + (b.nivel || 1))) + " " + enLineaMd(b.partes.map(p => p.salto ? { texto: " " } : p));
        else if (b.tipo === "cita") texto = "> " + enLineaMd(b.partes, "> ");
        else if (b.tipo === "linea") texto = "---";
        else if (b.tipo === "imagen" && b.datos && /^image\/(png|jpeg)$/.test(b.mime)) {
          const base = `imagenes/${slug(nota ? nota.titulo : "imagen")}-${++k}`;
          let ruta = `${base}.${b.mime === "image/png" ? "png" : "jpg"}`, otra = 1;
          while (rutas.has(ruta)) ruta = `${base}-${++otra}.${b.mime === "image/png" ? "png" : "jpg"}`;
          rutas.add(ruta);
          imagenes.push({ ruta, datos: b.datos, mime: b.mime });
          texto = `![${lineaMd(b.nombre || "Imagen")}](${ruta})`;
        }
        if (texto !== null && !texto.replace(/^[#>]+ ?/, "").trim()) texto = null;
      }
      if (texto === null) continue;
      if (pegado) salida[salida.length - 1] += "\n" + texto;
      else salida.push(texto);
    }
  };
  salida.push("# " + lineaMd(doc.titulo));
  if (doc.datos) salida.push(enLineaMd([{ texto: doc.datos, i: true }]));
  if (doc.pie) salida.push(enLineaMd([{ texto: doc.pie, i: true }]));
  for (const s of doc.secciones) {
    salida.push("## " + lineaMd(s.titulo));
    if (s.bloques) bloquesMd(s.bloques, null);
    for (const n of s.notas || []) {
      salida.push("### " + lineaMd(n.titulo));
      if (n.datos) salida.push(enLineaMd([{ texto: n.datos, i: true }]));
      bloquesMd(n.bloques, n);
    }
  }
  return { texto: salida.join("\n\n") + "\n", imagenes };
}

// ---------- Word (.docx) ----------
// Hoja carta con márgenes de 1 pulgada (2.54 cm): las imágenes caben en 6.5 × 8 pulgadas. 1 px = 9525 EMU.
const EMU_PX = 9525, ANCHO_MAX = 5943600, ALTO_MAX = 7315200;
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const xml = t => String(t ?? "")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
  .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const textoRun = t => String(t).replace(/[\r\n]+/g, " ").split("\t").map(x => xml(x) ? `<w:t xml:space="preserve">${xml(x)}</w:t>` : "").join("<w:tab/>");
function runs(partes) {
  return juntar(partes).map(r => {
    if (r.salto) return "<w:r><w:br/></w:r>";
    let p = "";
    if (r.b) p += "<w:b/>";
    if (r.i) p += "<w:i/>";
    if (r.s) p += "<w:strike/>";
    if (hexValido(r.color)) p += `<w:color w:val="${hexValido(r.color)}"/>`;
    if (r.u) p += '<w:u w:val="single"/>';
    if (hexValido(r.fondo)) p += `<w:shd w:val="clear" w:color="auto" w:fill="${hexValido(r.fondo)}"/>`;
    if (r.sup || r.sub) p += `<w:vertAlign w:val="${r.sup ? "superscript" : "subscript"}"/>`;
    return `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ""}${textoRun(r.texto)}</w:r>`;
  }).join("");
}
const ALINEADO = { center: "center", right: "right", justify: "both" };
function parrafo(contenido, { estilo, numId, nivel = 0, sangria = 0, alineado, borde } = {}) {
  let p = "";
  if (estilo) p += `<w:pStyle w:val="${estilo}"/>`;
  if (numId) p += `<w:numPr><w:ilvl w:val="${nivel}"/><w:numId w:val="${numId}"/></w:numPr>`;
  if (borde) p += '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C9D3D2"/></w:pBdr>';
  if (sangria) p += `<w:ind w:left="${720 * Math.min(8, sangria)}"/>`;
  if (ALINEADO[alineado]) p += `<w:jc w:val="${ALINEADO[alineado]}"/>`;
  return `<w:p>${p ? `<w:pPr>${p}</w:pPr>` : ""}${contenido}</w:p>`;
}

const estilo = (id, nombre, pPr, rPr, extra = "") => `<w:style w:type="paragraph"${id === "Normal" ? ' w:default="1"' : ""} w:styleId="${id}"><w:name w:val="${nombre}"/>${id === "Normal" ? "" : '<w:basedOn w:val="Normal"/>'}${extra}<w:qFormat/>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}</w:style>`;
const titulo = (k, tam, antes) => estilo(`Heading${k}`, `heading ${k}`, `<w:keepNext/><w:keepLines/><w:spacing w:before="${antes}" w:after="120"/><w:outlineLvl w:val="${k - 1}"/>`, `<w:b/><w:color w:val="1C2B2A"/><w:sz w:val="${tam}"/><w:szCs w:val="${tam}"/>`, '<w:next w:val="Normal"/><w:uiPriority w:val="9"/>');
const ESTILOS = `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="es-MX" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
  + estilo("Normal", "Normal")
  + estilo("Title", "Title", '<w:spacing w:after="60"/>', '<w:color w:val="1C2B2A"/><w:sz w:val="52"/><w:szCs w:val="52"/>', '<w:next w:val="Normal"/><w:uiPriority w:val="10"/>')
  + titulo(1, 36, 480) + titulo(2, 28, 360) + titulo(3, 26, 240) + titulo(4, 24, 200) + titulo(5, 22, 160)
  + estilo("Quote", "Quote", '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="C9D3D2"/></w:pBdr><w:ind w:left="360"/>', '<w:i/><w:color w:val="4A5A59"/>', '<w:uiPriority w:val="29"/>')
  + estilo("ListParagraph", "List Paragraph", '<w:spacing w:after="60"/><w:ind w:left="720"/><w:contextualSpacing/>', "", '<w:uiPriority w:val="34"/>')
  + estilo("Tarea", "Tarea", '<w:spacing w:after="60"/><w:ind w:left="360" w:hanging="360"/>', "")
  + estilo("Dato", "Dato", '<w:spacing w:after="120"/>', '<w:i/><w:color w:val="5B6B6A"/><w:sz w:val="20"/><w:szCs w:val="20"/>', '<w:next w:val="Normal"/>')
  + "</w:styles>";
const nivelLista = (k, formato, texto) => `<w:lvl w:ilvl="${k}"><w:start w:val="1"/><w:numFmt w:val="${formato}"/><w:lvlText w:val="${texto}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (k + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
const NUMEROS = ["decimal", "lowerLetter", "lowerRoman"];
const AJUSTES = `${XML}<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

export function aDocx(doc, { ahora = Date.now() } = {}) {
  const cuerpo = [], medios = [], numerados = [];
  const numDe = new Map();
  const numero = b => {
    if (!b.ordenada) return 1;
    const clave = b.lista + ":" + b.nivel;
    if (!numDe.has(clave)) { numerados.push({ id: numerados.length + 2, nivel: b.nivel, inicio: b.inicio || 1 }); numDe.set(clave, numerados.length + 1); }
    return numDe.get(clave);
  };
  const imagen = b => {
    if (!b.datos || !/^image\/(png|jpeg)$/.test(b.mime) || !(b.ancho > 0) || !(b.alto > 0)) return "";
    const n = medios.length + 1, ext = b.mime === "image/png" ? "png" : "jpeg";
    medios.push({ nombre: `word/media/imagen${n}.${ext}`, datos: b.datos, id: `rIdImagen${n}`, destino: `media/imagen${n}.${ext}` });
    const cx0 = b.ancho * EMU_PX, cy0 = b.alto * EMU_PX, escala = Math.min(1, ANCHO_MAX / cx0, ALTO_MAX / cy0);
    const cx = Math.round(cx0 * escala), cy = Math.round(cy0 * escala);
    return parrafo(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${n}" name="Imagen ${n}" descr="${xml(b.nombre || "")}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="imagen${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImagen${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`, { alineado: "center" });
  };
  const bloque = b => {
    if (b.tipo === "parrafo") return parrafo(runs(b.partes), { sangria: b.sangria, alineado: b.alineado });
    if (b.tipo === "titulo") return parrafo(runs(b.partes), { estilo: `Heading${Math.min(5, 2 + (b.nivel || 1))}`, alineado: b.alineado });
    if (b.tipo === "cita") return parrafo(runs(b.partes), { estilo: "Quote" });
    if (b.tipo === "elemento") return parrafo(runs(b.partes), { estilo: "ListParagraph", numId: numero(b), nivel: Math.min(8, b.nivel || 0) });
    if (b.tipo === "tarea") return parrafo(runs([{ texto: (b.hecha ? "☑" : "☐") + "\t" }, ...b.partes]), { estilo: "Tarea" });
    if (b.tipo === "linea") return parrafo("", { borde: true });
    if (b.tipo === "imagen") return imagen(b);
    return "";
  };
  cuerpo.push(parrafo(runs([{ texto: doc.titulo }]), { estilo: "Title" }));
  if (doc.datos) cuerpo.push(parrafo(runs([{ texto: doc.datos }]), { estilo: "Dato" }));
  if (doc.pie) cuerpo.push(parrafo(runs([{ texto: doc.pie }]), { estilo: "Dato" }));
  for (const s of doc.secciones) {
    cuerpo.push(parrafo(runs([{ texto: s.titulo }]), { estilo: "Heading1" }));
    for (const b of s.bloques || []) cuerpo.push(bloque(b));
    for (const n of s.notas || []) {
      cuerpo.push(parrafo(runs([{ texto: n.titulo }]), { estilo: "Heading2" }));
      if (n.datos) cuerpo.push(parrafo(runs([{ texto: n.datos }]), { estilo: "Dato" }));
      for (const b of n.bloques) cuerpo.push(bloque(b));
    }
  }

  const documento = `${XML}<w:document xmlns:w="${W}" xmlns:r="${RELS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${cuerpo.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const numeracion = `${XML}<w:numbering xmlns:w="${W}">`
    + `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, k) => nivelLista(k, "bullet", k % 2 ? "◦" : "•")).join("")}</w:abstractNum>`
    + `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, k) => nivelLista(k, NUMEROS[k % 3], `%${k + 1}.`)).join("")}</w:abstractNum>`
    + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'
    + numerados.map(n => `<w:num w:numId="${n.id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${n.nivel}"><w:startOverride w:val="${n.inicio}"/></w:lvlOverride></w:num>`).join("")
    + "</w:numbering>";
  const relaciones = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rIdEstilos" Type="${RELS}/styles" Target="styles.xml"/><Relationship Id="rIdNumeracion" Type="${RELS}/numbering" Target="numbering.xml"/><Relationship Id="rIdAjustes" Type="${RELS}/settings" Target="settings.xml"/>`
    + medios.map(m => `<Relationship Id="${m.id}" Type="${RELS}/image" Target="${m.destino}"/>`).join("") + "</Relationships>";
  const fecha = new Date(ahora).toISOString().replace(/\.\d+Z$/, "Z");
  const tipos = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>`
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
    + '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
    + '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
  return zip([
    { nombre: "[Content_Types].xml", datos: tipos },
    { nombre: "_rels/.rels", datos: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${RELS}/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { nombre: "word/document.xml", datos: documento },
    { nombre: "word/_rels/document.xml.rels", datos: relaciones },
    { nombre: "word/styles.xml", datos: ESTILOS },
    { nombre: "word/numbering.xml", datos: numeracion },
    { nombre: "word/settings.xml", datos: AJUSTES },
    { nombre: "docProps/core.xml", datos: `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(doc.titulo)}</dc:title><dc:creator>Ucoral</dc:creator><cp:lastModifiedBy>Ucoral</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${fecha}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${fecha}</dcterms:modified></cp:coreProperties>` },
    { nombre: "docProps/app.xml", datos: `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Ucoral</Application></Properties>` },
    ...medios.map(m => ({ nombre: m.nombre, datos: m.datos }))
  ], new Date(ahora));
}

// ---------- Hoja para imprimir (PDF) ----------
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function enLineaHtml(partes) {
  return juntar(partes).map(p => {
    if (p.salto) return "<br>";
    const etiquetas = ETIQUETAS_HTML.filter(([k]) => p[k]).map(([, e]) => e);
    const estilos = [hexValido(p.color) && `color:#${hexValido(p.color)}`, hexValido(p.fondo) && `background:#${hexValido(p.fondo)}`].filter(Boolean).join(";");
    const abre = etiquetas.map(e => `<${e}>`).join("") + (estilos ? `<span style="${estilos}">` : "");
    const cierra = (estilos ? "</span>" : "") + etiquetas.reverse().map(e => `</${e}>`).join("");
    return abre + esc(p.texto) + cierra;
  }).join("");
}
function bloquesHtml(bloques) {
  let h = "", pila = [], tareas = false;
  const cerrarListas = () => { while (pila.length) h += `</li></${pila.pop().etiqueta}>`; };
  const cerrarTareas = () => { if (tareas) { h += "</ul>"; tareas = false; } };
  for (const b of bloques) {
    if (b.tipo === "elemento") {
      cerrarTareas();
      while (pila.length && (pila.at(-1).nivel > b.nivel || (pila.at(-1).nivel === b.nivel && pila.at(-1).lista !== b.lista))) h += `</li></${pila.pop().etiqueta}>`;
      if (pila.length && pila.at(-1).nivel === b.nivel) h += "</li><li>";
      else {
        const etiqueta = b.ordenada ? "ol" : "ul";
        h += `<${etiqueta}${b.ordenada && b.inicio > 1 ? ` start="${Number(b.inicio) | 0}"` : ""}><li>`;
        pila.push({ nivel: b.nivel, lista: b.lista, etiqueta });
      }
      h += enLineaHtml(b.partes);
      continue;
    }
    cerrarListas();
    if (b.tipo === "tarea") {
      if (!tareas) { h += '<ul class="ex-tareas">'; tareas = true; }
      h += `<li class="ex-tarea${b.hecha ? " hecha" : ""}">${b.hecha ? "☑" : "☐"} ${enLineaHtml(b.partes)}</li>`;
      continue;
    }
    cerrarTareas();
    const estilo = [ALINEADO[b.alineado] && `text-align:${b.alineado}`, b.sangria && `margin-left:${2 * Math.min(8, b.sangria)}em`].filter(Boolean).join(";");
    const st = estilo ? ` style="${estilo}"` : "";
    if (b.tipo === "parrafo") h += `<p${st}>${enLineaHtml(b.partes)}</p>`;
    else if (b.tipo === "titulo") h += `<h${Math.min(6, 3 + (b.nivel || 1))}${st}>${enLineaHtml(b.partes)}</h${Math.min(6, 3 + (b.nivel || 1))}>`;
    else if (b.tipo === "cita") h += `<blockquote>${enLineaHtml(b.partes)}</blockquote>`;
    else if (b.tipo === "linea") h += "<hr>";
    else if (b.tipo === "imagen" && esImagenSegura(b.src)) h += `<img src="${b.src}" alt="${esc(b.nombre || "")}">`;
  }
  cerrarListas();
  cerrarTareas();
  return h;
}
export function aHtmlImprimible(doc) {
  let h = `<h1>${esc(doc.titulo)}</h1>`;
  if (doc.datos) h += `<p class="pie">${esc(doc.datos)}</p>`;
  for (const s of doc.secciones) {
    h += `<h2>${esc(s.titulo)}</h2>`;
    if (s.bloques) h += bloquesHtml(s.bloques);
    for (const n of s.notas || []) h += `<section class="ex-nota"><h3>${esc(n.titulo)}</h3>${n.datos ? `<p class="pie">${esc(n.datos)}</p>` : ""}${bloquesHtml(n.bloques)}</section>`;
  }
  if (doc.pie) h += `<p class="pie">${esc(doc.pie)}</p>`;
  return h;
}

// Una sola nota en HTML, como queda en el PDF (la vista de una nota compartida, ver.html). En el navegador: lee el formato.
export function htmlDeNota(n, imagenes = fuentesDeImagenes(n)) {
  const x = { ...n, tipo: TIPOS[n.tipo] && !TIPOS[n.tipo].oculto ? n.tipo : "apunte" };
  const d = notaComoDocumento(x, { bloquesDe: bloquesDeNota, imagenesDe: () => imagenes });
  return { titulo: d.titulo, datos: d.datos, html: bloquesHtml(d.bloques) };
}

// Un nombre que sirve en Windows, Mac, Linux y Android
export function nombreDeArchivo(nombre, extension) {
  const limpio = String(nombre || "").replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^\.+/, "").slice(0, 80).replace(/[. ]+$/, "").trim();
  return (limpio || "Materia") + "." + extension;
}

// ======================================================================
// En el navegador: leer el formato del editor, preparar las imágenes, guardar el archivo e imprimir
// ======================================================================

// Lo mismo que quita js/rico.js antes de mostrar el formato guardado (se salta con todo y su texto)
const QUITAR = /^(SCRIPT|STYLE|IFRAME|FRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|TITLE|META|LINK|BASE|FORM|INPUT|TEXTAREA|SELECT|BUTTON|IMG|VIDEO|AUDIO|PICTURE|SOURCE|CANVAS)$/;
const BLOQUE_RICO = /^(P|DIV|H1|H2|H3|LI|BLOCKQUOTE)$/;
const BLOQUE_HTML = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|UL|OL|PRE|SECTION|ARTICLE|HEADER|FOOTER|TABLE|TR|DL|DT|DD|FIGURE|ADDRESS)$/;
const documentoHtml = html => new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html").body;

// El texto plano de un formato, igual que lo calcula el editor: si no da el mismo texto que el apunte, el formato
// es de una versión vieja y se usa el texto
export function textoDeHtml(html) {
  let out = "";
  const recorrer = n => {
    if (n.nodeType === 3) { out += n.nodeValue; return; }
    if (n.nodeType !== 1 || QUITAR.test(n.nodeName)) return;
    if (n.nodeName === "BR") { out += "\n"; return; }
    n.childNodes.forEach(recorrer);
    if (BLOQUE_RICO.test(n.nodeName) && !out.endsWith("\n")) out += "\n";
  };
  recorrer(documentoHtml(html));
  return out.replace(/\n+$/, "");
}

// Colores: solo los que se leen sobre papel blanco (un texto blanco del tema oscuro se vuelve negro)
let pincel = null;
function aHex(valor) {
  if (!valor || /transparent|inherit|initial|currentcolor/i.test(valor)) return "";
  pincel ||= document.createElement("canvas").getContext("2d");
  pincel.fillStyle = "#000001";
  pincel.fillStyle = valor;
  const c = pincel.fillStyle;
  return /^#[0-9a-f]{6}$/i.test(c) && c !== "#000001" ? c : "";
}
const luz = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const colorTexto = v => { const h = aHex(v); return h && luz(h) < 0.6 ? h : ""; };
const colorFondo = v => { const h = aHex(v); return h && luz(h) > 0.35 && luz(h) < 0.94 ? h : ""; };

function formatoDe(n, fmt) {
  const f = { ...fmt }, t = n.nodeName, st = n.style;
  if (t === "B" || t === "STRONG") f.b = true;
  if (t === "I" || t === "EM") f.i = true;
  if (t === "U" || t === "INS") f.u = true;
  if (t === "S" || t === "STRIKE" || t === "DEL") f.s = true;
  if (t === "SUB") { f.sub = true; delete f.sup; }
  if (t === "SUP") { f.sup = true; delete f.sub; }
  if (t === "MARK") f.fondo = "#fff1a8";
  if (st) {
    const peso = st.fontWeight;
    if (/^(bold|bolder)$/.test(peso) || Number(peso) >= 600) f.b = true;
    else if (/^(normal|lighter)$/.test(peso) || (peso && Number(peso) < 600)) delete f.b;
    if (/italic|oblique/.test(st.fontStyle)) f.i = true;
    else if (st.fontStyle === "normal") delete f.i;
    const deco = st.textDecorationLine || st.textDecoration || "";
    if (/underline/.test(deco)) f.u = true;
    if (/line-through/.test(deco)) f.s = true;
    if (st.verticalAlign === "super") { f.sup = true; delete f.sub; }
    if (st.verticalAlign === "sub") { f.sub = true; delete f.sup; }
  }
  const color = st && st.color ? colorTexto(st.color) : t === "FONT" && n.getAttribute("color") ? colorTexto(n.getAttribute("color")) : null;
  if (color !== null) { if (color) f.color = color; else delete f.color; }
  const fondo = st && st.backgroundColor ? colorFondo(st.backgroundColor) : null;
  if (fondo) f.fondo = fondo;
  return f;
}
const alineadoDe = n => { const a = n.style && n.style.textAlign; return a === "center" || a === "right" || a === "justify" ? a : a ? "" : null; };
const pxDe = v => { const m = /^([\d.]+)px$/.exec(v || ""); return m ? Number(m[1]) : 0; };

// El formato del editor (HTML) → bloques. Solo se lee el texto y su formato: nada del HTML pasa tal cual a los archivos.
export function bloquesDeHtml(html) {
  const renglones = [];
  let actual = null, nLista = 0;
  const terminar = () => { if (actual) { renglones.push(actual); actual = null; } };
  const empezar = ctx => { actual ||= { tipo: ctx.tipo, nivel: ctx.nivel, lista: ctx.lista, ordenada: ctx.ordenada, alineado: ctx.alineado || "", sangria: ctx.sangria || 0, partes: [] }; };
  const recorrer = (nodo, fmt, ctx) => {
    for (const n of nodo.childNodes) {
      if (n.nodeType === 3) {
        const t = n.nodeValue.replace(/[\r\n]+/g, " ");
        if (t) { empezar(ctx); actual.partes.push({ texto: t, ...fmt }); }
        continue;
      }
      if (n.nodeType !== 1 || QUITAR.test(n.nodeName)) continue;
      const t = n.nodeName;
      if (t === "BR") { empezar(ctx); terminar(); continue; }
      if (t === "HR") { terminar(); renglones.push({ tipo: "linea" }); continue; }
      const f = formatoDe(n, fmt);
      if (!BLOQUE_HTML.test(t)) { recorrer(n, f, ctx); continue; }
      terminar();
      const a = alineadoDe(n), sangria = (ctx.sangria || 0) + Math.round((pxDe(n.style && n.style.marginLeft) + pxDe(n.style && n.style.paddingLeft)) / 40);
      let hijo = { ...ctx, alineado: a === null ? ctx.alineado : a, sangria };
      if (t === "UL" || t === "OL") hijo = { ...hijo, tipo: "elemento", ordenada: t === "OL", lista: "h" + ++nLista, nivel: ctx.listas || 0, listas: (ctx.listas || 0) + 1, sangria: ctx.sangria || 0 };
      else if (/^H[1-6]$/.test(t)) hijo = { ...hijo, tipo: ctx.tipo === "elemento" ? "elemento" : "titulo", ...(ctx.tipo === "elemento" ? {} : { nivel: Math.min(3, Number(t[1])) }) };
      else if (t === "BLOCKQUOTE") {
        // La sangría del editor de Chrome es un BLOCKQUOTE sin borde y con margen: es sangría, no una cita
        const esSangria = /none/.test((n.style && (n.style.borderStyle || n.style.border)) || "") || pxDe(n.style && n.style.marginLeft) > 0;
        hijo = esSangria ? { ...hijo, sangria: (ctx.sangria || 0) + 1 } : { ...hijo, tipo: ctx.tipo === "elemento" ? "elemento" : "cita", sangria: ctx.sangria || 0 };
      }
      recorrer(n, f, hijo);
      terminar();
    }
  };
  recorrer(documentoHtml(html), {}, { tipo: "parrafo", listas: 0, sangria: 0, alineado: "" });
  terminar();
  return bloquesDeRenglones(renglones);
}

// Los bloques de un apunte: con su formato si el formato guardado corresponde a su texto; si no, su texto
export function bloquesDeNota(n) {
  const cuerpo = n.cuerpo || "";
  if (n.formato && typeof DOMParser !== "undefined") {
    try { if (textoDeHtml(n.formato) === cuerpo) return bloquesDeHtml(n.formato); } catch (e) { console.warn("Formato ilegible; se exporta el texto", e); }
  }
  return bloquesDeTexto(cuerpo);
}

// Las fotos y las hojas a mano de un apunte (solo las imágenes que la app acepta)
export function fuentesDeImagenes(n) {
  const hojas = (n.hojas || []).map((h, k) => { try { return { src: imagenCompleta(h), nombre: `Hoja a mano ${k + 1}` }; } catch { return null; } });
  return [...(n.fotos || []).map((src, k) => ({ src, nombre: `Foto ${k + 1}` })), ...hojas].filter(x => x && esImagenSegura(x.src));
}
const bytesDeBase64 = b64 => { const s = atob(b64); const r = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) r[i] = s.charCodeAt(i); return r; };

// Word y Markdown aceptan JPEG y PNG: esos van tal cual; WebP pasa a JPEG, y GIF y las hojas a mano (SVG) a PNG
async function prepararImagen({ src, nombre }) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const ancho = img.naturalWidth, alto = img.naturalHeight;
  if (!ancho || !alto) return null;
  const tipo = src.slice(5, src.search(/[;,]/)).toLowerCase();
  if (/^data:[^,]*;base64,/i.test(src) && /^image\/(jpe?g|png)$/.test(tipo)) {
    return { mime: tipo === "image/png" ? "image/png" : "image/jpeg", datos: bytesDeBase64(src.slice(src.indexOf(",") + 1)), ancho, alto, src, nombre };
  }
  const escala = Math.min(tipo === "image/svg+xml" ? 2 : 1, 2400 / Math.max(ancho, alto));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(ancho * escala));
  lienzo.height = Math.max(1, Math.round(alto * escala));
  const ctx = lienzo.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  const mime = tipo === "image/webp" ? "image/jpeg" : "image/png";
  const blob = await new Promise(ok => lienzo.toBlob(ok, mime, 0.9));
  return blob ? { mime, datos: new Uint8Array(await blob.arrayBuffer()), ancho, alto, src, nombre } : null;
}
export async function imagenesParaExportar(n) {
  const r = [];
  for (const f of fuentesDeImagenes(n)) {
    try { const im = await prepararImagen(f); if (im) r.push(im); } catch (e) { console.warn("No se pudo preparar una imagen", e); }
  }
  return r;
}

// PDF: la hoja para imprimir (#imprimible) con toda la materia, y la ventana de imprimir → «Guardar como PDF»
export async function imprimirMateria(doc) {
  const caja = document.getElementById("imprimible");
  caja.innerHTML = `<div class="ex-materia">${aHtmlImprimible(doc)}</div>`;
  await Promise.all([...caja.querySelectorAll("img")].map(i => i.decode().catch(() => {})));
  return imprimirPagina(doc.titulo);
}

// ---------- La ventana «Exportar» ----------
const TIPO_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
let dep = null, materiaActual = null;
const $ = id => document.getElementById(id);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const pesoDe = bytes => bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toLocaleString("es-MX", { maximumFractionDigits: 1 })} MB`;

function estadoExportar(texto, tono = "") {
  const e = $("exEstado");
  e.textContent = texto;
  e.dataset.tono = tono;
}

// deps: notas() → todos los apuntes; encabezado(materia) → [profesor, horario…]
export function iniciarExportar(deps) {
  dep = deps;
  const dlg = $("dlgExportar");
  if (!dlg) return;
  dlg.addEventListener("click", e => {
    const b = e.target.closest("[data-exportar]");
    if (b && !b.disabled) exportar(b.dataset.exportar);
  });
}

export function abrirExportar(m) {
  const dlg = $("dlgExportar");
  if (!dlg || !dep) return;
  materiaActual = m;
  const lista = notasParaExportar(m, dep.notas());
  const imagenes = lista.reduce((s, n) => s + fuentesDeImagenes(n).length, 0);
  const audios = lista.reduce((s, n) => s + (n.audios || []).length, 0);
  const califs = (m.calificaciones || []).some(c => String(c.nombre || "").trim() || tiene(c.valor));
  $("exTitulo").textContent = `Exportar ${m.nombre || "materia"}`;
  const hay = lista.length || califs;
  $("exResumen").textContent = !hay ? "Esta materia todavía no tiene apuntes para exportar."
    : `${lista.length ? plural(lista.length, "apunte", "apuntes") : "Sin apuntes"}${califs ? (lista.length ? " y tus calificaciones" : ", solo tus calificaciones") : ""}${imagenes ? `, con ${plural(imagenes, "foto u hoja a mano", "fotos y hojas a mano")}` : ""}.`
      + (audios ? ` ${audios === 1 ? "La nota de voz se queda en Ucoral: en el archivo solo se menciona." : "Las notas de voz se quedan en Ucoral: en el archivo solo se mencionan."}` : "");
  $("exConImagenes").hidden = !imagenes;
  dlg.querySelectorAll("[data-exportar]").forEach(b => { b.disabled = !hay; });
  estadoExportar("");
  dlg.showModal();
}

async function exportar(formato) {
  const m = materiaActual, dlg = $("dlgExportar");
  if (!m || !dep) return;
  const conImagenes = !$("exConImagenes").hidden && $("exImagenes").checked;
  const botones = [...dlg.querySelectorAll("[data-exportar]")];
  botones.forEach(b => { b.disabled = true; });
  try {
    const notas = dep.notas(), lista = notasParaExportar(m, notas);
    const opciones = { bloquesDe: bloquesDeNota, conImagenes, encabezado: dep.encabezado(m) };
    if (formato === "pdf") {
      estadoExportar("Abriendo la ventana de imprimir…");
      const doc = documentoDeMateria(m, notas, { ...opciones, imagenesDe: n => conImagenes ? fuentesDeImagenes(n) : [] });
      const r = await imprimirMateria(doc);
      estadoExportar(r.ok ? "En la ventana de imprimir, elige «Guardar como PDF»." : SIN_PDF, r.ok ? "" : "mal");
      return;
    }
    const imagenes = new Map();
    if (conImagenes) {
      const conFotos = lista.filter(n => fuentesDeImagenes(n).length);
      for (const [k, n] of conFotos.entries()) {
        estadoExportar(`Preparando fotos y hojas a mano (${k + 1} de ${conFotos.length})…`);
        imagenes.set(n.id, await imagenesParaExportar(n));
      }
    }
    estadoExportar(formato === "docx" ? "Armando el Word…" : "Armando el Markdown…");
    const doc = documentoDeMateria(m, notas, { ...opciones, imagenesDe: n => imagenes.get(n.id) || [] });
    let datos, nombre, tipo;
    if (formato === "docx") { datos = aDocx(doc); nombre = nombreDeArchivo(m.nombre, "docx"); tipo = TIPO_DOCX; }
    else {
      const md = aMarkdown(doc);
      if (md.imagenes.length) {
        datos = zip([{ nombre: nombreDeArchivo(m.nombre, "md"), datos: md.texto }, ...md.imagenes.map(i => ({ nombre: i.ruta, datos: i.datos }))]);
        nombre = nombreDeArchivo(m.nombre, "zip");
        tipo = "application/zip";
      } else { datos = new TextEncoder().encode(md.texto); nombre = nombreDeArchivo(m.nombre, "md"); tipo = "text/markdown"; }
    }
    const r = await guardarArchivo(datos, nombre, tipo);
    if (r.guardado) estadoExportar(`Listo: «${nombre}» (${pesoDe(datos.length)})${enApp() ? "" : ", en tus descargas"}.`, "bien");
    else estadoExportar(r.motivo === "sin-plugin" ? SIN_PLUGIN : "No se guardó el archivo.", r.motivo === "sin-plugin" ? "mal" : "");
  } catch (e) {
    console.error(e);
    estadoExportar("No pude armar el archivo. Revisa el espacio libre y vuelve a intentar.", "mal");
  } finally {
    botones.forEach(b => { b.disabled = false; });
  }
}
