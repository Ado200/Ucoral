// Escribir a mano: una hoja con renglones donde escribes con el lápiz, el dedo o el mouse. La presión del lápiz
// cambia el grosor. Lo escrito se lee en tu aparato (nada sale de él) para que lo encuentres en la búsqueda.
import {
  ANCHO, CRECE, ALTO_MAXIMO, TINTAS, MARCAS, PAPEL, RAYA, MARGEN, nuevaHoja, renglonPara, simplificar, trazoGuardado,
  trazoDeGuardado, contorno, ruta, cajaDe, rayas, svgDeHoja, renglones, huella, juntarPalabras, cajasQueCoinciden, sinAcentos
} from "./trazos.js";
import { reconocer } from "./ocr.js";
import { guardarArchivo, SIN_PLUGIN } from "./guardar.js";

const $ = id => document.getElementById(id);
const entre = (v, a, b) => Math.min(b, Math.max(a, v));
const GROSORES = [0.05, 0.075, 0.115];      // de la pluma, en renglones
const GROSOR_MARCA = 0.5;
const ZOOM_MAX = 4;

let dep = null;              // { guardar(n), avisar(texto), alCerrar(n), alLeer(n) }
let nota = null, hoja = null, esNueva = false;
let trazos = [];             // los de la hoja abierta, con sus puntos, su caja y su camino ya calculados
let herr = "pluma", tamano = 1;
const colores = { pluma: "tinta", marca: "amarillo" };
let zoom = 1, ajuste = 1, dpr = 1;
let deshacer = [], rehacer = [];
let vivo = null, borrando = null, arrastre = null, gesto = null, lapizAbajo = false;
const toques = new Map();
let soloLapiz = localStorage.getItem("ucoral.manoSoloLapiz") === "1";
let resaltes = [];
let version = 0, tGuardar = null, tLeer = null, pendiente = false, trazosPendientes = false;

// ---------- Medidas ----------
const zona = () => $("maZona");
const escala = () => ajuste * zoom;
function medir() {
  const z = zona();
  ajuste = Math.max(1, z.clientWidth) / ANCHO;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const vista = $("maVista");
  vista.style.width = z.clientWidth + "px";
  vista.style.height = z.clientHeight + "px";
  for (const c of [$("maFondo"), $("maVivo")]) {
    c.width = Math.max(1, Math.round(z.clientWidth * dpr));
    c.height = Math.max(1, Math.round(z.clientHeight * dpr));
  }
  tamanoHoja();
}
function tamanoHoja() {
  const h = $("maHoja");
  h.style.width = Math.round(ANCHO * escala()) + "px";
  h.style.height = Math.round(hoja.alto * escala()) + "px";
}
// De la pantalla a la hoja
function aHoja(e) {
  const z = zona(), r = z.getBoundingClientRect(), s = escala();
  return [(e.clientX - r.left + z.scrollLeft) / s, (e.clientY - r.top + z.scrollTop) / s];
}

