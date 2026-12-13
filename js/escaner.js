// Escanear: una hoja, el pizarrón o un libro desde una foto. Encuentra la hoja, la endereza (aunque la foto
// esté de lado), le quita las sombras, deja el fondo blanco y, si quieres, saca el texto para tu apunte.
// Todo pasa en tu aparato: la foto no se sube a ningún lado. El lector de texto (js/ocr.js) se descarga la primera vez.
// Arriba van las cuentas (no tocan la página, se prueban en pruebas/escaner-calculos.mjs); abajo, la ventana.
import { reconocer, textoAvance } from "./ocr.js";

// ---------- Cuentas con imágenes { width, height, data (RGBA) } ----------

// Brillo de cada punto (0 negro … 255 blanco)
export function grises({ width, height, data }) {
  const g = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  return g;
}

// Desenfoque de caja (r puntos a cada lado), por renglones y luego por columnas
export function desenfocar(g, w, h, r) {
  const out = new Uint8ClampedArray(w * h);
  if (r < 1) { out.set(g); return out; }
  const tmp = new Float32Array(w * h), d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const f = y * w;
    let s = 0;
    for (let k = -r; k <= r; k++) s += g[f + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[f + x] = s / d;
      s += g[f + Math.min(w - 1, x + r + 1)] - g[f + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / d;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// Umbral de Otsu: el brillo que mejor separa lo claro de lo oscuro
export function otsu(g) {
  const hist = new Float64Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let suma = 0;
  for (let i = 0; i < 256; i++) suma += i * hist[i];
  let sB = 0, wB = 0, mejor = -1, umbral = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = g.length - wB;
    if (!wF) break;
    sB += t * hist[t];
    const entre = wB * wF * (sB / wB - (suma - sB) / wF) ** 2;
    if (entre > mejor) { mejor = entre; umbral = t; }
  }
  return umbral;
}

// La mancha más grande de puntos marcados (vecinos arriba, abajo, izquierda y derecha), con sus huecos rellenos
// (las letras dentro de la hoja). Devuelve la máscara de la mancha y cuántos puntos tiene.
export function manchaMayor(mascara, w, h) {
  const n = w * h, etiqueta = new Int32Array(n), cola = new Int32Array(n);
  let mejor = 0, tamMejor = 0, siguiente = 0;
  for (let i = 0; i < n; i++) {
    if (!mascara[i] || etiqueta[i]) continue;
    const e = ++siguiente;
    let ini = 0, fin = 0;
    cola[fin++] = i; etiqueta[i] = e;
    while (ini < fin) {
      const p = cola[ini++], x = p % w;
      if (x > 0 && mascara[p - 1] && !etiqueta[p - 1]) { etiqueta[p - 1] = e; cola[fin++] = p - 1; }
      if (x < w - 1 && mascara[p + 1] && !etiqueta[p + 1]) { etiqueta[p + 1] = e; cola[fin++] = p + 1; }
      if (p >= w && mascara[p - w] && !etiqueta[p - w]) { etiqueta[p - w] = e; cola[fin++] = p - w; }
      if (p < n - w && mascara[p + w] && !etiqueta[p + w]) { etiqueta[p + w] = e; cola[fin++] = p + w; }
    }
    if (fin > tamMejor) { tamMejor = fin; mejor = e; }
  }
  // Rellena los huecos: lo que no es mancha y no se alcanza desde la orilla de la foto queda dentro de ella
  const fuera = new Uint8Array(n);
  let ini = 0, fin = 0;
  const empujar = p => { if (!fuera[p] && etiqueta[p] !== mejor) { fuera[p] = 1; cola[fin++] = p; } };
  for (let x = 0; x < w; x++) { empujar(x); empujar(n - w + x); }
  for (let y = 0; y < h; y++) { empujar(y * w); empujar(y * w + w - 1); }
  while (ini < fin) {
    const p = cola[ini++], x = p % w;
    if (x > 0) empujar(p - 1);
    if (x < w - 1) empujar(p + 1);
    if (p >= w) empujar(p - w);
    if (p < n - w) empujar(p + w);
  }
  const mancha = new Uint8Array(n);
  let area = 0;
  if (mejor) for (let i = 0; i < n; i++) if (!fuera[i]) { mancha[i] = 1; area++; }
  return { mancha, area };
}

// La orilla de la mancha: el primer y el último punto de cada renglón y de cada columna (en coordenadas de borde)
export function orilla(mancha, w, h) {
  const pts = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (mancha[y * w + x]) { if (a < 0) a = x; b = x; }
    if (a >= 0) pts.push({ x: a, y: y + 0.5 }, { x: b + 1, y: y + 0.5 });
  }
  for (let x = 0; x < w; x++) {
    let a = -1, b = -1;
    for (let y = 0; y < h; y++) if (mancha[y * w + x]) { if (a < 0) a = y; b = y; }
    if (a >= 0) pts.push({ x: x + 0.5, y: a }, { x: x + 0.5, y: b + 1 });
  }
  return pts;
}

const cruz = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

// Envolvente convexa (cadena monótona). Devuelve los vértices en orden, sin repetir.
export function envolvente(puntos) {
  const p = [...puntos].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const abajo = [], arriba = [];
  for (const q of p) {
    while (abajo.length >= 2 && cruz(abajo.at(-2), abajo.at(-1), q) <= 0) abajo.pop();
    abajo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (arriba.length >= 2 && cruz(arriba.at(-2), arriba.at(-1), q) <= 0) arriba.pop();
    arriba.push(q);
  }
  return abajo.slice(0, -1).concat(arriba.slice(0, -1));
}

// Área de un polígono (fórmula del zapato)
export function areaCuadro(q) {
  let s = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}

// ¿Las cuatro esquinas forman un cuadro sin picos hacia adentro?
export function convexo(q) {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const c = cruz(q[i], q[(i + 1) % 4], q[(i + 2) % 4]);
    if (Math.abs(c) < 1e-9) return false;
    if (!signo) signo = Math.sign(c); else if (Math.sign(c) !== signo) return false;
  }
  return true;
}

// Las esquinas en orden: arriba a la izquierda, arriba a la derecha, abajo a la derecha y abajo a la izquierda
export function ordenarEsquinas(q) {
  const cx = q.reduce((s, p) => s + p.x, 0) / q.length, cy = q.reduce((s, p) => s + p.y, 0) / q.length;
  const o = [...q].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let k = 0;
  for (let i = 1; i < o.length; i++) if (o[i].x + o[i].y < o[k].x + o[k].y) k = i;
  return o.slice(k).concat(o.slice(0, k));
}

