// Hojas escritas a mano: cómo se guardan los trazos, cómo se dibujan (en la hoja, en la lista y en SVG)
// y cómo se busca dentro de tu letra. Sin pantalla: lo usan js/mano.js, la lista, la búsqueda y las pruebas.
import { getStroke } from "./vendor/perfect-freehand.js";

// La hoja mide 1000 de ancho (en «unidades»); el alto crece mientras escribes
export const ANCHO = 1000;
export const ALTO_INICIAL = 1414;          // como una hoja carta/A4 parada
export const ALTO_MAXIMO = 1414 * 4;
export const CRECE = 707;                  // cuánto crece la hoja al escribir cerca del final
const PRECISION = 2;                       // se guarda cada medio punto
const NIVELES = 20;                        // 20 niveles de presión
const MAX_TRAZOS = 4000, MAX_PUNTOS = 6000;

// Colores con nombre (se guardan por nombre, así se pueden ajustar sin tocar las notas)
export const TINTAS = { tinta: "#1f2a37", azul: "#1d5fbf", rojo: "#c0392b", verde: "#1e8a5a" };
export const MARCAS = { amarillo: "#ffd43b", verde: "#69db7c", rosa: "#f783ac", celeste: "#74c0fc" };
export const PAPELES = { renglones: "Renglones", cuadricula: "Cuadrícula", lisa: "Lisa" };
export const PAPEL = "#fffdf7", RAYA = "#c7d4e2", MARGEN = "#f1b5ad";

const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const entre = (v, a, b) => Math.min(b, Math.max(a, v));
const numero = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
export const sinAcentos = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// El renglón depende de la pantalla en que empiezas la hoja: en el celular se escribe con el dedo y más grande
export function renglonPara(anchoPantalla) {
  const escala = Math.max(1, anchoPantalla) / ANCHO;
  return Math.round(entre(32 / escala, 45, 90) / 5) * 5;
}

export function nuevaHoja(renglon = 50, fondo = "renglones") {
  const ahora = Date.now();
  return { id: nuevoId(), creada: ahora, editada: ahora, fondo, renglon, alto: ALTO_INICIAL, trazos: [], texto: "", palabras: [], leida: 0, corregido: false };
}

// ---------- Guardar los puntos ----------
// En memoria un trazo es { h: "pluma"|"marca", c: color, g: grosor, p: [[x, y, presión], …] }.
// Guardado, sus puntos van en enteros y cada uno como diferencia del anterior: [x0, y0, z0, dx1, dy1, dz1, …].
export function codificar(puntos) {
  const r = [];
  let px = 0, py = 0, pz = 0;
  puntos.forEach(([x, y, z], i) => {
    const qx = Math.round(x * PRECISION), qy = Math.round(y * PRECISION), qz = Math.round(entre(numero(z, 0.5), 0, 1) * NIVELES);
    if (i === 0) r.push(qx, qy, qz); else r.push(qx - px, qy - py, qz - pz);
    px = qx; py = qy; pz = qz;
  });
  return r;
}
export function decodificar(d) {
  const r = [];
  let x = 0, y = 0, z = 0;
  for (let i = 0; i + 2 < d.length; i += 3) {
    x += d[i]; y += d[i + 1]; z += d[i + 2];
    r.push([x / PRECISION, y / PRECISION, z / NIVELES]);
  }
  return r;
}