// ---------- Dibujar ----------
function preparar(t) {
  t.caja = cajaDe(t);
  t.camino = new Path2D(ruta(contorno(t)));
  return t;
}
function transformar(g) {
  const z = zona(), s = escala();
  g.setTransform(s * dpr, 0, 0, s * dpr, -z.scrollLeft * dpr, -z.scrollTop * dpr);
}
function pintarFondo() {
  if (!hoja) return;
  const c = $("maFondo"), g = c.getContext("2d"), z = zona(), s = escala();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  transformar(g);
  const y0 = z.scrollTop / s, y1 = (z.scrollTop + z.clientHeight) / s;
  const x0 = z.scrollLeft / s, x1 = (z.scrollLeft + z.clientWidth) / s;
  g.fillStyle = PAPEL;
  g.fillRect(0, 0, ANCHO, hoja.alto);
  const rs = rayas(hoja.fondo, hoja.renglon, y0, Math.min(y1, hoja.alto));
  if (rs.length) {
    g.beginPath();
    for (const r of rs) { g.moveTo(r.x0, r.y0); g.lineTo(r.x1, r.y1); }
    g.strokeStyle = RAYA; g.lineWidth = 1 / s; g.stroke();
  }
  if (hoja.fondo === "renglones") {
    g.beginPath(); g.moveTo(hoja.renglon * 1.6, y0); g.lineTo(hoja.renglon * 1.6, Math.min(y1, hoja.alto));
    g.strokeStyle = MARGEN; g.lineWidth = 1.2 / s; g.stroke();
  }
  if (resaltes.length) {
    g.fillStyle = "rgba(255, 212, 59, .55)";
    for (const r of resaltes) {
      g.beginPath();
      if (g.roundRect) g.roundRect(r.x - 4, r.y - 3, r.w + 8, r.h + 6, 6); else g.rect(r.x - 4, r.y - 3, r.w + 8, r.h + 6);
      g.fill();
    }
  }
  const visible = t => t.caja.x1 >= x0 && t.caja.x0 <= x1 && t.caja.y1 >= y0 && t.caja.y0 <= y1;
  g.globalAlpha = 0.42;
  for (const t of trazos) if (t.h === "marca" && visible(t)) { g.fillStyle = MARCAS[t.c] || MARCAS.amarillo; g.fill(t.camino); }
  g.globalAlpha = 1;
  for (const t of trazos) if (t.h !== "marca" && visible(t)) { g.fillStyle = TINTAS[t.c] || TINTAS.tinta; g.fill(t.camino); }
}
function pintarVivo() {
  const c = $("maVivo"), g = c.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  if (!hoja) return;
  transformar(g);
  if (vivo && vivo.t.p.length) {
    const t = vivo.t;
    g.globalAlpha = t.h === "marca" ? 0.42 : 1;
    g.fillStyle = t.h === "marca" ? MARCAS[t.c] : TINTAS[t.c];
    g.fill(new Path2D(ruta(contorno(t, false))));
    g.globalAlpha = 1;
  }
  if (borrando && borrando.donde) {
    const [x, y] = borrando.donde;
    g.beginPath(); g.arc(x, y, radioBorrador(), 0, Math.PI * 2);
    g.strokeStyle = "rgba(31, 42, 55, .55)"; g.lineWidth = 1.5 / escala(); g.stroke();
  }
}
let cuadro = 0, fondoPendiente = false;
function repintar(todo = true) {
  if (todo) fondoPendiente = true;
  if (cuadro) return;
  cuadro = requestAnimationFrame(() => {
    cuadro = 0;
    if (fondoPendiente) { fondoPendiente = false; pintarFondo(); }
    pintarVivo();
  });
}
const repintarVivo = () => repintar(false);

// ---------- Escribir ----------
const grosorActual = () => herr === "marca" ? hoja.renglon * GROSOR_MARCA : hoja.renglon * GROSORES[tamano];
function empezarTrazo(e) {
  vivo = { id: e.pointerId, tipo: e.pointerType, t: { h: herr === "marca" ? "marca" : "pluma", c: colores[herr === "marca" ? "marca" : "pluma"], g: grosorActual(), p: [] }, z: 0.5, ultimo: null };
  if (e.pointerType === "pen") lapizAbajo = true;
  agregarPunto(e);
  repintarVivo();
}
function agregarPunto(e) {
  const [x, y] = aHoja(e);
  const p = vivo.t.p, u = vivo.ultimo;
  let z;
  if (vivo.tipo === "pen" && e.pressure > 0) z = entre(e.pressure, 0.05, 1);
  else {
    // Sin presión (dedo o mouse): más rápido, más delgado, como con una pluma de verdad
    if (u) {
      const dt = Math.max(1, e.timeStamp - u.ts), v = Math.hypot(x - u.x, y - u.y) * escala() / dt;   // px por ms
      vivo.z += (entre(0.92 - v * 0.22, 0.32, 0.92) - vivo.z) * 0.35;
    }
    z = vivo.z;
  }
  if (vivo.t.h === "marca") z = 0.5;
  if (u && Math.hypot(x - u.x, y - u.y) < 0.4) return;
  p.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(z * 100) / 100]);
  vivo.ultimo = { x, y, ts: e.timeStamp };
}
function terminarTrazo() {
  const t = vivo.t;
  vivo = null; lapizAbajo = false;
  if (!t.p.length) return repintar(false);
  t.p = simplificar(t.p, 0.3);
  preparar(t);
  trazos.push(t);
  hecho({ tipo: "agregar", trazos: [t] });
  // La hoja crece si escribes cerca del final
  if (t.caja.y1 > hoja.alto - hoja.renglon * 2 && hoja.alto < ALTO_MAXIMO) { hoja.alto = Math.min(ALTO_MAXIMO, hoja.alto + CRECE); tamanoHoja(); }
  repintar();
}
function cancelarTrazo() {
  vivo = null; lapizAbajo = false;
  repintar(false);
}