// El cuadro más grande que cabe en la envolvente: empieza por los cuatro extremos y mueve cada esquina
// al vértice que más agranda el cuadro, hasta que ya no crece (así sirve aunque la hoja esté girada)
export function cuadroMayor(env) {
  const n = env.length;
  if (n < 4) return null;
  if (n === 4) return env.map(p => ({ ...p }));
  const extremo = f => env.reduce((m, p, i) => f(p) > f(env[m]) ? i : m, 0);
  let idx = [extremo(p => -p.x - p.y), extremo(p => p.x - p.y), extremo(p => p.x + p.y), extremo(p => p.y - p.x)];
  if (new Set(idx).size < 4) idx = [0, 1, 2, 3].map(k => Math.floor(k * n / 4));
  idx.sort((a, b) => a - b);
  const entre = (a, b) => { const r = []; for (let j = (a + 1) % n; j !== b; j = (j + 1) % n) r.push(j); return r; };
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    let cambio = false;
    for (let k = 0; k < 4; k++) {
      const a = env[idx[(k + 3) % 4]], b = env[idx[(k + 1) % 4]];
      let mejor = idx[k], alto = Math.abs(cruz(a, b, env[idx[k]]));
      for (const j of entre(idx[(k + 3) % 4], idx[(k + 1) % 4])) {
        const v = Math.abs(cruz(a, b, env[j]));
        if (v > alto + 1e-9) { alto = v; mejor = j; }
      }
      if (mejor !== idx[k]) { idx[k] = mejor; cambio = true; }
    }
    if (!cambio) break;
  }
  return idx.map(i => ({ ...env[i] }));
}

// Afina cada lado con una recta por los puntos de la orilla cercanos a él (sin las puntas, que el desenfoque
// redondea) y toma como esquina el cruce de lados vecinos
export function afinarEsquinas(q, pts, tolerancia) {
  const rectas = q.map((a, k) => {
    const b = q[(k + 1) % 4], dx = b.x - a.x, dy = b.y - a.y, largo = Math.hypot(dx, dy);
    const u = { x: dx / largo, y: dy / largo }, margen = Math.max(1.5, largo * 0.02);
    const cerca = pts.filter(p => {
      const t = ((p.x - a.x) * u.x + (p.y - a.y) * u.y) / largo, d = (p.x - a.x) * -u.y + (p.y - a.y) * u.x;
      return t > 0.12 && t < 0.88 && Math.abs(d) <= margen;
    });
    if (cerca.length < 6) return { p: a, d: u };
    const mx = cerca.reduce((s, p) => s + p.x, 0) / cerca.length, my = cerca.reduce((s, p) => s + p.y, 0) / cerca.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of cerca) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { p: { x: mx, y: my }, d: { x: Math.cos(ang), y: Math.sin(ang) } };
  });
  return q.map((orig, k) => {
    const r1 = rectas[(k + 3) % 4], r2 = rectas[k];
    const den = r1.d.x * r2.d.y - r1.d.y * r2.d.x;
    if (Math.abs(den) < 1e-6) return orig;
    const s = ((r2.p.x - r1.p.x) * r2.d.y - (r2.p.y - r1.p.y) * r2.d.x) / den;
    const c = { x: r1.p.x + s * r1.d.x, y: r1.p.y + s * r1.d.y };
    return Math.hypot(c.x - orig.x, c.y - orig.y) <= tolerancia ? c : orig;
  });
}

// Busca la hoja (o el pizarrón) en una foto chica. Devuelve sus esquinas de 0 a 1, o null si no se distingue
// (por ejemplo, si la hoja ya llena toda la foto): entonces se usa la foto completa.
export function detectarHoja(img) {
  const { width: w, height: h } = img;
  const g = desenfocar(grises(img), w, h, Math.max(1, Math.round(Math.max(w, h) / 160)));
  const umbral = otsu(g);
  const total = w * h, tolerancia = Math.hypot(w, h) * 0.04;
  let mejor = null;
  for (const claro of [true, false]) {
    const mascara = new Uint8Array(total);
    for (let i = 0; i < total; i++) mascara[i] = (g[i] > umbral) === claro ? 1 : 0;
    const { mancha, area } = manchaMayor(mascara, w, h);
    if (area < total * 0.1) continue;
    const pts = orilla(mancha, w, h), q0 = cuadroMayor(envolvente(pts));
    if (!q0) continue;
    const q = afinarEsquinas(ordenarEsquinas(q0), pts, tolerancia).map(p => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) }));
    const aq = areaCuadro(q), lleno = area / aq, parte = aq / total;
    // Una hoja de verdad llena casi todo su cuadro; si ocupa toda la foto no hay orilla que recortar
    if (!convexo(q) || lleno < 0.85 || lleno > 1.15 || parte < 0.12 || parte > 0.97) continue;
    if (!mejor || Math.abs(1 - lleno) < Math.abs(1 - mejor.lleno)) mejor = { q, lleno };
  }
  return mejor ? mejor.q.map(p => ({ x: p.x / w, y: p.y / h })) : null;
}