// Quita puntos que no cambian la forma (Ramer–Douglas–Peucker, contando también la presión). Deja al menos un punto
// cada «largo» unidades: perfect-freehand necesita puntos a lo largo del trazo para respetar la presión.
export function simplificar(puntos, tolerancia = 0.35, pesoPresion = 4, largo = 10) {
  if (puntos.length <= 2) return puntos.slice();
  const quedan = new Uint8Array(puntos.length);
  quedan[0] = quedan[puntos.length - 1] = 1;
  const pila = [[0, puntos.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    const A = puntos[a], B = puntos[b];
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = (B[2] - A[2]) * pesoPresion;
    const largo2 = dx * dx + dy * dy + dz * dz;
    let peor = -1, lejos = 0;
    for (let i = a + 1; i < b; i++) {
      const P = puntos[i];
      const px = P[0] - A[0], py = P[1] - A[1], pz = (P[2] - A[2]) * pesoPresion;
      let t = largo2 ? (px * dx + py * dy + pz * dz) / largo2 : 0;
      t = entre(t, 0, 1);
      const ex = px - t * dx, ey = py - t * dy, ez = pz - t * dz;
      const d = ex * ex + ey * ey + ez * ez;
      if (d > lejos) { lejos = d; peor = i; }
    }
    if (peor !== -1 && lejos > tolerancia * tolerancia) { quedan[peor] = 1; pila.push([a, peor], [peor, b]); }
    else if (b - a > 1 && Math.hypot(dx, dy) > largo) { const m = (a + b) >> 1; quedan[m] = 1; pila.push([a, m], [m, b]); }
  }
  return puntos.filter((_, i) => quedan[i]);
}

export const trazoGuardado = t => ({ h: t.h, c: t.c, g: Math.round(t.g * 10) / 10, p: codificar(t.p) });
export const trazoDeGuardado = t => ({ h: t.h, c: t.c, g: t.g, p: decodificar(t.p) });

// Deja una hoja guardada con todos sus campos y sin nada raro (copias viejas, importadas o de la nube)
export function limpiarHojas(xs) {
  return (Array.isArray(xs) ? xs : []).filter(h => h && typeof h === "object").slice(0, 50).map(h => {
    const renglon = entre(Math.round(numero(h.renglon, 50)), 30, 120);
    const alto = entre(Math.round(numero(h.alto, ALTO_INICIAL)), 400, ALTO_MAXIMO);
    const trazos = (Array.isArray(h.trazos) ? h.trazos : []).slice(0, MAX_TRAZOS).filter(t => t && Array.isArray(t.p) && t.p.length >= 3).map(t => {
      const p = t.p.slice(0, MAX_PUNTOS * 3);
      return {
        h: t.h === "marca" ? "marca" : "pluma",
        c: String((t.h === "marca" ? MARCAS : TINTAS)[t.c] ? t.c : t.h === "marca" ? "amarillo" : "tinta"),
        g: entre(numero(t.g, 3), 0.5, 80),
        p: p.slice(0, p.length - (p.length % 3)).map(v => Math.round(numero(v)))
      };
    });
    const palabras = (Array.isArray(h.palabras) ? h.palabras : []).slice(0, 2000).filter(w => w && String(w.t || "").trim()).map(w => ({
      t: String(w.t).trim().slice(0, 60),
      x: Math.round(numero(w.x)), y: Math.round(numero(w.y)), w: Math.max(0, Math.round(numero(w.w))), h: Math.max(0, Math.round(numero(w.h)))
    }));
    return {
      id: String(h.id || nuevoId()).slice(0, 80),
      creada: numero(h.creada), editada: numero(h.editada, numero(h.creada)),
      fondo: PAPELES[h.fondo] ? h.fondo : "renglones", renglon, alto, trazos,
      texto: String(h.texto || "").slice(0, 20000), palabras,
      leida: numero(h.leida), corregido: !!h.corregido
    };
  });
}

// ---------- Dibujar ----------
// El contorno de un trazo: perfect-freehand le da su grosor según la presión de cada punto
export function contorno(t, ultimo = true) {
  const marca = t.h === "marca";
  return getStroke(t.p, {
    size: t.g, thinning: marca ? 0 : 0.6, smoothing: 0.55, streamline: marca ? 0.55 : 0.4,
    simulatePressure: false, last: ultimo,
    start: { cap: true, taper: 0 }, end: { cap: true, taper: 0 }
  });
}

// El contorno como ruta de SVG (también sirve para Path2D), con curvas suaves entre los puntos
export function ruta(pts) {
  const n = pts.length;
  if (!n) return "";
  if (n < 3) { const [x, y] = pts[0]; return `M${f(x)} ${f(y)}h0.1Z`; }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}Q`;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    d += `${f(a[0])} ${f(a[1])} ${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)} `;
  }
  return d.trimEnd() + "Z";
}
const f = v => (Math.round(v * 10) / 10).toString();

// La caja que ocupa un trazo (con su grosor)
export function cajaDe(t) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of t.p) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  const m = t.g / 2;
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
}

// Hasta dónde hay algo escrito (para recortar la vista previa)
export function contenido(trazos) {
  if (!trazos.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of trazos) { const c = t.caja || cajaDe(t); x0 = Math.min(x0, c.x0); y0 = Math.min(y0, c.y0); x1 = Math.max(x1, c.x1); y1 = Math.max(y1, c.y1); }
  return { x0, y0, x1, y1 };
}

// Las rayas del papel entre y0 y y1 (en unidades de la hoja)
export function rayas(fondo, renglon, y0, y1, ancho = ANCHO) {
  const r = [];
  if (fondo === "renglones") {
    for (let y = Math.ceil(Math.max(renglon * 2, y0) / renglon) * renglon; y <= y1; y += renglon) r.push({ x0: 0, y0: y, x1: ancho, y1: y });
  } else if (fondo === "cuadricula") {
    const paso = renglon / 2;
    for (let y = Math.ceil(y0 / paso) * paso; y <= y1; y += paso) r.push({ x0: 0, y0: y, x1: ancho, y1: y });
    for (let x = paso; x < ancho; x += paso) r.push({ x0: x, y0: Math.max(0, y0), x1: x, y1 });
  }
  return r;
}

// La hoja como SVG: para las vistas previas, para «Descargar SVG», para el PDF y para compartir.
// recorte: { x0, y0, x1, y1 } en unidades (sin él, la hoja completa); resaltes: cajas de lo que se buscó.
export function svgDeHoja(hoja, { recorte = null, resaltes = [], papel = true, ancho = null, titulo = "" } = {}) {
  const trazos = hoja.trazos.map(t => (Array.isArray(t.p[0]) ? t : trazoDeGuardado(t)));
  const v = recorte || { x0: 0, y0: 0, x1: ANCHO, y1: hoja.alto };
  const w = v.x1 - v.x0, h = v.y1 - v.y0;
  const partes = [];
  if (papel) {
    partes.push(`<rect x="${f(v.x0)}" y="${f(v.y0)}" width="${f(w)}" height="${f(h)}" fill="${PAPEL}"/>`);
    const rs = rayas(hoja.fondo, hoja.renglon, v.y0, v.y1);
    if (rs.length) partes.push(`<path d="${rs.map(r => `M${f(r.x0)} ${f(r.y0)}L${f(r.x1)} ${f(r.y1)}`).join("")}" stroke="${RAYA}" stroke-width="1" fill="none"/>`);
    if (hoja.fondo === "renglones") partes.push(`<path d="M${hoja.renglon * 1.6} ${f(v.y0)}V${f(v.y1)}" stroke="${MARGEN}" stroke-width="1.2" fill="none"/>`);
  }
  for (const r of resaltes) partes.push(`<rect x="${f(r.x - 4)}" y="${f(r.y - 3)}" width="${f(r.w + 8)}" height="${f(r.h + 6)}" rx="6" fill="#ffd43b" fill-opacity=".55"/>`);
  for (const t of trazos) if (t.h === "marca") partes.push(`<path d="${ruta(contorno(t))}" fill="${MARCAS[t.c] || MARCAS.amarillo}" fill-opacity=".42"/>`);
  for (const t of trazos) if (t.h !== "marca") partes.push(`<path d="${ruta(contorno(t))}" fill="${TINTAS[t.c] || TINTAS.tinta}"/>`);
  const medida = ancho ? ` width="${ancho}" height="${Math.round(ancho * h / w)}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(v.x0)} ${f(v.y0)} ${f(w)} ${f(h)}"${medida}>${titulo ? `<title>${escaparXml(titulo)}</title>` : ""}${partes.join("")}</svg>`;
}
const escaparXml = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Lo escrito con un margen, para la vista previa (al menos un par de renglones de alto)
export function recorteVistaPrevia(hoja, maxAlto = 700) {
  const c = contenido(hoja.trazos.map(t => (Array.isArray(t.p[0]) ? t : trazoDeGuardado(t))));
  if (!c) return null;
  const m = hoja.renglon * 0.6;
  const y0 = Math.max(0, c.y0 - m), y1 = Math.min(hoja.alto, Math.max(c.y1 + m, y0 + hoja.renglon * 2.5));
  return { x0: 0, y0, x1: ANCHO, y1: Math.min(y1, y0 + maxAlto) };
}

// ---------- Renglones (para leer la letra un renglón a la vez) ----------
const mediana = xs => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// Agrupa los trazos de pluma en renglones. Devuelve [{ trazos: [índices], caja }], de arriba abajo.
export function renglones(trazos) {
  const datos = [];
  trazos.forEach((t, i) => {
    if (t.h === "marca" || !t.p.length) return;
    const c = cajaDe(t);
    datos.push({ i, c, cy: (c.y0 + c.y1) / 2, alto: c.y1 - c.y0, ancho: c.x1 - c.x0 });
  });
  if (!datos.length) return [];
  const medAlto = Math.max(4, mediana(datos.map(d => Math.max(d.alto, d.ancho * 0.6))));
  const grande = d => d.alto >= medAlto * 0.35 || d.ancho >= medAlto * 0.8;
  // Los dibujos que ocupan varios renglones no se leen como texto
  const altos = d => d.alto > medAlto * 3.2;
  const base = datos.filter(d => grande(d) && !altos(d)).sort((a, b) => a.cy - b.cy);
  const chicos = datos.filter(d => !grande(d));
  const salto = Math.max(10, medAlto * 0.55);
  const grupos = [];
  for (const d of base) {
    const g = grupos[grupos.length - 1];
    if (g && d.cy - g.ultimo <= salto) { g.ds.push(d); g.ultimo = d.cy; } else grupos.push({ ds: [d], ultimo: d.cy });
  }
  let r = grupos.map(g => {
    const caja = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const d of g.ds) { caja.x0 = Math.min(caja.x0, d.c.x0); caja.y0 = Math.min(caja.y0, d.c.y0); caja.x1 = Math.max(caja.x1, d.c.x1); caja.y1 = Math.max(caja.y1, d.c.y1); }
    return { ds: g.ds, trazos: g.ds.map(d => d.i), caja };
  });
  // Un solo trazo mucho más alto que la letra y casi tan ancho como alto (un círculo, una flecha hacia abajo): es dibujo
  r = r.filter(g => !(g.ds.length === 1 && g.ds[0].alto > medAlto * 1.8 && g.ds[0].ancho < g.ds[0].alto * 2.5));
  // Un «renglón» de puros trazos chiquitos (los puntos de las íes de un título grande): va con el renglón de al lado
  const altoDe = g => g.caja.y1 - g.caja.y0;
  for (const g of [...r]) {
    if (altoDe(g) >= medAlto * 0.6 || r.length < 2) continue;
    let mejor = null, dist = Infinity;
    for (const o of r) {
      if (o === g || altoDe(o) < medAlto * 0.6) continue;
      const dd = g.caja.y1 < o.caja.y0 ? o.caja.y0 - g.caja.y1 : g.caja.y0 > o.caja.y1 ? g.caja.y0 - o.caja.y1 : 0;
      if (dd < dist) { dist = dd; mejor = o; }
    }
    if (mejor && dist <= medAlto * 0.9) {
      mejor.trazos.push(...g.trazos);
      mejor.caja = { x0: Math.min(mejor.caja.x0, g.caja.x0), y0: Math.min(mejor.caja.y0, g.caja.y0), x1: Math.max(mejor.caja.x1, g.caja.x1), y1: Math.max(mejor.caja.y1, g.caja.y1) };
      r = r.filter(o => o !== g);
    }
  }
  // Puntos de la i, acentos y comas: al renglón más cercano (si está cerca)
  for (const d of chicos) {
    let mejor = null, dist = Infinity;
    for (const g of r) {
      const dd = d.cy < g.caja.y0 ? g.caja.y0 - d.cy : d.cy > g.caja.y1 ? d.cy - g.caja.y1 : 0;
      if (dd < dist) { dist = dd; mejor = g; }
    }
    if (mejor && dist <= medAlto * 0.9) {
      mejor.trazos.push(d.i);
      mejor.caja = { x0: Math.min(mejor.caja.x0, d.c.x0), y0: Math.min(mejor.caja.y0, d.c.y0), x1: Math.max(mejor.caja.x1, d.c.x1), y1: Math.max(mejor.caja.y1, d.c.y1) };
    }
  }
  for (const g of r) g.trazos.sort((a, b) => a - b);
  return r.map(({ trazos: ts, caja }) => ({ trazos: ts, caja }));
}

// Una huella corta de un renglón: si no cambió, no se vuelve a leer
export function huella(trazos) {
  let h = 2166136261;
  for (const t of trazos) for (const v of (Array.isArray(t.p[0]) ? codificar(t.p) : t.p)) { h ^= v & 0xffff; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ":" + trazos.length;
}

// ---------- Lo que se leyó ----------
const LETRAS = /[a-záéíóúüñ0-9]/i;

// Junta las palabras leídas de varias maneras: se queda con una por palabra y lugar (la más segura)
export function juntarPalabras(listas, minConfianza = 20) {
  const todas = listas.flat().filter(w => w && w.t && LETRAS.test(w.t) && (w.conf ?? 100) >= minConfianza);
  todas.sort((a, b) => (b.conf ?? 100) - (a.conf ?? 100));
  const r = [];
  for (const w of todas) {
    const t = limpiarPalabra(w.t);
    if (!t || (t.length < 2 && !/\d/.test(t))) continue;
    const igual = r.find(o => sinAcentos(o.t) === sinAcentos(t) && traslape(o, w) > 0.3);
    if (!igual) r.push({ t, x: Math.round(w.x), y: Math.round(w.y), w: Math.round(w.w), h: Math.round(w.h) });
  }
  return r.sort((a, b) => a.y - b.y || a.x - b.x);
}
const limpiarPalabra = t => String(t).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
function traslape(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const menor = Math.min(a.w * a.h, b.w * b.h) || 1;
  return (x * y) / menor;
}

// Todo lo que se puede buscar de las hojas de un apunte: lo que leíste (o corregiste) y las otras lecturas
export function textoDeHojas(hojas) {
  return (hojas || []).map(h => [h.texto, ...(h.palabras || []).map(w => w.t)].join(" ")).join("\n");
}

// ¿Se parece? Para buscar en tu letra aunque el lector se haya equivocado en una o dos letras
export function distancia(a, b, tope = 3) {
  if (Math.abs(a.length - b.length) > tope) return tope + 1;
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(previa[j] + 1, fila[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (fila[j] < menor) menor = fila[j];
    }
    if (menor > tope) return tope + 1;
    previa = fila;
  }
  return previa[b.length];
}
export const tolerancia = termino => termino.length >= 8 ? 2 : termino.length >= 5 ? 1 : 0;
export function parecida(termino, palabra) {
  const tol = tolerancia(termino);
  if (!tol) return false;
  if (palabra.includes(termino)) return true;
  if (distancia(termino, palabra, tol) <= tol) return true;
  // La palabra leída pegada a otra («1al», «elviernes»): el término dentro de un pedazo del mismo largo
  if (palabra.length > termino.length + tol) {
    for (let i = 0; i + termino.length <= palabra.length; i++) if (distancia(termino, palabra.slice(i, i + termino.length), tol) <= tol) return true;
  }
  return false;
}
export const palabrasDe = texto => sinAcentos(texto).split(/[^a-zñ0-9]+/).filter(Boolean);

// ¿Aparece el término en la letra de estas hojas (igual o parecido)?
export function enLaLetra(hojas, termino) {
  if (!hojas || !hojas.length) return false;
  const ws = palabrasDe(textoDeHojas(hojas));
  return ws.some(w => w.includes(termino) || parecida(termino, w));
}

// Las cajas de las palabras de la hoja que coinciden con lo que se buscó (para resaltarlas en tu letra)
export function cajasQueCoinciden(hoja, terminos) {
  if (!terminos.length) return [];
  const r = [];
  for (const w of hoja.palabras || []) {
    const ws = palabrasDe(w.t);
    if (ws.some(x => terminos.some(t => x.includes(t) || parecida(t, x)))) r.push(w);
  }
  return r;
}

// ---------- Vistas previas ----------
// La hoja como imagen (SVG en un data: URL), recortada a lo escrito. Se guarda en memoria mientras la hoja no cambie.
const vistas = new Map();
export function imagenDeHoja(hoja, { maxAlto = 420, resaltes = [] } = {}) {
  const clave = `${hoja.id}:${hoja.editada}:${hoja.trazos.length}:${hoja.fondo}:${maxAlto}:${resaltes.map(r => r.x + "," + r.y).join(";")}`;
  let url = vistas.get(clave);
  if (!url) {
    let recorte = recorteVistaPrevia(hoja, maxAlto);
    // Si hay algo resaltado fuera de la vista previa, se recorta alrededor de lo encontrado
    const r = resaltes[0];
    if (recorte && r && (r.y < recorte.y0 || r.y + r.h > recorte.y1)) {
      const y0 = Math.max(0, r.y - hoja.renglon * 1.5);
      recorte = { ...recorte, y0, y1: Math.min(hoja.alto, y0 + maxAlto) };
    }
    url = recorte ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgDeHoja(hoja, { recorte, resaltes })) : "";
    if (vistas.size > 300) vistas.clear();
    vistas.set(clave, url);
  }
  return url;
}

// Para compartir e imprimir: la hoja completa a lo ancho, hasta donde hay algo escrito
export function imagenCompleta(hoja) {
  const c = contenido(hoja.trazos.map(t => (Array.isArray(t.p[0]) ? t : trazoDeGuardado(t))));
  if (!c) return "";
  const recorte = { x0: 0, y0: 0, x1: ANCHO, y1: Math.min(hoja.alto, c.y1 + hoja.renglon) };
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgDeHoja(hoja, { recorte }));
}

// Lo que dice la hoja, para quien usa lector de pantalla
export const descripcionDeHoja = (hoja, i = 0) => {
  const t = String(hoja.texto || "").replace(/\s+/g, " ").trim();
  return `Hoja a mano ${i + 1}` + (t ? `: ${t.length > 160 ? t.slice(0, 157) + "…" : t}` : "");
};

// Solo imágenes que vienen como data: (fotos y hojas): nada de direcciones de afuera ni código metido en el atributo.
// Una imagen de verdad (base64, o el SVG de una hoja ya codificado) nunca trae comillas, < > ni espacios.
export const esImagenSegura = src => typeof src === "string" && /^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(src) && !/["<>\s]/.test(src);