// ---------- Borrar ----------
const radioBorrador = () => Math.max(hoja.renglon * 0.18, 12 / escala());
function distanciaASegmento(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? entre(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
function tocaTrazo(t, x, y, r) {
  const c = t.caja;
  if (x < c.x0 - r || x > c.x1 + r || y < c.y0 - r || y > c.y1 + r) return false;
  const lim = r + t.g / 2;
  if (t.p.length === 1) return Math.hypot(x - t.p[0][0], y - t.p[0][1]) <= lim;
  for (let i = 1; i < t.p.length; i++) if (distanciaASegmento(x, y, t.p[i - 1], t.p[i]) <= lim) return true;
  return false;
}
function borrarEn(e) {
  const [x, y] = aHoja(e);
  const r = radioBorrador();
  // Del punto anterior a este, cada medio radio: si el lápiz va rápido, no se salta ningún trazo
  const [x0, y0] = borrando.donde || [x, y];
  const pasos = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (r / 2)));
  borrando.donde = [x, y];
  let quitar = false;
  for (let k = 1; k <= pasos; k++) {
    const px = x0 + (x - x0) * k / pasos, py = y0 + (y - y0) * k / pasos;
    for (let i = trazos.length - 1; i >= 0; i--) {
      if (tocaTrazo(trazos[i], px, py, r)) { borrando.quitados.push({ t: trazos[i], i }); trazos.splice(i, 1); quitar = true; }
    }
  }
  repintar(quitar);
}
function terminarBorrado() {
  const b = borrando;
  borrando = null;
  if (b.quitados.length) hecho({ tipo: "borrar", quitados: b.quitados });
  repintar();
}

// ---------- Deshacer ----------
function hecho(op) {
  deshacer.push(op);
  if (deshacer.length > 300) deshacer.shift();
  rehacer = [];
  cambio();
}
function aplicar(op, alReves) {
  if (op.tipo === "agregar") {
    if (alReves) trazos = trazos.filter(t => !op.trazos.includes(t)); else trazos.push(...op.trazos);
  } else if (op.tipo === "borrar") {
    // Al revés del orden en que se quitaron: cada uno vuelve a su lugar exacto (y la marca sigue debajo de la tinta)
    if (alReves) { for (const q of [...op.quitados].reverse()) trazos.splice(Math.min(q.i, trazos.length), 0, q.t); }
    else trazos = trazos.filter(t => !op.quitados.some(q => q.t === t));
  } else if (op.tipo === "limpiar") {
    trazos = alReves ? op.antes.slice() : [];
  }
}
function deshacerUno() {
  const op = deshacer.pop();
  if (!op) return;
  aplicar(op, true); rehacer.push(op); cambio(); repintar();
}
function rehacerUno() {
  const op = rehacer.pop();
  if (!op) return;
  aplicar(op, false); deshacer.push(op); cambio(); repintar();
}
function limpiarTodo() {
  if (!trazos.length) return;
  hecho({ tipo: "limpiar", antes: trazos.slice() });
  trazos = [];
  repintar();
  dep.avisar("Borré la hoja.", "Deshacer", deshacerUno);
}

// ---------- Guardar ----------
function cambio() {
  version++;
  resaltes = [];
  $("maDeshacer").disabled = !deshacer.length;
  $("maRehacer").disabled = !rehacer.length;
  pendiente = trazosPendientes = true;
  clearTimeout(tGuardar);
  tGuardar = setTimeout(guardar, 600);
  // Mientras escribes, lee tu letra cuando haces una pausa (así el texto está listo al cerrar)
  clearTimeout(tLeer);
  tLeer = setTimeout(() => { if (hoja && $("dlgMano").open) leerAhora(false); }, 2500);
}
// Al salir de la app: guardar ya lo escrito, sin esperar
export function guardarMano() { if (hoja) guardar(); }
function guardar() {
  clearTimeout(tGuardar);
  if (!pendiente || !nota || !hoja) return;
  pendiente = false;
  if (trazosPendientes) {
    trazosPendientes = false;
    hoja.trazos = trazos.map(trazoGuardado);
    hoja.editada = Date.now();
  }
  const hs = nota.hojas || (nota.hojas = []);
  const i = hs.indexOf(hoja);
  if (trazos.length && i === -1) hs.push(hoja);
  if (!trazos.length && i !== -1) hs.splice(i, 1);   // una hoja sin nada escrito no se guarda
  dep.guardar(nota);
}

// ---------- Leer tu letra ----------
const leyendo = new Map();          // por hoja: la lectura en curso
const memoria = new Map();          // por renglón (huella de sus trazos): lo que se leyó, para no leerlo otra vez