// Afina la orilla con una foto más grande: a lo largo de cada lado busca, de un lado a otro, dónde cambia más el
// brillo (con el signo de la hoja contra el fondo), traza una recta por esos puntos sin hacer caso a los que se
// salen (letras cerca de la orilla) y toma los cruces como esquinas. Al final mete cada lado «adentro» puntos,
// para que no quede ni una rayita de la mesa. q y el resultado van de 0 a 1.
export function afinarBordes(img, q, { adentro = 1.5 } = {}) {
  const { width: w, height: h } = img, g = grises(img);
  const valor = (x, y) => {
    x = Math.min(w - 1.001, Math.max(0, x - 0.5)); y = Math.min(h - 1.001, Math.max(0, y - 0.5));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
  };
  const pq = q.map(p => ({ x: p.x * w, y: p.y * h }));
  const cx = pq.reduce((s, p) => s + p.x, 0) / 4, cy = pq.reduce((s, p) => s + p.y, 0) / 4;
  const r = Math.max(4, Math.round(Math.max(w, h) * 0.015));
  const rectas = pq.map((a, k) => {
    const b = pq[(k + 1) % 4], largo = Math.hypot(b.x - a.x, b.y - a.y);
    const u = { x: (b.x - a.x) / largo, y: (b.y - a.y) / largo };
    let n = { x: -u.y, y: u.x };
    if ((cx - a.x) * n.x + (cy - a.y) * n.y < 0) n = { x: -n.x, y: -n.y };   // n apunta hacia adentro de la hoja
    const original = { p: a, d: u, n };
    if (largo < r * 4) return original;
    // Perfil de brillo a lo ancho de la orilla, en 31 puntos del lado (cada uno, promedio de 3 a lo largo)
    const perfiles = [];
    let dentro = 0, fuera = 0;
    for (let i = 0; i < 31; i++) {
      const t = 0.1 + 0.8 * i / 30, px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t, v = [];
      for (let s = -r; s <= r; s += 0.5) {
        const x = px + n.x * s, y = py + n.y * s;
        v.push((valor(x - u.x * 1.5, y - u.y * 1.5) + valor(x, y) + valor(x + u.x * 1.5, y + u.y * 1.5)) / 3);
      }
      perfiles.push({ px, py, v });
      dentro += v.at(-1); fuera += v[0];
    }
    const signo = Math.sign(dentro - fuera) || 1, puntos = [];
    for (const { px, py, v } of perfiles) {
      let mejor = -1, fuerza = 0;
      for (let j = 2; j < v.length - 2; j++) { const d = signo * (v[j + 2] - v[j - 2]); if (d > fuerza) { fuerza = d; mejor = j; } }
      if (fuerza < 12 || mejor < 0) continue;   // aquí no hay una orilla clara (o la hoja se sale de la foto)
      // Afinado con una parábola entre los tres valores alrededor del máximo
      const d0 = signo * (v[mejor + 1] - v[mejor - 3]), d1 = fuerza, d2 = signo * (v[mejor + 3] - v[mejor - 1]);
      const ajuste = d0 - 2 * d1 + d2 < 0 ? Math.max(-0.5, Math.min(0.5, (d0 - d2) / (2 * (d0 - 2 * d1 + d2)))) : 0;
      const s = -r + (mejor + ajuste) * 0.5;
      puntos.push({ x: px + n.x * s, y: py + n.y * s });
    }
    // Recta por los puntos; los que quedan lejos (una letra cerca de la orilla) se quitan y se vuelve a trazar
    let usar = puntos, recta = null;
    for (let vuelta = 0; vuelta < 3 && usar.length >= 6; vuelta++) {
      const mx = usar.reduce((s, p) => s + p.x, 0) / usar.length, my = usar.reduce((s, p) => s + p.y, 0) / usar.length;
      let sxx = 0, syy = 0, sxy = 0;
      for (const p of usar) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), d = { x: Math.cos(ang), y: Math.sin(ang) };
      recta = { p: { x: mx, y: my }, d, n };
      const lejos = p => Math.abs((p.x - mx) * -d.y + (p.y - my) * d.x);
      const quedan = usar.filter(p => lejos(p) <= 1.5);
      if (quedan.length === usar.length) break;
      usar = quedan;
    }
    if (!recta || usar.length < 6 || Math.abs(recta.d.x * u.x + recta.d.y * u.y) < 0.995) return original;
    return recta;
  }).map(l => ({ ...l, p: { x: l.p.x + l.n.x * adentro, y: l.p.y + l.n.y * adentro } }));
  return pq.map((orig, k) => {
    const r1 = rectas[(k + 3) % 4], r2 = rectas[k];
    const den = r1.d.x * r2.d.y - r1.d.y * r2.d.x;
    let c = orig;
    if (Math.abs(den) > 1e-6) {
      const t = ((r2.p.x - r1.p.x) * r2.d.y - (r2.p.y - r1.p.y) * r2.d.x) / den;
      const nuevo = { x: r1.p.x + t * r1.d.x, y: r1.p.y + t * r1.d.y };
      if (Math.hypot(nuevo.x - orig.x, nuevo.y - orig.y) <= r * 1.5) c = nuevo;
    }
    return { x: Math.min(1, Math.max(0, c.x / w)), y: Math.min(1, Math.max(0, c.y / h)) };
  });
}

// Matriz (3×3, por renglones) que lleva cada punto de «de» a su pareja en «a» (cuatro parejas)
export function homografia(de, a) {
  const M = [], v = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = de[i], { x: u, y: w } = a[i];
    M.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); v.push(u);
    M.push([0, 0, 0, x, y, 1, -x * w, -y * w]); v.push(w);
  }
  // Eliminación de Gauss con pivote
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
    for (let r = c + 1; r < 8; r++) {
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k < 8; k++) M[r][k] -= f * M[c][k];
      v[r] -= f * v[c];
    }
  }
  const h = new Array(8);
  for (let r = 7; r >= 0; r--) {
    let s = v[r];
    for (let k = r + 1; k < 8; k++) s -= M[r][k] * h[k];
    h[r] = s / M[r][r];
  }
  return [...h, 1];
}

export function aplicar(H, x, y) {
  const z = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / z, y: (H[3] * x + H[4] * y + H[5]) / z };
}

