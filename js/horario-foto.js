// Horario desde una foto. Todo corre en tu aparato: la foto no sale de él.
// Solo se descargan, la primera vez, el lector de texto y el paquete de español.
const LECTOR = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const IDIOMA = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/spa/4.0.0_best_int";

let lector = null;

function cargarScript(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => mal(new Error("No se pudo cargar el lector"));
    document.head.appendChild(s);
  });
}

async function obtenerLector() {
  if (!window.Tesseract) await cargarScript(LECTOR);
  if (!lector) lector = await window.Tesseract.createWorker("spa", 1, { langPath: IDIOMA });
  return lector;
}

// Reduce la foto para leerla rápido en celulares (las posiciones relativas no cambian)
export async function reducirFoto(archivo, ancho = 1600) {
  const img = await createImageBitmap(archivo);
  const k = Math.min(1, ancho / img.width);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, "image/jpeg", 0.92));
}

// Cada palabra con su posición (centro x, centro y, alto). Sirve con o sin bloques en la respuesta.
export function palabrasDeResultado(data) {
  let lista = Array.isArray(data.words) && data.words.length ? data.words : [];
  if (!lista.length) for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) lista.push(...(l.words || []));
  return lista.filter(p => p.bbox && p.text).map(p => ({
    texto: p.text, x: (p.bbox.x0 + p.bbox.x1) / 2, y: (p.bbox.y0 + p.bbox.y1) / 2, h: p.bbox.y1 - p.bbox.y0
  }));
}

export async function leerPalabras(imagen) {
  const w = await obtenerLector();
  const { data } = await w.recognize(imagen, {}, { blocks: true });
  return palabrasDeResultado(data);
}

// ---------- Análisis del horario (puro: no toca la página) ----------
const quita = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const PREFIJOS_DIA = [["dom", 0], ["lun", 1], ["mar", 2], ["mie", 3], ["jue", 4], ["vie", 5], ["sab", 6]];
const diaDe = texto => { const t = quita(texto).replace(/[^a-z]/g, ""); const f = t.length >= 3 && PREFIJOS_DIA.find(([p]) => t.startsWith(p)); return f ? f[1] : null; };
const esHora = texto => /^\d{1,2}[:.h]\d{2}$/.test(String(texto).replace(/\s/g, ""));
const horasEn = texto => [...String(texto).matchAll(/(\d{1,2})\s*[:.h]\s*(\d{2})/g)].map(m => `${String(+m[1]).padStart(2, "0")}:${m[2]}`).filter(h => +h.slice(0, 2) < 24);
const aMinutos = h => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const aHora = min => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const mediana = xs => { const o = [...xs].sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : 0; };

// Encabezado con los días (la línea con más días), columnas por posición y horas a la izquierda.
// Cada bloque de texto dentro de una columna es una clase; si trae dos horas, esas son el horario.
export function parsearHorario(palabras) {
  const ps = (palabras || []).filter(p => p.texto && String(p.texto).trim());
  const alto = mediana(ps.map(p => p.h)) || 20;
  const lineas = [];
  for (const p of ps.filter(p => diaDe(p.texto) !== null).sort((a, b) => a.y - b.y)) {
    const l = lineas.find(q => Math.abs(q.y - p.y) < alto * 0.8);
    if (l) l.items.push(p); else lineas.push({ y: p.y, items: [p] });
  }
  const cab = lineas.map(l => ({ y: l.y, items: l.items.filter((p, i) => l.items.findIndex(q => diaDe(q.texto) === diaDe(p.texto)) === i) }))
    .sort((a, b) => b.items.length - a.items.length)[0];
  if (!cab || cab.items.length < 2) return [];
  const cols = cab.items.map(p => ({ dia: diaDe(p.texto), x: p.x })).sort((a, b) => a.x - b.x);
  const sep = cols.length > 1 ? (cols.at(-1).x - cols[0].x) / (cols.length - 1) : 150;
  const enColumna = x => cols.reduce((m, c) => Math.abs(c.x - x) < Math.abs(m.x - x) ? c : m);
  const izquierda = cols[0].x - sep * 0.3;
  const etiquetas = ps.filter(p => esHora(p.texto) && p.x < izquierda)
    .map(p => ({ y: p.y, hora: horasEn(p.texto)[0] })).filter(e => e.hora).sort((a, b) => a.y - b.y);
  const porDia = new Map();
  for (const p of ps) {
    if (p.y < cab.y + alto * 0.8) continue;
    if (esHora(p.texto) && p.x < izquierda) continue;
    const c = enColumna(p.x);
    if (Math.abs(c.x - p.x) > sep * 0.6) continue;
    if (!porDia.has(c.dia)) porDia.set(c.dia, []);
    porDia.get(c.dia).push(p);
  }
  const resultado = [];
  for (const [dia, lista] of porDia) {
    lista.sort((a, b) => a.y - b.y || a.x - b.x);
    const grupos = [];
    for (const p of lista) {
      const g = grupos.at(-1);
      if (g && p.y - g.at(-1).y <= alto * 1.6) g.push(p); else grupos.push([p]);
    }
    for (const g of grupos) {
      const top = g[0].y - alto / 2, bot = g.at(-1).y + alto / 2;
      const texto = g.map(p => p.texto).join(" ");
      const horas = horasEn(texto);
      let inicio = horas[0];
      if (!inicio) {
        const arriba = etiquetas.filter(e => e.y <= top + alto).at(-1);
        inicio = arriba ? arriba.hora : (etiquetas[0] ? etiquetas[0].hora : "07:00");
      }
      let fin = horas[1];
      if (!fin) {
        const abajo = etiquetas.find(e => e.y >= bot - alto);
        fin = abajo && aMinutos(abajo.hora) > aMinutos(inicio) ? abajo.hora : aHora(aMinutos(inicio) + 60);
      }
      if (aMinutos(fin) <= aMinutos(inicio)) fin = aHora(aMinutos(inicio) + 60);
      const tokens = texto.replace(/\d{1,2}\s*[:.h]\s*\d{2}/g, " ").replace(/\s*[-–]\s*(?=\s|$)/g, " ").split(/\s+/).filter(Boolean);
      let salon = "";
      const resto = [];
      for (let k = 0; k < tokens.length; k++) {
        const t = tokens[k];
        if (!salon && /^[A-Za-z]{1,3}-\d{1,4}$/.test(t)) { salon = t; continue; }
        if (!salon && /^lab\.?$/i.test(t) && /^\d{1,3}$/.test(tokens[k + 1] || "")) { salon = `Lab ${tokens[k + 1]}`; k++; continue; }
        resto.push(t);
      }
      const nombre = resto.join(" ").replace(/\|/g, "I").replace(/\bIl\b/g, "II").replace(/^[\s\-–|:·.]+|[\s\-–|:·.]+$/g, "").trim();
      if (nombre) resultado.push({ dia, inicio, fin, nombre: nombre.slice(0, 60), salon });
    }
  }
  return resultado.sort((a, b) => (a.dia + 6) % 7 - (b.dia + 6) % 7 || a.inicio.localeCompare(b.inicio));
}