export function puedeLeerseYa(h) { return !!(h.trazos.length && h.leida < h.editada); }
export const seEstaLeyendo = id => leyendo.has(id);

// Lee la hoja en el fondo y guarda lo que encontró en la nota. Si la hoja cambia mientras se lee, la vuelve a leer.
export function leerEnFondo(n, h, avance = null) {
  const enCurso = leyendo.get(h.id);
  if (enCurso) { enCurso.avance = avance; return enCurso.p; }
  const lectura = { avance };
  lectura.p = (async () => {
    try {
      for (;;) {
        const editada = h.editada;
        const r = await leerHoja(h, p => lectura.avance && lectura.avance(p));
        if (h.editada !== editada) continue;
        h.palabras = r.palabras;
        if (!h.corregido) h.texto = r.texto;
        h.leida = Date.now();
        leyendo.delete(h.id);
        dep.alLeer(n, h);
        return r;
      }
    } finally { leyendo.delete(h.id); }
  })();
  leyendo.set(h.id, lectura);
  dep.alEmpezar?.(n, h);
  return lectura.p;
}

const mediana = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] || 0; };

// Dibuja unos trazos en blanco y negro, del mismo grosor, para que el lector los entienda mejor
function lienzoDe(ts, indices, caja, s, margen) {
  const c = document.createElement("canvas");
  c.width = Math.max(8, Math.ceil((caja.x1 - caja.x0) * s + margen * 2));
  c.height = Math.max(8, Math.ceil((caja.y1 - caja.y0) * s + margen * 2));
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = g.fillStyle = "#000"; g.lineCap = g.lineJoin = "round";
  const ancho = Math.max(1.6, (caja.y1 - caja.y0) * s * 0.033);
  g.lineWidth = ancho;
  for (const i of indices) {
    const p = ts[i].p, X = q => (q[0] - caja.x0) * s + margen, Y = q => (q[1] - caja.y0) * s + margen;
    if (p.length === 1) { g.beginPath(); g.arc(X(p[0]), Y(p[0]), ancho * 0.7, 0, Math.PI * 2); g.fill(); continue; }
    g.beginPath(); g.moveTo(X(p[0]), Y(p[0]));
    for (let k = 1; k < p.length; k++) g.lineTo(X(p[k]), Y(p[k]));
    g.stroke();
  }
  return { canvas: c, aHoja: b => ({ x: (b.x0 - margen) / s + caja.x0, y: (b.y0 - margen) / s + caja.y0, w: (b.x1 - b.x0) / s, h: (b.y1 - b.y0) / s }) };
}
function palabrasDe(d, aHoja) {
  const r = [];
  for (const b of d.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) {
    if (!String(w.text || "").trim()) continue;
    r.push({ t: w.text, conf: w.confidence, ...aHoja(w.bbox) });
  }
  return r;
}
// Un renglón leído como «O» o «> -» (un dibujo, unos puntos) no es texto: al menos dos letras seguidas o un número
const conPalabras = t => /[\p{L}\p{N}]{2}|\p{N}/u.test(t);
const calidad = ws => { const v = ws.filter(w => /[\p{L}\p{N}]/u.test(w.t)); return v.length ? v.reduce((s, w) => s + w.conf, 0) / v.length : -1; };