// Proporción real (ancho entre alto) del rectángulo que se ve en perspectiva, con el método de Zhang y He
// («Whiteboard scanning and image enhancement», 2007): de las cuatro esquinas sale la distancia focal de la
// cámara y con ella la proporción. Si la foto no alcanza para medir el foco (por ejemplo, el pizarrón visto de
// frente desde abajo, con arriba y abajo paralelos), se supone el de un celular común: 0.6 de la diagonal.
// Si se sabe el foco (de los datos EXIF de la foto, en puntos) se usa ese. Devuelve null si las esquinas no forman un cuadro.
export const FOCO_COMUN = 0.6;
export function proporcionReal(q, ancho, alto, focoConocido = null) {
  const [tl, tr, br, bl] = q;
  const m1 = [tl.x, tl.y, 1], m2 = [tr.x, tr.y, 1], m3 = [bl.x, bl.y, 1], m4 = [br.x, br.y, 1];
  const x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const p = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const d2 = p(x(m2, m4), m3), d3 = p(x(m3, m4), m2);
  if (Math.abs(d2) < 1e-9 || Math.abs(d3) < 1e-9) return null;
  const k2 = p(x(m1, m4), m3) / d2, k3 = p(x(m1, m4), m2) / d3;
  if (!(k2 > 0 && k3 > 0)) return null;   // esquinas cruzadas: no es la foto de un rectángulo
  const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
  const u0 = ancho / 2, v0 = alto / 2, diag = Math.hypot(ancho, alto);
  // Dirección de cada par de lados vista desde el centro de la foto; su punto de fuga está a «lejos» del centro
  const a2 = [n2[0] - u0 * n2[2], n2[1] - v0 * n2[2]], a3 = [n3[0] - u0 * n3[2], n3[1] - v0 * n3[2]];
  const lejos = (a, n) => Math.abs(n[2]) < 1e-12 ? Infinity : Math.hypot(a[0], a[1]) / Math.abs(n[2]);
  let f = null;
  // Con los dos puntos de fuga a la vista (no en el infinito) se puede medir el foco: sus direcciones son perpendiculares
  if (lejos(a2, n2) < diag * 20 && lejos(a3, n3) < diag * 20) {
    const f2 = -(a2[0] * a3[0] + a2[1] * a3[1]) / (n2[2] * n3[2]);
    if (f2 > (diag * 0.25) ** 2 && f2 < (diag * 3) ** 2) f = Math.sqrt(f2);
  }
  const foco = focoConocido || f || diag * FOCO_COMUN;
  const norma = (a, n) => (a[0] / foco) ** 2 + (a[1] / foco) ** 2 + n[2] ** 2;
  const r = Math.sqrt(norma(a2, n2) / norma(a3, n3));
  return Number.isFinite(r) && r > 0 ? { proporcion: r, focal: f } : null;
}

// Foco de la cámara en milímetros «equivalentes a 35 mm» (dato FocalLengthIn35mmFilm del EXIF de un JPEG), o null.
// Con él, el foco en puntos es foco35 / 43.27 (la diagonal de una película de 35 mm) por la diagonal de la foto.
export function focoEquivalente(buf) {
  const v = buf instanceof DataView ? buf : new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0, buf.byteLength);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  for (let o = 2; o + 4 <= v.byteLength;) {
    if (v.getUint8(o) !== 0xFF) return null;
    const marca = v.getUint8(o + 1), largo = v.getUint16(o + 2);
    if (marca === 0xDA || marca === 0xD9) return null;   // empieza la imagen: ya no vienen datos
    if (marca === 0xE1 && o + 10 <= v.byteLength && v.getUint32(o + 4) === 0x45786966 && v.getUint16(o + 8) === 0) {
      const t = o + 10, fin = Math.min(v.byteLength, o + 2 + largo);
      if (t + 8 > fin) return null;
      const le = v.getUint16(t) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
      if (u16(t + 2) !== 42) return null;
      const entrada = (ifd, etiqueta) => {
        const p = t + ifd;
        if (p + 2 > fin) return null;
        for (let i = 0, n = u16(p); i < n; i++) {
          const e = p + 2 + i * 12;
          if (e + 12 > fin) return null;
          if (u16(e) === etiqueta) return e;
        }
        return null;
      };
      const exif = entrada(u32(t + 4), 0x8769);
      const e = exif === null ? null : entrada(u32(exif + 8), 0xA405);
      const f = e === null ? 0 : u16(e + 8);
      return f >= 8 && f <= 600 ? f : null;
    }
    o += 2 + largo;
  }
  return null;
}

// Tamaño de la hoja enderezada: con la proporción real (si se aleja demasiado de lo que miden los lados, se
// confía en los lados), el lado largo entre «minimo» y «maximo» puntos
export function tamanoDestino(q, ancho, alto, { minimo = 1000, maximo = 2000, foco35 = null } = {}) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const [tl, tr, br, bl] = q;
  const w0 = Math.max(d(tl, tr), d(bl, br)), h0 = Math.max(d(tl, bl), d(tr, br));
  let prop = w0 / h0;
  const real = proporcionReal(q, ancho, alto, foco35 ? foco35 / 43.27 * Math.hypot(ancho, alto) : null);
  if (real && real.proporcion / prop < 1.8 && prop / real.proporcion < 1.8) prop = real.proporcion;
  const largo = Math.min(maximo, Math.max(minimo, Math.max(w0, h0)));
  return prop >= 1 ? { ancho: Math.round(largo), alto: Math.max(1, Math.round(largo / prop)) }
    : { ancho: Math.max(1, Math.round(largo * prop)), alto: Math.round(largo) };
}

// La hoja enderezada: cada punto del resultado se busca en la foto (con mezcla de los 4 vecinos)
export function enderezar(fuente, q, W, H) {
  const { width: w, height: h, data: d } = fuente;
  const M = homografia([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], q);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5;
    let X = M[0] * 0.5 + M[1] * yy + M[2], Y = M[3] * 0.5 + M[4] * yy + M[5], Z = M[6] * 0.5 + M[7] * yy + M[8];
    for (let x = 0, o = y * W * 4; x < W; x++, o += 4, X += M[0], Y += M[3], Z += M[6]) {
      let sx = X / Z - 0.5, sy = Y / Z - 0.5;
      if (sx < 0) sx = 0; else if (sx > w - 1) sx = w - 1;
      if (sy < 0) sy = 0; else if (sy > h - 1) sy = h - 1;
      const x0 = sx | 0, y0 = sy | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0;
      const fx = sx - x0, fy = sy - y0;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
      for (let k = 0; k < 3; k++) {
        const arriba = d[a + k] + (d[b + k] - d[a + k]) * fx, abajo = d[c + k] + (d[e + k] - d[c + k]) * fx;
        out[o + k] = arriba + (abajo - arriba) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { width: W, height: H, data: out };
}

// Brillo que está por encima del «parte» por ciento de los puntos (el papel, en una hoja con letras oscuras)
function percentil(hist, cuantos, parte) {
  let acumulado = 0;
  const meta = cuantos * parte;
  for (let v = 0; v < 256; v++) { acumulado += hist[v]; if (acumulado >= meta) return v; }
  return 255;
}

// Brillo del fondo (papel o pizarrón) en cada zona: el 90 % más claro de cada celda, corrigiendo las celdas que
// son casi pura tinta con sus vecinas y suavizado. Devuelve una función que llena el fondo de un renglón entero.
export function fondo(canal, w, h, paso = 1) {
  const celda = Math.max(16, Math.round(Math.max(w, h) / 40));
  const gw = Math.ceil(w / celda), gh = Math.ceil(h / celda);
  const G = new Float32Array(gw * gh), hist = new Uint32Array(256);
  const salto = Math.max(1, Math.floor(celda / 24));   // en celdas grandes basta con mirar uno de cada pocos puntos
  for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
    hist.fill(0);
    let n = 0;
    for (let y = cy * celda; y < Math.min(h, (cy + 1) * celda); y += salto)
      for (let x = cx * celda; x < Math.min(w, (cx + 1) * celda); x += salto) { hist[canal[(y * w + x) * paso]]++; n++; }
    G[cy * gw + cx] = percentil(hist, n, 0.9);
  }
  const vecinas = (A, cx, cy) => {
    const v = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if ((dx || dy) && x >= 0 && y >= 0 && x < gw && y < gh) v.push(A[y * gw + x]);
    }
    return v;
  };
  const corregido = new Float32Array(G);
  for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
    const v = vecinas(G, cx, cy).sort((a, b) => a - b), med = v[Math.floor(v.length / 2)];
    if (v.length && G[cy * gw + cx] < med * 0.75) corregido[cy * gw + cx] = med;
  }
  const suave = new Float32Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
    const v = vecinas(corregido, cx, cy);
    suave[cy * gw + cx] = (v.reduce((s, x) => s + x, 0) + corregido[cy * gw + cx] * 2) / (v.length + 2);
  }
  // Para cada columna y renglón: entre qué celdas cae y qué tanto pesa cada una
  const ejes = (n, g) => {
    const i0 = new Int32Array(n), i1 = new Int32Array(n), f = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const c = Math.min(g - 1, Math.max(0, (i + 0.5) / celda - 0.5)), a = Math.floor(c);
      i0[i] = a; i1[i] = Math.min(g - 1, a + 1); f[i] = c - a;
    }
    return { i0, i1, f };
  };
  const ex = ejes(w, gw), ey = ejes(h, gh), celdas = new Float32Array(gw);
  // Primero el renglón de celdas que le toca (mezcla de las de arriba y abajo) y luego cada punto entre dos celdas
  return (y, salida) => {
    const a = ey.i0[y] * gw, b = ey.i1[y] * gw, f = ey.f[y];
    for (let c = 0; c < gw; c++) celdas[c] = suave[a + c] + (suave[b + c] - suave[a + c]) * f;
    for (let x = 0; x < w; x++) { const i = celdas[ex.i0[x]]; salida[x] = i + (celdas[ex.i1[x]] - i) * ex.f[x]; }
    return salida;
  };
}

// Curva de contraste: lo casi blanco pasa a blanco y la tinta se oscurece
const curva = (bajo, alto, gamma) => {
  const t = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) t[v] = 255 * Math.min(1, Math.max(0, (v - bajo) / (alto - bajo))) ** gamma;
  return t;
};
const CURVAS = { mejorada: curva(45, 222, 1.35), gris: curva(70, 212, 1.8) };

// ¿Es un pizarrón oscuro (gis claro sobre fondo verde o negro)?
export function esOscuro(g) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  return percentil(hist, g.length, 0.5) < 105;
}