export async function leerHoja(h, avance = null) {
  const ts = h.trazos.map(t => (Array.isArray(t.p[0]) ? t : trazoDeGuardado(t)));
  const lineas = renglones(ts);
  if (!lineas.length) return { texto: "", palabras: [] };
  const nativo = await conElAparato(ts, lineas).catch(() => null);
  if (nativo) return nativo;
  // Con el lector de texto: la hoja entera y cada renglón en dos tamaños; se juntan todas las palabras que encontró
  const listas = [];
  const altos = lineas.map(l => l.caja.y1 - l.caja.y0);
  const caja = lineas.reduce((c, l) => ({ x0: Math.min(c.x0, l.caja.x0), y0: Math.min(c.y0, l.caja.y0), x1: Math.max(c.x1, l.caja.x1), y1: Math.max(c.y1, l.caja.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  let s = 64 / Math.max(8, mediana(altos));
  s = Math.min(s, 3800 / Math.max(1, caja.x1 - caja.x0), 3800 / Math.max(1, caja.y1 - caja.y0));
  const total = lineas.length * 2 + 1;
  let hechos = 0;
  const paso = () => avance && avance(++hechos / total);
  const todas = lineas.flatMap(l => l.trazos);
  const pagina = lienzoDe(ts, todas, caja, s, 24);
  const dPag = palabrasDe(await reconocer(pagina.canvas, null, { modo: "3" }), pagina.aHoja);
  listas.push(dPag);
  paso();
  const textos = [];
  for (const l of lineas) {
    const clave = huella(l.trazos.map(i => ts[i]));
    let variantes = memoria.get(clave);
    if (!variantes) {
      variantes = [];
      for (const alto of [64, 96]) {
        const sl = alto / Math.max(4, l.caja.y1 - l.caja.y0);
        const r = lienzoDe(ts, l.trazos, l.caja, sl, 16);
        variantes.push(palabrasDe(await reconocer(r.canvas, null, { modo: "7" }), r.aHoja));
        paso();
      }
      memoria.set(clave, variantes);
    } else { paso(); paso(); }
    const enLaLinea = dPag.filter(w => { const cy = w.y + w.h / 2; return cy >= l.caja.y0 && cy <= l.caja.y1; });
    const mejor = [...variantes, enLaLinea].sort((a, b) => calidad(b) - calidad(a))[0];
    listas.push(...variantes);
    const texto = mejor.filter(w => w.conf >= 30).map(w => w.t).join(" ").trim();
    if (conPalabras(texto)) textos.push(texto);
  }
  return { texto: textos.join("\n"), palabras: juntarPalabras(listas) };
}

// Si el navegador trae su propio reconocedor de letra (Chrome en ChromeOS), lee los trazos tal cual los escribiste
async function conElAparato(ts, lineas) {
  if (!("createHandwritingRecognizer" in navigator) || typeof HandwritingStroke === "undefined") return null;
  const q = navigator.queryHandwritingRecognizer || navigator.queryHandwritingRecognizerSupport;
  if (q) { const apoyo = await q.call(navigator, { languages: ["es"] }); if (!apoyo) return null; }
  const rec = await navigator.createHandwritingRecognizer({ languages: ["es"] });
  try {
    const textos = [], palabras = [];
    for (const l of lineas) {
      const dibujo = rec.startDrawing({ recognitionType: "text", alternatives: 3 });
      let t = 0;
      for (const i of l.trazos) {
        const s = new HandwritingStroke();
        for (const [x, y] of ts[i].p) s.addPoint({ x, y, t: (t += 12) });
        dibujo.addStroke(s);
        t += 150;
      }
      const preds = await dibujo.getPrediction();
      dibujo.clear?.();
      if (!preds || !preds.length) continue;
      textos.push(preds[0].text.trim());
      preds.forEach((p, k) => palabras.push(...palabrasDePrediccion(p, ts, l, k === 0 ? 90 : 50)));
    }
    return { texto: textos.filter(conPalabras).join("\n"), palabras: juntarPalabras([palabras]) };
  } finally { rec.finish?.(); }
}
function palabrasDePrediccion(p, ts, l, conf) {
  const texto = String(p.text || "");
  const r = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(texto))) {
    const ini = m.index, fin = m.index + m[0].length;
    let caja = null;
    for (const s of p.segmentationResult || []) {
      if (s.beginIndex >= fin || s.endIndex <= ini) continue;
      for (const d of s.drawingSegments || []) {
        const tr = ts[l.trazos[d.strokeIndex]];
        if (!tr) continue;
        for (const [x, y] of tr.p.slice(d.beginPointIndex, d.endPointIndex + 1)) {
          caja = caja ? { x0: Math.min(caja.x0, x), y0: Math.min(caja.y0, y), x1: Math.max(caja.x1, x), y1: Math.max(caja.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
        }
      }
    }
    const c = caja || l.caja;
    r.push({ t: m[0], conf, x: c.x0, y: c.y0, w: c.x1 - c.x0, h: c.y1 - c.y0 });
  }
  return r;
}

// «Leer mi letra» (o la pausa mientras escribes): lee la hoja abierta y muestra el texto para revisarlo
async function leerAhora(avisar = true) {
  if (!hoja) return;
  guardar();
  if (!hoja.trazos.length) { if (avisar) estado("Todavía no hay nada escrito."); return; }
  const h = hoja, v = version;
  // Ya se leyó tal como está (otra lectura alcanzó lo último que escribiste): solo mostrarlo, sin leer de nuevo
  if (!avisar && h.leida >= h.editada && !leyendo.has(h.id)) { mostrarTexto(); estado(mensajeLeido(h)); return; }
  estado("Leyendo tu letra…");
  $("dlgMano").setAttribute("aria-busy", "true");
  try {
    await leerEnFondo(nota, h, p => { if (hoja === h) estado(`Leyendo tu letra… ${Math.round(p * 100)} %`); });
    if (hoja !== h) return;
    mostrarTexto();
    // Si escribiste algo mientras leía, en la próxima pausa se lee lo nuevo
    estado(version === v ? mensajeLeido(h) : "Leeré lo nuevo cuando hagas una pausa.");
  } catch {
    if (hoja === h) estado("No pude preparar el lector de letra. Revisa tu conexión: la primera vez se descarga.");
  } finally { $("dlgMano").removeAttribute("aria-busy"); }
}
function estado(t) { $("maEstado").textContent = t; }
const mensajeLeido = h => h.texto.trim()
  ? (h.corregido ? "Tu texto corregido se usa para buscar." : "Así leí tu letra. Corrige lo que haga falta: es lo que se usa para buscar.")
  : "No distinguí palabras. Escribe un poco más grande o con letra de molde.";
function mostrarTexto() {
  const campo = $("maTexto");
  if (document.activeElement !== campo) campo.value = hoja.texto;
  $("maVista").setAttribute("aria-label", hoja.texto.trim() ? "Hoja a mano: " + hoja.texto : "Hoja a mano");
}

// ---------- Gestos con los dedos: mover y acercar ----------
function zoomEn(cx, cy, nuevo) {
  const z = zona(), r = z.getBoundingClientRect();
  nuevo = entre(nuevo, 1, ZOOM_MAX);
  const s0 = escala();
  const px = (cx - r.left + z.scrollLeft) / s0, py = (cy - r.top + z.scrollTop) / s0;
  zoom = nuevo;
  tamanoHoja();
  z.scrollLeft = px * escala() - (cx - r.left);
  z.scrollTop = py * escala() - (cy - r.top);
  repintar();
}
function centroDeToques() {
  const ps = [...toques.values()];
  const cx = (ps[0].x + ps[1].x) / 2, cy = (ps[0].y + ps[1].y) / 2;
  return { cx, cy, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) };
}

function alBajar(e) {
  if (!hoja) return;
  if (e.pointerType === "touch") {
    // La palma o un dedo mientras el lápiz escribe: no cuenta
    if (lapizAbajo || e.width > 60 || e.height > 60) return;
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.size >= 2) {
      if (vivo && vivo.tipo === "touch") cancelarTrazo();
      arrastre = null;
      const c = centroDeToques();
      gesto = { ...c, zoom, sl: zona().scrollLeft, st: zona().scrollTop };
      return;
    }
    if (soloLapiz) { arrastre = { x: e.clientX, y: e.clientY, sl: zona().scrollLeft, st: zona().scrollTop }; return; }
  } else if (e.pointerType === "mouse" && e.button !== 0) return;
  if (e.pointerType === "pen" && !soloLapiz) activarSoloLapiz(true);
  if (vivo || borrando) return;
  e.preventDefault();
  try { zona().setPointerCapture(e.pointerId); } catch { /* un puntero que ya se soltó */ }
  if (herr === "borrador" || (e.pointerType === "pen" && (e.buttons & 32))) {
    borrando = { id: e.pointerId, quitados: [], donde: null };
    borrarEn(e);
    return;
  }
  empezarTrazo(e);
}
function alMover(e) {
  if (!hoja) return;
  if (e.pointerType === "touch" && toques.has(e.pointerId)) {
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const z = zona();
    if (gesto && toques.size >= 2) {
      const c = centroDeToques();
      const r = z.getBoundingClientRect();
      const s0 = ajuste * gesto.zoom;
      const px = (gesto.cx - r.left + gesto.sl) / s0, py = (gesto.cy - r.top + gesto.st) / s0;
      zoom = entre(gesto.zoom * (c.d / Math.max(1, gesto.d)), 1, ZOOM_MAX);
      tamanoHoja();
      z.scrollLeft = px * escala() - (c.cx - r.left);
      z.scrollTop = py * escala() - (c.cy - r.top);
      repintar();
      return;
    }
    if (arrastre) {
      z.scrollLeft = arrastre.sl - (e.clientX - arrastre.x);
      z.scrollTop = arrastre.st - (e.clientY - arrastre.y);
      return;
    }
  }
  if (borrando && e.pointerId === borrando.id) {
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) borrarEn(ev);
    return;
  }
  if (!vivo || e.pointerId !== vivo.id) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const ev of evs.length ? evs : [e]) agregarPunto(ev);
  repintarVivo();
}
function alSubir(e) {
  if (e.pointerType === "touch") {
    toques.delete(e.pointerId);
    if (toques.size < 2) gesto = null;
    if (!toques.size) arrastre = null;
  }
  if (borrando && e.pointerId === borrando.id) { terminarBorrado(); return; }
  if (vivo && e.pointerId === vivo.id) {
    if (e.type === "pointercancel") cancelarTrazo(); else terminarTrazo();
  }
}