// Filtros: «mejorada» (fondo blanco parejo, conserva los colores de las plumas), «gris» (blanco y negro con
// mucho contraste, el mejor para leer el texto) y «original» (solo enderezada).
// En un pizarrón oscuro se invierte: el gis queda oscuro sobre blanco.
export function mejorar(img, modo = "mejorada") {
  if (modo === "original") return img;
  const { width: w, height: h, data } = img, n = w * h;
  const g = grises(img), oscuro = esOscuro(g);
  const out = new Uint8ClampedArray(n * 4);
  const lut = CURVAS[modo] || CURVAS.mejorada, fila = new Float32Array(w);
  // Cada punto se divide entre su fondo (que no baje de 24, para no inflar el ruido de las zonas negras)
  const normal = (v, b) => lut[Math.min(255, (v * 255 / (b > 24 ? b : 24)) | 0)];
  if (modo === "gris" || oscuro) {
    if (oscuro) for (let i = 0; i < n; i++) g[i] = 255 - g[i];
    const B = fondo(g, w, h);
    for (let y = 0, i = 0; y < h; y++) {
      B(y, fila);
      for (let x = 0; x < w; x++, i++) { const v = normal(g[i], fila[x]), o = i * 4; out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255; }
    }
    return { width: w, height: h, data: out };
  }
  // A color: cada canal con su propio fondo, así el papel amarillento o la luz cálida quedan blancos
  for (let k = 0; k < 3; k++) {
    const B = fondo(data.subarray(k), w, h, 4);
    for (let y = 0, o = k; y < h; y++) {
      B(y, fila);
      for (let x = 0; x < w; x++, o += 4) out[o] = normal(data[o], fila[x]);
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return { width: w, height: h, data: out };
}

// ---------- Texto ----------

// Quita renglones que son pura basura (rayas, puntos sueltos), une las palabras cortadas con guion al final
// del renglón y deja a lo más un renglón vacío entre párrafos
export function limpiarTexto(t) {
  const renglones = String(t || "").replace(/\r/g, "").split("\n").map(l => l.replace(/[ \t ]+/g, " ").trim());
  const utiles = [];
  for (const l of renglones) {
    if (!l) { utiles.push(""); continue; }
    const letras = (l.match(/[\p{L}\p{N}]/gu) || []).length, visibles = l.replace(/\s/g, "").length;
    if (letras >= 2 && letras / visibles >= 0.3) utiles.push(l);   // (las fórmulas llevan muchos signos: «f(x) = 2x»)
  }
  return utiles.join("\n").replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2").replace(/\n{3,}/g, "\n\n").trim();
}

// El texto de lo que leyó Tesseract, sin los renglones de los que no está seguro. Cada zona separada de la foto
// (bloque) queda como un párrafo; dentro de un bloque, un renglón por renglón (sus «párrafos» fallan mucho en el pizarrón).
export function textoDeResultado(data) {
  const bloques = (data && data.blocks) || [];
  if (!bloques.length) return limpiarTexto(data && data.text);
  const partes = [];
  for (const b of bloques) {
    const lineas = [];
    for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const t = (l.text || "").trim();
      if (t && (l.confidence == null || l.confidence >= 35)) lineas.push(t);
    }
    if (lineas.length) partes.push(lineas.join("\n"));
  }
  return limpiarTexto(partes.join("\n\n"));
}

// Para una lista de pendientes: un pendiente por renglón, sin viñetas, casillas ni números al principio
export function renglonesAPendientes(texto) {
  return String(texto || "").split("\n")
    .map(l => l.replace(/^\s*(?:[-–—•·*▪◦○●□■☐☑✓✔>]+|\[\s*[xX✓]?\s*\]|\(?\d{1,2}[.)])\s*/u, "").trim())
    .filter(l => /[\p{L}\p{N}]/u.test(l))
    .map(l => l.slice(0, 300));
}

// ---------- La ventana del escáner ----------
const $ = id => document.getElementById(id);
const MAX_FUENTE = 3200;     // la foto se trabaja a lo más a 3200 puntos de lado largo (cabe en la memoria de un celular)
const MAX_GUARDADA = 1600;   // y se guarda en la nota a lo más a 1600, en JPEG (unos 150 a 300 KB)
const NOMBRES = ["de arriba a la izquierda", "de arriba a la derecha", "de abajo a la derecha", "de abajo a la izquierda"];
const TODA = () => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const respiro = () => new Promise(ok => requestAnimationFrame(() => setTimeout(ok, 0)));   // deja que se pinte el aviso antes de una cuenta larga

let deps = null, es = null, turno = 0, arrastre = null;

function cargarImagen(origen) {
  return new Promise((ok, mal) => {
    const url = typeof origen === "string" ? origen : URL.createObjectURL(origen), img = new Image();
    const soltar = () => { if (typeof origen !== "string") URL.revokeObjectURL(url); };
    img.onload = () => { soltar(); ok(img); };
    img.onerror = () => { soltar(); mal(new Error("no es una imagen")); };
    img.src = url;
  });
}

function lienzoDe(ancho, alto) {
  const c = document.createElement("canvas");
  c.width = ancho; c.height = alto;
  return c;
}

const contexto = c => c.getContext("2d", { willReadFrequently: true });

function avisoEscaner(texto) { $("esAviso").textContent = texto; }

// Qué se ve en cada paso: recortar la foto, elegir cómo queda, leyendo el texto y revisar el texto
function paso(nombre) {
  es.paso = nombre;
  const dlg = $("dlgEscanear");
  dlg.dataset.paso = nombre;
  const ver = { esGirar: "recorte", esTodo: "recorte", esRecortar: "recorte", esAtras: "resultado texto", esGuardar: "resultado", esSacarTexto: "resultado", esCopiar: "texto", esAgregar: "texto" };
  for (const [id, p] of Object.entries(ver)) $(id).hidden = !p.split(" ").includes(nombre);
  $("esFiltros").hidden = nombre !== "resultado";
  $("esTextoCaja").hidden = nombre !== "texto";
  $("esProgreso").hidden = nombre !== "leyendo";
  $("esLienzo").hidden = nombre === "texto";
  $("esLienzo").classList.toggle("recortando", nombre === "recorte");
  $("esTitulo").textContent = { recorte: "Recorta la hoja o el pizarrón", resultado: "Así queda", leyendo: "Leyendo el texto…", texto: "Texto de la foto" }[nombre];
  // Las notas de lista no tienen texto corrido: el texto se vuelve pendientes
  $("esAgregar").textContent = deps.esLista(es.nota) ? "Agregar como pendientes" : "Agregar a la nota";
  $("esGuardar").textContent = es.indice === null ? "Guardar foto" : "Reemplazar foto";
  pintar();
}

function ocupado(si, texto) {
  const dlg = $("dlgEscanear");
  dlg.toggleAttribute("aria-busy", si);
  for (const b of dlg.querySelectorAll(".es-botones button, .es-filtros input")) b.disabled = si;
  if (texto) avisoEscaner(texto);
}

// El tamaño en pantalla de lo que se muestra: cabe a lo ancho y deja lugar para los botones
function medir(ancho, alto) {
  const caja = $("dlgEscanear"), libre = caja.clientWidth - 36;
  const maxAlto = Math.max(220, Math.min(innerHeight - 290, 720));
  const k = Math.min(libre / ancho, maxAlto / alto, 1.5);
  return { w: Math.max(1, Math.round(ancho * k)), h: Math.max(1, Math.round(alto * k)), k };
}

function mostrar(fuente) {
  const c = $("esFoto"), { w, h } = medir(fuente.width, fuente.height), dpr = Math.min(2, devicePixelRatio || 1);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.width = w + "px"; c.style.height = h + "px";
  const l = $("esLienzo");
  l.style.width = w + "px"; l.style.height = h + "px";
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(fuente, 0, 0, c.width, c.height);
}

function pintarMarco() {
  const q = es.q, p = q.map(v => `${(v.x * 1000).toFixed(1)} ${(v.y * 1000).toFixed(1)}`);
  $("esMarco").querySelector(".es-sombra").setAttribute("d", `M0 0H1000V1000H0Z M${p.join(" L")}Z`);
  $("esMarco").querySelector(".es-borde").setAttribute("points", p.join(" "));
  document.querySelectorAll("#esLienzo .es-esquina").forEach((b, k) => {
    b.style.left = q[k].x * 100 + "%";
    b.style.top = q[k].y * 100 + "%";
  });
}

function pintar() {
  if (!es || !es.fuente) return;
  if (es.paso === "recorte") { mostrar(es.fuente); pintarMarco(); }
  else if (es.paso === "resultado" || es.paso === "leyendo") mostrar(resultado(es.filtro));
}

// Lupa mientras arrastras una esquina: el dedo tapa justo lo que quieres ver
function pintarLupa(k) {
  const lupa = $("esLupa"), l = $("esLienzo"), f = es.fuente, tam = 112, zoom = 2.5;
  const W = l.clientWidth, H = l.clientHeight, px = es.q[k].x * W, py = es.q[k].y * H;
  const radio = tam / 2 / zoom * (f.width / W);   // en puntos de la foto
  const ctx = lupa.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1);
  lupa.width = lupa.height = tam * dpr;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, lupa.width, lupa.height);
  ctx.drawImage(f, es.q[k].x * f.width - radio, es.q[k].y * f.height - radio, radio * 2, radio * 2, 0, 0, lupa.width, lupa.height);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 * dpr;
  ctx.beginPath(); ctx.moveTo(lupa.width / 2, lupa.height / 2 - 14 * dpr); ctx.lineTo(lupa.width / 2, lupa.height / 2 + 14 * dpr);
  ctx.moveTo(lupa.width / 2 - 14 * dpr, lupa.height / 2); ctx.lineTo(lupa.width / 2 + 14 * dpr, lupa.height / 2); ctx.stroke();
  lupa.hidden = false;
  lupa.style.left = Math.min(W - tam / 2, Math.max(tam / 2, px)) + "px";
  lupa.style.top = (py > H / 2 ? py - tam / 2 - 44 : py + tam / 2 + 44) + "px";
}