function activarSoloLapiz(automatico = false) {
  soloLapiz = true;
  localStorage.setItem("ucoral.manoSoloLapiz", "1");
  $("maSoloLapiz").checked = true;
  if (automatico) estado("Detecté un lápiz: ahora con el dedo te mueves por la hoja y la palma no raya. Lo cambias en «Más».");
}

// ---------- Herramientas ----------
function pintarHerramientas() {
  document.querySelectorAll("#dlgMano [data-herr]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.herr === herr)));
  const caja = $("maColores");
  const lista = herr === "marca" ? MARCAS : TINTAS;
  const nombres = { tinta: "Negro", azul: "Azul", rojo: "Rojo", verde: "Verde", amarillo: "Amarillo", rosa: "Rosa", celeste: "Celeste" };
  caja.hidden = herr === "borrador";
  caja.innerHTML = Object.entries(lista).map(([id, c]) => `<button type="button" class="mano-color" data-color="${id}" style="--c:${c}" aria-pressed="${colores[herr] === id}" aria-label="${nombres[id]}" title="${nombres[id]}"></button>`).join("");
  $("maGrosores").hidden = herr !== "pluma";
  document.querySelectorAll("#maGrosores [data-tamano]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.tamano) === tamano)));
}

// ---------- Abrir y cerrar ----------
// Abre una hoja del apunte (o una nueva). consulta: lo que se buscó, para resaltarlo en tu letra.
export function abrirMano(n, indice = null, consulta = "") {
  nota = n;
  esNueva = indice === null || !(n.hojas || [])[indice];
  const d = $("dlgMano");
  d.showModal();
  if (esNueva) {
    const ancho = zona().clientWidth || window.innerWidth;
    hoja = nuevaHoja(renglonPara(ancho));
    hoja.alto = Math.min(ALTO_MAXIMO, Math.max(hoja.alto, Math.ceil((zona().clientHeight || 0) / (ancho / ANCHO) / 10) * 10));
  } else hoja = n.hojas[indice];
  trazos = hoja.trazos.map(t => preparar(trazoDeGuardado(t)));
  deshacer = []; rehacer = []; vivo = null; borrando = null; arrastre = null; gesto = null; toques.clear();
  pendiente = trazosPendientes = false; version++;
  zoom = 1;
  const terminos = sinAcentos(consulta).split(/\s+/).filter(Boolean);
  resaltes = terminos.length ? cajasQueCoinciden(hoja, terminos) : [];
  $("maDeshacer").disabled = $("maRehacer").disabled = true;
  $("maSoloLapiz").checked = soloLapiz;
  d.querySelectorAll('input[name="maPapel"]').forEach(r => { r.checked = r.value === hoja.fondo; });
  $("maMenu").hidden = true;
  $("maMas").setAttribute("aria-expanded", "false");
  $("maTexto").value = hoja.texto;
  $("maTextoCaja").open = false;
  mostrarTexto();
  estado(esNueva ? "Escribe con el lápiz, el dedo o el mouse. Con dos dedos te mueves y acercas." : resaltes.length ? `Resalté ${resaltes.length === 1 ? "lo que buscaste" : resaltes.length + " lugares con lo que buscaste"}.` : "");
  pintarHerramientas();
  medir();
  zona().scrollTop = 0; zona().scrollLeft = 0;
  if (resaltes.length) zona().scrollTop = Math.max(0, resaltes[0].y * escala() - zona().clientHeight / 3);
  repintar();
  $("maListo").focus();
}

function cerrar() {
  const d = $("dlgMano");
  if (vivo) terminarTrazo();
  if (!trazos.length && (nota.hojas || []).includes(hoja)) pendiente = trazosPendientes = true;   // la borraste toda: se quita del apunte
  guardar();
  clearTimeout(tLeer);
  const n = nota, h = hoja;
  hoja = null; trazos = []; resaltes = [];
  if (d.open) d.close();
  if (n && h && (n.hojas || []).includes(h) && puedeLeerseYa(h)) leerEnFondo(n, h).catch(() => {});
  dep.alCerrar(n);
}

// La hoja como archivo SVG (formato abierto: se abre en cualquier navegador o programa de dibujo)
async function descargarSvg() {
  guardar();
  const svg = svgDeHoja({ ...hoja, trazos: trazos.map(trazoGuardado) }, { titulo: hoja.texto.split("\n")[0] || "Hoja a mano" });
  const nombre = ((nota.titulo || "Hoja a mano").replace(/[\\/:*?"<>|]+/g, " ").trim() || "Hoja a mano") + ".svg";
  try {
    const r = await guardarArchivo(new Blob([svg], { type: "image/svg+xml" }), nombre, "image/svg+xml");
    if (r.motivo === "sin-plugin") dep.avisar(SIN_PLUGIN);
  } catch (e) { console.error(e); dep.avisar("No se pudo guardar la hoja."); }
}

export function iniciarMano(deps) {
  dep = deps;
  const z = zona();
  z.addEventListener("pointerdown", alBajar);
  z.addEventListener("pointermove", alMover);
  z.addEventListener("pointerup", alSubir);
  z.addEventListener("pointercancel", alSubir);
  z.addEventListener("lostpointercapture", e => { if (vivo && e.pointerId === vivo.id) terminarTrazo(); });
  z.addEventListener("scroll", () => repintar(), { passive: true });
  z.addEventListener("wheel", e => {
    if (!e.ctrlKey || !hoja) return;
    e.preventDefault();
    zoomEn(e.clientX, e.clientY, zoom * Math.exp(-e.deltaY * 0.002));
  }, { passive: false });
  z.addEventListener("contextmenu", e => e.preventDefault());
  if (window.ResizeObserver) new ResizeObserver(() => { if (hoja) { medir(); repintar(); } }).observe(z);

  const d = $("dlgMano");
  d.addEventListener("cancel", e => { e.preventDefault(); cerrar(); });
  d.addEventListener("keydown", e => {
    if (e.target === $("maTexto")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? rehacerUno() : deshacerUno(); }
    else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); rehacerUno(); }
  });
  $("maListo").addEventListener("click", cerrar);
  $("maDeshacer").addEventListener("click", deshacerUno);
  $("maRehacer").addEventListener("click", rehacerUno);
  d.querySelectorAll("[data-herr]").forEach(b => b.addEventListener("click", () => { herr = b.dataset.herr; pintarHerramientas(); }));
  $("maColores").addEventListener("click", e => {
    const b = e.target.closest("[data-color]");
    if (!b) return;
    colores[herr === "marca" ? "marca" : "pluma"] = b.dataset.color;
    pintarHerramientas();
  });
  $("maGrosores").addEventListener("click", e => {
    const b = e.target.closest("[data-tamano]");
    if (!b) return;
    tamano = Number(b.dataset.tamano);
    pintarHerramientas();
  });
  $("maMas").addEventListener("click", () => {
    const abrir = $("maMenu").hidden;
    $("maMenu").hidden = !abrir;
    $("maMas").setAttribute("aria-expanded", String(abrir));
  });
  d.querySelectorAll('input[name="maPapel"]').forEach(r => r.addEventListener("change", () => {
    if (!r.checked || !hoja) return;
    hoja.fondo = r.value;
    pendiente = true; guardar();
    repintar();
  }));
  $("maSoloLapiz").addEventListener("change", e => {
    soloLapiz = e.target.checked;
    localStorage.setItem("ucoral.manoSoloLapiz", soloLapiz ? "1" : "0");
  });
  $("maAcercar").addEventListener("click", () => { const r = zona().getBoundingClientRect(); zoomEn(r.left + r.width / 2, r.top + r.height / 2, zoom * 1.4); });
  $("maAlejar").addEventListener("click", () => { const r = zona().getBoundingClientRect(); zoomEn(r.left + r.width / 2, r.top + r.height / 2, zoom / 1.4); });
  $("maSvg").addEventListener("click", descargarSvg);
  $("maLimpiar").addEventListener("click", () => { $("maMenu").hidden = true; $("maMas").setAttribute("aria-expanded", "false"); limpiarTodo(); });
  $("maLeer").addEventListener("click", () => { if (hoja) hoja.corregido = false; leerAhora(true); });
  $("maTexto").addEventListener("input", e => {
    if (!hoja) return;
    hoja.texto = e.target.value;
    hoja.corregido = !!e.target.value.trim();
    pendiente = true;
    clearTimeout(tGuardar);
    tGuardar = setTimeout(guardar, 600);
  });
  $("maTextoCaja").addEventListener("toggle", () => { if ($("maTextoCaja").open && hoja && trazos.length && (pendiente || hoja.leida < hoja.editada)) leerAhora(false); });
}