function moverEsquina(k, x, y) {
  es.q[k] = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
  es.detectada = false;
  pintarMarco();
}

// La foto enderezada con un filtro (se calcula una vez por filtro)
function resultado(modo) {
  if (es.lienzos.has(modo)) return es.lienzos.get(modo);
  const img = mejorar(es.recto, modo), c = lienzoDe(img.width, img.height);
  contexto(c).putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  es.lienzos.set(modo, c);
  return c;
}

async function recortar() {
  const t = turno;
  ocupado(true, "Enderezando…");
  await respiro();
  if (t !== turno) return;
  try {
    const f = es.fuente, q = es.q.map(p => ({ x: p.x * f.width, y: p.y * f.height }));
    if (!convexo(ordenarEsquinas(q)) || areaCuadro(q) < f.width * f.height * 0.01) {
      ocupado(false, "Las esquinas no forman un cuadro: acomódalas en las cuatro puntas.");
      return;
    }
    const tam = tamanoDestino(q, f.width, f.height, { foco35: es.foco35 });
    es.recto = enderezar(contexto(f).getImageData(0, 0, f.width, f.height), q, tam.ancho, tam.alto);
    es.lienzos = new Map();
    resultado(es.filtro);
    ocupado(false, "Elige cómo se ve mejor. Puedes guardar la foto o sacar su texto.");
    paso("resultado");
  } catch (e) {
    console.warn("Escanear:", e);
    ocupado(false, "No pude enderezar la foto. Prueba con «Toda la foto» o con otra foto.");
  }
}

function sinOrillas(c) {
  const m = Math.max(4, Math.round(Math.min(c.width, c.height) * 0.012)), s = lienzoDe(c.width - 2 * m, c.height - 2 * m);
  s.getContext("2d").drawImage(c, m, m, s.width, s.height, 0, 0, s.width, s.height);
  return s;
}

// La foto como se guarda en la nota: JPEG, a lo más de 1600 puntos de lado largo
function fotoParaGuardar() {
  const c = resultado(es.filtro), k = Math.min(1, MAX_GUARDADA / Math.max(c.width, c.height));
  const s = lienzoDe(Math.round(c.width * k), Math.round(c.height * k)), ctx = s.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(c, 0, 0, s.width, s.height);
  return s.toDataURL("image/jpeg", 0.8);
}

function guardarFoto() {
  deps.agregarFoto(es.nota, fotoParaGuardar(), es.indice);
  const nueva = es.indice === null;
  cerrarEscaner();
  deps.avisar(nueva ? "Guardé el escaneo en tu nota." : "Cambié la foto por la escaneada.");
}

async function sacarTexto() {
  const t = turno;
  paso("leyendo");
  ocupado(true, "Preparando el lector… La primera vez se descarga (unos 5 MB) y luego funciona sin internet.");
  $("esProgreso").value = 0;
  try {
    // El lector lee mejor el blanco y negro parejo (si elegiste «Original», se respeta), sin las orillas:
    // ahí puede quedar una tira de la mesa o del marco que el lector confunde con letras
    const imagen = sinOrillas(resultado(es.filtro === "original" ? "original" : "gris"));
    const datos = await reconocer(imagen, m => {
      if (t !== turno) return;
      $("esProgreso").value = m.progress || 0;
      avisoEscaner(textoAvance(m));
    });
    if (t !== turno) return;
    const texto = textoDeResultado(datos);
    $("esTexto").value = texto;
    ocupado(false, texto ? "Revisa el texto y corrige lo que haga falta antes de agregarlo." : "No encontré texto claro en la foto. Prueba con más luz, más cerca o con «Blanco y negro».");
    paso("texto");
    $("esCopiar").disabled = !texto;
    if (texto) $("esTexto").focus();
  } catch (e) {
    if (t !== turno) return;
    console.warn("Leer texto:", e);
    ocupado(false, navigator.onLine === false
      ? "Sin internet no puedo descargar el lector de texto la primera vez. Conéctate y vuelve a intentar."
      : "No pude leer el texto de la foto. Vuelve a intentar en un momento.");
    paso("resultado");
  }
}

function agregarTexto() {
  const texto = $("esTexto").value.trim(), conFoto = $("esConFoto").checked;
  if (texto) deps.agregarTexto(es.nota, texto);
  if (conFoto) deps.agregarFoto(es.nota, fotoParaGuardar(), es.indice);
  cerrarEscaner();
  deps.avisar(texto ? (conFoto ? "Agregué el texto y la foto a tu nota." : "Agregué el texto a tu nota.") : "Guardé la foto en tu nota.");
}

function girar() {
  const f = es.fuente, c = lienzoDe(f.height, f.width), ctx = contexto(c);
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(f, 0, 0);
  es.fuente = c;
  // Las esquinas giran con la foto: (x, y) → (1 − y, x); la de arriba a la izquierda es la que estaba abajo a la izquierda
  const r = es.q.map(p => ({ x: 1 - p.y, y: p.x }));
  es.q = [r[3], r[0], r[1], r[2]];
  pintar();
}

function cerrarEscaner() {
  if ($("dlgEscanear").open) $("dlgEscanear").close();
}

// Abre el escáner con una foto (archivo o la foto que ya está en la nota, en la posición «indice»)
export async function abrirEscaner(nota, origen, indice = null) {
  if (!nota || !origen) return;
  const t = ++turno;
  es = { nota, indice, fuente: null, q: TODA(), foco35: null, recto: null, lienzos: new Map(), filtro: "mejorada", paso: "recorte", detectada: false };
  const dlg = $("dlgEscanear");
  $("esTexto").value = "";
  $("esConFoto").checked = indice === null;
  $("esConFotoTexto").textContent = indice === null ? "Guardar también la foto en la nota" : "Cambiar la foto de la nota por la escaneada";
  dlg.querySelector('input[name="esFiltro"][value="mejorada"]').checked = true;
  $("esLupa").hidden = true;
  if (!dlg.open) dlg.showModal();
  paso("recorte");
  ocupado(true, "Preparando la foto…");
  // El foco de la cámara viene en los datos de la foto (si los trae): sirve para la proporción real de la hoja
  if (typeof origen !== "string") es.foco35 = await origen.slice(0, 1 << 17).arrayBuffer().then(focoEquivalente, () => null);
  try {
    const img = await cargarImagen(origen);
    if (t !== turno) return;
    const k = Math.min(1, MAX_FUENTE / Math.max(img.naturalWidth, img.naturalHeight));
    const f = lienzoDe(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
    const ctx = contexto(f);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, f.width, f.height);
    es.fuente = f;
    // Para buscar la hoja basta una copia chica; la orilla se afina en una mediana
    const copia = lado => {
      const k = Math.min(1, lado / Math.max(f.width, f.height)), c = lienzoDe(Math.max(1, Math.round(f.width * k)), Math.max(1, Math.round(f.height * k)));
      const ctx = contexto(c);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(f, 0, 0, c.width, c.height);
      return ctx.getImageData(0, 0, c.width, c.height);
    };
    const aprox = detectarHoja(copia(320));
    const q = aprox && afinarBordes(copia(1200), aprox);
    es.q = q || TODA();
    es.detectada = !!q;
    ocupado(false, q ? "Encontré la orilla. Mueve las esquinas si hace falta y toca «Recortar»."
      : "No distinguí la orilla. Mueve las esquinas a las puntas de la hoja o del pizarrón, o usa la foto completa.");
    pintar();
  } catch (e) {
    if (t !== turno) return;
    console.warn("Escanear:", e);
    cerrarEscaner();
    deps.avisar("No pude abrir esa foto. Prueba con otra.");
  }
}

// deps: { actualizar (la nota abierta), avisar, agregarFoto(nota, dataUrl, indice), agregarTexto(nota, texto), esLista(nota), nativa }
export function iniciarEscaner(d) {
  deps = d;
  const dlg = $("dlgEscanear"), archivo = $("edArchivoEscanear");
  // En el navegador, el selector deja elegir entre la cámara y la galería. En la app de Android solo saldría la
  // galería (así funciona el selector de Capacitor), así que ahí se abre directo la cámara, como «Agregar foto».
  if (deps.nativa) archivo.setAttribute("capture", "environment");
  $("edEscanear").addEventListener("click", () => elegirFotoParaEscanear());
  archivo.addEventListener("change", () => {
    const f = archivo.files[0], n = deps.actualizar();
    archivo.value = "";
    if (f && n) abrirEscaner(n, f);
  });
  $("esCerrar").addEventListener("click", cerrarEscaner);
  $("esGirar").addEventListener("click", girar);
  $("esTodo").addEventListener("click", () => { es.q = TODA(); es.detectada = false; pintarMarco(); avisoEscaner("Se usará la foto completa. Puedes mover las esquinas."); });
  $("esRecortar").addEventListener("click", recortar);
  $("esAtras").addEventListener("click", () => {
    if (es.paso === "texto") { paso("resultado"); avisoEscaner("Elige cómo se ve mejor. Puedes guardar la foto o sacar su texto."); }
    else { paso("recorte"); avisoEscaner("Mueve las esquinas y vuelve a recortar."); }
  });
  $("esTexto").addEventListener("input", () => { $("esCopiar").disabled = !$("esTexto").value.trim(); });
  $("esGuardar").addEventListener("click", guardarFoto);
  $("esSacarTexto").addEventListener("click", sacarTexto);
  $("esAgregar").addEventListener("click", agregarTexto);
  $("esCopiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("esTexto").value); deps.avisar("Copié el texto."); }
    catch { $("esTexto").select(); deps.avisar("Selecciona el texto y cópialo."); }
  });
  $("esFiltros").addEventListener("change", async e => {
    if (!e.target.matches('input[name="esFiltro"]') || !es) return;
    es.filtro = e.target.value;
    if (!es.lienzos.has(es.filtro)) { ocupado(true, "Aplicando el filtro…"); await respiro(); ocupado(false, "Elige cómo se ve mejor. Puedes guardar la foto o sacar su texto."); }
    pintar();
  });
  // Arrastrar las esquinas (dedo, ratón o pluma)
  const lienzo = $("esLienzo");
  lienzo.addEventListener("pointerdown", e => {
    const b = e.target.closest(".es-esquina");
    if (!b || !es || es.paso !== "recorte") return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    const r = lienzo.getBoundingClientRect(), k = Number(b.dataset.esquina);
    // lo que separa al dedo del centro de la esquina, para que no brinque al tocarla
    arrastre = { k, id: e.pointerId, dx: es.q[k].x - (e.clientX - r.left) / r.width, dy: es.q[k].y - (e.clientY - r.top) / r.height };
    b.focus({ preventScroll: true });
    pintarLupa(k);
  });
  lienzo.addEventListener("pointermove", e => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const r = lienzo.getBoundingClientRect();
    moverEsquina(arrastre.k, (e.clientX - r.left) / r.width + arrastre.dx, (e.clientY - r.top) / r.height + arrastre.dy);
    pintarLupa(arrastre.k);
  });
  const soltar = e => { if (arrastre && e.pointerId === arrastre.id) { arrastre = null; $("esLupa").hidden = true; } };
  lienzo.addEventListener("pointerup", soltar);
  lienzo.addEventListener("pointercancel", soltar);
  // Con el teclado: flechas (con Mayús, pasos grandes)
  lienzo.addEventListener("keydown", e => {
    const b = e.target.closest(".es-esquina");
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!b || !d || !es) return;
    e.preventDefault();
    const k = Number(b.dataset.esquina), s = e.shiftKey ? 0.025 : 0.005;
    moverEsquina(k, es.q[k].x + d[0] * s, es.q[k].y + d[1] * s);
  });
  document.querySelectorAll("#esLienzo .es-esquina").forEach((b, k) => b.setAttribute("aria-label", `Esquina ${NOMBRES[k]}. Muévela con las flechas.`));
  dlg.addEventListener("close", () => { turno++; es = null; arrastre = null; });
  addEventListener("resize", () => { if (dlg.open) pintar(); });
}

// Abre el selector de fotos (cámara o galería). Debe llamarse dentro del toque, sin esperar nada antes.
export function elegirFotoParaEscanear() {
  $("edArchivoEscanear").click();
}
