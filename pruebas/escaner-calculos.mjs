// Cuentas del escáner (js/escaner.js) con fotos de mentira hechas aquí mismo: encontrar la hoja, enderezarla,
// su proporción real, dejar el fondo blanco y limpiar el texto leído. No necesita navegador.
// Uso: node pruebas/escaner-calculos.mjs
import {
  homografia, aplicar, proporcionReal, tamanoDestino, detectarHoja, enderezar, mejorar, grises, esOscuro,
  ordenarEsquinas, envolvente, cuadroMayor, convexo, areaCuadro, limpiarTexto, textoDeResultado, renglonesAPendientes, focoEquivalente, afinarBordes
} from "../js/escaner.js";

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };
const cerca = (a, b, m) => Math.abs(a - b) <= m;

// Números al azar pero siempre los mismos (la prueba da lo mismo cada vez)
let semilla = 7;
const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };

// Una «foto»: fondo de un color con ruido y un cuadro (la hoja) de otro, con renglones de «letras» adentro
function foto(w, h, esquinas, { fondo = [45, 40, 38], hoja = [235, 232, 225], tinta = [30, 30, 40], ruido = 10 } = {}) {
  const data = new Uint8ClampedArray(w * h * 4);
  const H = homografia(esquinas, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = aplicar(H, x + 0.5, y + 0.5), dentro = p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
    // renglones de texto: franjas cortadas dentro de la hoja
    const letra = dentro && p.x > 0.1 && p.x < 0.9 && p.y > 0.1 && p.y < 0.9 && (p.y * 14) % 1 < 0.35 && (p.x * 23) % 1 < 0.7;
    const c = !dentro ? fondo : letra ? tinta : hoja;
    const o = (y * w + x) * 4, r = (azar() - 0.5) * 2 * ruido;
    data[o] = c[0] + r; data[o + 1] = c[1] + r; data[o + 2] = c[2] + r; data[o + 3] = 255;
  }
  return { width: w, height: h, data };
}
const distancia = (q, esperado, w, h) => Math.max(...q.map((p, i) => Math.hypot(p.x * w - esperado[i].x, p.y * h - esperado[i].y)));

// ---------- 1. Homografía ----------
{
  const de = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }];
  const a = [{ x: 10, y: 20 }, { x: 300, y: 40 }, { x: 280, y: 260 }, { x: 30, y: 200 }];
  const H = homografia(de, a);
  ok(de.every((p, i) => { const r = aplicar(H, p.x, p.y); return cerca(r.x, a[i].x, 1e-6) && cerca(r.y, a[i].y, 1e-6); }), "La homografía lleva cada esquina a su lugar");
  const Hi = homografia(a, de), r = aplicar(Hi, ...Object.values(aplicar(H, 37, 21)));
  ok(cerca(r.x, 37, 1e-6) && cerca(r.y, 21, 1e-6), "Ida y vuelta regresa al mismo punto");
  ok(homografia(de, [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]) === null, "Con esquinas encimadas no inventa una matriz");
}

// ---------- 2. Proporción real con una cámara de mentira ----------
// Un rectángulo de 29.7 × 21 (hoja carta/A4 acostada) girado en el espacio y visto con una cámara de foco 1000
function proyectar(ancho, alto, giros, f, u0, v0, dist = 60) {
  const [ax, ay, az] = giros.map(g => g * Math.PI / 180);
  const rot = ([x, y, z]) => {
    [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
    [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
    [x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)];
    return [x, y, z];
  };
  return [[0, 0], [ancho, 0], [ancho, alto], [0, alto]].map(([x, y]) => {
    const [X, Y, Z] = rot([x - ancho / 2, y - alto / 2, 0]);
    return { x: f * X / (Z + dist) + u0, y: f * Y / (Z + dist) + v0 };
  });
}
{
  const casos = [[25, -15, 8], [-30, 10, -5], [10, 35, 20], [-20, -25, 12]];
  const malos = [];
  for (const g of casos) {
    const q = proyectar(29.7, 21, g, 1000, 800, 600);
    const r = proporcionReal(q, 1600, 1200);
    if (!r || !cerca(r.proporcion, 29.7 / 21, 0.01) || !cerca(r.focal, 1000, 5)) malos.push(`${g}: ${r && r.proporcion.toFixed(3)} foco ${r && r.focal && r.focal.toFixed(0)}`);
  }
  ok(!malos.length, "Calcula la proporción real (1.414) y el foco de la cámara en 4 inclinaciones" + (malos.length ? ": " + malos.join("; ") : ""));
  // Pizarrón de frente pero desde abajo: arriba y abajo quedan paralelos y el foco no se puede medir; se supone el de un celular
  const trap = proyectar(29.7, 21, [40, 0, 0], 1200, 800, 600), rt = proporcionReal(trap, 1600, 1200);
  ok(rt && rt.focal === null && cerca(rt.proporcion, 29.7 / 21, 0.01), `Con arriba y abajo paralelos usa el foco de un celular común (${rt && rt.proporcion.toFixed(3)})`);
  const trap2 = proyectar(29.7, 21, [40, 0, 0], 1000, 800, 600), rt2 = proporcionReal(trap2, 1600, 1200);
  ok(rt2 && Math.abs(rt2.proporcion / (29.7 / 21) - 1) < 0.1, `…y si la cámara es otra, se equivoca poco aun muy inclinada (${rt2 && rt2.proporcion.toFixed(3)} en vez de 1.414; midiendo los lados saldría 2.01)`);
  const rt3 = proporcionReal(trap2, 1600, 1200, 1000);
  ok(rt3 && cerca(rt3.proporcion, 29.7 / 21, 0.01), "…y con el foco de la foto (EXIF) sale exacta");
  const t35 = tamanoDestino(trap2, 1600, 1200, { foco35: 1000 / 2000 * 43.27 });
  ok(cerca(t35.ancho / t35.alto, 29.7 / 21, 0.02), `El tamaño usa el foco equivalente a 35 mm de la foto (${t35.ancho}×${t35.alto})`);
  ok(proporcionReal([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }], 100, 100) === null, "Con esquinas cruzadas no inventa una proporción");
  const q = proyectar(29.7, 21, [35, 20, 5], 1000, 800, 600);
  const t = tamanoDestino(q, 1600, 1200);
  ok(cerca(t.ancho / t.alto, 29.7 / 21, 0.02), `La hoja enderezada sale con su forma real aunque la foto esté muy inclinada (${t.ancho}×${t.alto})`);
  const ingenuo = Math.max(Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y), Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y)) / Math.max(Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y), Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y));
  ok(Math.abs(ingenuo - 29.7 / 21) > 0.05, `(Midiendo solo los lados habría salido ${ingenuo.toFixed(2)} en vez de 1.41)`);
  const plano = [{ x: 100, y: 100 }, { x: 500, y: 100 }, { x: 500, y: 400 }, { x: 100, y: 400 }];
  const p = proporcionReal(plano, 1600, 1200);
  ok(p && cerca(p.proporcion, 4 / 3, 1e-6), "De frente (sin perspectiva) la proporción es la de los lados");
  const tc = tamanoDestino([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 600 }, { x: 0, y: 600 }], 300, 600);
  ok(tc.alto === 1000 && tc.ancho === 500, "Una hoja chica se agranda a 1000 puntos de lado largo (para leer mejor el texto)");
  const tg = tamanoDestino([{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }], 4000, 3000);
  ok(tg.ancho === 2000 && tg.alto === 1500, "Una hoja enorme se deja en 2000 puntos de lado largo");
}

// ---------- 2b. Foco de la cámara desde el EXIF de un JPEG ----------
{
  // JPEG mínimo: FFD8, APP1 con «Exif», TIFF con IFD0 → puntero al IFD de Exif → FocalLengthIn35mmFilm (0xA405) = 26
  const jpeg = (le, foco) => {
    const b = [], u16 = v => le ? b.push(v & 255, v >> 8) : b.push(v >> 8, v & 255), u32 = v => le ? b.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24) : b.push(v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    const tiff = () => {
      b.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d])); u16(42); u32(8);
      u16(2); u16(0x0112); u16(3); u32(1); u16(1); u16(0); u16(0x8769); u16(4); u32(1); u32(38); u32(0);
      u16(2); u16(0x920a); u16(5); u32(1); u32(0); u16(0xa405); u16(3); u32(1); u16(foco); u16(0); u32(0);
    };
    tiff();
    const cuerpo = [0x45, 0x78, 0x69, 0x66, 0, 0, ...b];
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xe1, (cuerpo.length + 2) >> 8, (cuerpo.length + 2) & 255, ...cuerpo, 0xff, 0xda, 0, 2]);
  };
  ok(focoEquivalente(jpeg(true, 26)) === 26 && focoEquivalente(jpeg(false, 26)) === 26, "Lee el foco equivalente a 35 mm del EXIF (Intel y Motorola)");
  ok(focoEquivalente(jpeg(true, 0)) === null && focoEquivalente(new Uint8Array([0x89, 0x50, 0x4e, 0x47])) === null && focoEquivalente(jpeg(true, 26).slice(0, 30)) === null, "Sin el dato, en un PNG o en un archivo cortado devuelve null sin fallar");
}

// ---------- 3. Esquinas y envolvente ----------
{
  const desordenadas = [{ x: 90, y: 80 }, { x: 10, y: 10 }, { x: 15, y: 85 }, { x: 95, y: 5 }];
  const o = ordenarEsquinas(desordenadas);
  ok(JSON.stringify(o) === JSON.stringify([{ x: 10, y: 10 }, { x: 95, y: 5 }, { x: 90, y: 80 }, { x: 15, y: 85 }]), "Ordena las esquinas: arriba izquierda, arriba derecha, abajo derecha, abajo izquierda");
  ok(convexo(o) && !convexo([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 10 }]), "Distingue un cuadro bien formado de uno con un pico hacia adentro");
  ok(areaCuadro([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }]) === 12, "Área de un cuadro");
  // Un octágono casi cuadrado (esquinas recortadas): el cuadro mayor toma las cuatro esquinas buenas
  const env = envolvente([{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 9, y: 0 }, { x: 10, y: 1 }, { x: 10, y: 9 }, { x: 9, y: 10 }, { x: 1, y: 10 }, { x: 0, y: 9 }, { x: 5, y: 5 }, { x: 3, y: 4 }]);
  ok(env.length === 8, "La envolvente deja fuera los puntos de adentro");
  const q = cuadroMayor(env);
  ok(q && cerca(areaCuadro(q), 82, 0.01), `El cuadro mayor dentro de la envolvente (área ${q && areaCuadro(q)})`);
}

// ---------- 4. Encontrar la hoja ----------
{
  const w = 320, h = 240;
  const casos = [
    ["una hoja un poco chueca sobre la mesa", [{ x: 60, y: 40 }, { x: 270, y: 55 }, { x: 252, y: 212 }, { x: 44, y: 192 }]],
    ["una hoja girada casi 30°", [{ x: 120, y: 20 }, { x: 290, y: 110 }, { x: 210, y: 225 }, { x: 40, y: 135 }]],
    ["una hoja en perspectiva fuerte (más angosta arriba)", [{ x: 110, y: 30 }, { x: 215, y: 32 }, { x: 300, y: 225 }, { x: 25, y: 220 }]]
  ];
  for (const [nombre, esq] of casos) {
    const q = detectarHoja(foto(w, h, esq));
    const d = q ? distancia(q, esq, w, h) : Infinity;
    ok(d <= 3, `Encuentra ${nombre} (esquinas a ${d.toFixed(1)} puntos de las reales)`);
  }
  // La hoja se sale un poco de la foto: las esquinas de ese lado quedan en la orilla
  const fuera = [{ x: 40, y: -20 }, { x: 280, y: -10 }, { x: 290, y: 200 }, { x: 30, y: 210 }];
  const qf = detectarHoja(foto(w, h, fuera));
  ok(qf && qf[0].y < 0.02 && qf[1].y < 0.02 && cerca(qf[2].x * w, 290, 3) && cerca(qf[3].y * h, 210, 3), "Si la hoja se sale por arriba, recorta en la orilla de la foto");
  // Pizarrón verde oscuro en una pared clara, con letras de gis
  const piz = [{ x: 30, y: 30 }, { x: 290, y: 40 }, { x: 285, y: 200 }, { x: 35, y: 210 }];
  const qp = detectarHoja(foto(w, h, piz, { fondo: [210, 205, 195], hoja: [35, 70, 50], tinta: [225, 225, 220] }));
  const dp = qp ? distancia(qp, piz, w, h) : Infinity;
  ok(dp <= 3, `Encuentra un pizarrón verde (oscuro) en una pared clara (a ${dp.toFixed(1)} puntos)`);
  // Foto que ya es pura hoja: no hay orilla, se usa completa
  const llena = foto(w, h, [{ x: -5, y: -5 }, { x: w + 5, y: -5 }, { x: w + 5, y: h + 5 }, { x: -5, y: h + 5 }]);
  ok(detectarHoja(llena) === null, "Si la hoja llena toda la foto, no inventa un recorte");
  // Una foto sin hoja (puro ruido)
  const data = new Uint8ClampedArray(w * h * 4).map((_, i) => i % 4 === 3 ? 255 : azar() * 255);
  ok(detectarHoja({ width: w, height: h, data }) === null, "En una foto sin hoja (puro ruido) no inventa un recorte");
}

// ---------- 4b. Afinar la orilla en una foto más grande ----------
{
  // La foto grande se achica 4 veces (promedio de cada cuadrito) para buscar la hoja, y se afina en la grande
  const reducir = (img, k) => {
    const w = Math.floor(img.width / k), h = Math.floor(img.height / k), data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += img.data[((y * k + j) * img.width + x * k + i) * 4 + c];
      data[(y * w + x) * 4 + c] = s / (k * k);
    }
    return { width: w, height: h, data };
  };
  const W = 1280, H = 960;
  const casos = [
    ["hoja sobre la mesa", [{ x: 240, y: 160 }, { x: 1081, y: 222 }, { x: 1010, y: 851 }, { x: 175, y: 770 }], {}],
    ["pizarrón verde en una pared clara", [{ x: 120, y: 118 }, { x: 1163, y: 160 }, { x: 1141, y: 803 }, { x: 139, y: 841 }], { fondo: [210, 205, 195], hoja: [35, 70, 50], tinta: [225, 225, 220] }]
  ];
  for (const [nombre, esq, colores] of casos) {
    const grande = foto(W, H, esq, colores), aprox = detectarHoja(reducir(grande, 4));
    const d0 = aprox ? distancia(aprox, esq, W, H) : Infinity;
    const fino = aprox && afinarBordes(grande, aprox, { adentro: 0 });
    const d1 = fino ? distancia(fino, esq, W, H) : Infinity;
    ok(d1 <= 1.2 && d1 < d0, `Afina la orilla de ${nombre}: de ${d0.toFixed(1)} a ${d1.toFixed(1)} puntos de las esquinas reales`);
  }
  const grande = foto(W, H, casos[0][1]), aprox = detectarHoja(reducir(grande, 4));
  const fino = afinarBordes(grande, aprox, { adentro: 0 }), adentro = afinarBordes(grande, aprox);
  const area = qq => areaCuadro(qq.map(p => ({ x: p.x * W, y: p.y * H })));
  ok(area(adentro) < area(fino) && area(fino) - area(adentro) < area(fino) * 0.01, "Mete la orilla un poquito (para que no quede una rayita de la mesa) sin cortar la hoja");
  // Hoja que se sale de la foto por arriba: ese lado se queda en la orilla de la foto
  const fuera = [{ x: 160, y: -60 }, { x: 1120, y: -30 }, { x: 1160, y: 800 }, { x: 120, y: 840 }];
  const gf = foto(W, H, fuera), af = detectarHoja(reducir(gf, 4)), ff = af && afinarBordes(gf, af, { adentro: 0 });
  ok(ff && ff[0].y < 0.01 && ff[1].y < 0.01 && cerca(ff[2].x * W, 1160, 1.5) && cerca(ff[3].y * H, 840, 1.5), "Si la hoja se sale de la foto, ese lado se queda en la orilla y los demás se afinan");
}

// ---------- 5. Enderezar ----------
{
  // Cada punto guarda su posición en el color (rojo = x, verde = y)
  const w = 256, h = 256, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; data[o] = x; data[o + 1] = y; data[o + 3] = 255; }
  const src = { width: w, height: h, data };
  const recto = enderezar(src, [{ x: 50, y: 20 }, { x: 150, y: 20 }, { x: 150, y: 220 }, { x: 50, y: 220 }], 100, 200);
  const px = (img, x, y) => { const o = (y * img.width + x) * 4; return [img.data[o], img.data[o + 1]]; };
  ok(recto.width === 100 && recto.height === 200 && px(recto, 10, 30)[0] === 60 && px(recto, 10, 30)[1] === 50 && px(recto, 99, 199)[0] === 149, "Recorta un rectángulo sin moverlo de lugar");
  const q = [{ x: 30, y: 40 }, { x: 220, y: 10 }, { x: 240, y: 250 }, { x: 10, y: 200 }];
  const inclinado = enderezar(src, q, 120, 160);
  const esq = [px(inclinado, 0, 0), px(inclinado, 119, 0), px(inclinado, 119, 159), px(inclinado, 0, 159)];
  ok(esq.every((c, i) => cerca(c[0], q[i].x, 3) && cerca(c[1], q[i].y, 3)), "Las esquinas de la hoja enderezada vienen de las esquinas marcadas en la foto");
}

// ---------- 6. Fondo blanco ----------
{
  // Papel con luz dispareja (más oscuro a la izquierda y abajo) y renglones de tinta azul
  const w = 600, h = 400, data = new Uint8ClampedArray(w * h * 4);
  const tinta = (x, y) => (y % 40) > 15 && (y % 40) < 22 && (x % 30) < 20 && x > 30 && x < 570;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const luz = 0.62 + 0.33 * (x / w) - 0.12 * (y / h), o = (y * w + x) * 4;
    const papel = [240 * luz, 228 * luz, 190 * luz], azul = [40 * luz, 60 * luz, 170 * luz];
    const c = tinta(x, y) ? azul : papel;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
  }
  const img = { width: w, height: h, data };
  const zonas = (res, cond) => { const v = []; for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) if (cond(x, y)) { const o = (y * w + x) * 4; v.push([res.data[o], res.data[o + 1], res.data[o + 2]]); } return v; };
  const papelDe = res => zonas(res, (x, y) => !tinta(x, y) && !tinta(x, y - 2) && !tinta(x, y + 2) && !tinta(x - 2, y) && !tinta(x + 2, y));
  const tintaDe = res => zonas(res, (x, y) => tinta(x, y) && tinta(x, y - 2) && tinta(x, y + 2) && tinta(x - 2, y) && tinta(x + 2, y));
  const color = mejorar(img, "mejorada");
  const pc = papelDe(color), tc = tintaDe(color);
  ok(pc.every(c => Math.min(...c) >= 245), `«Mejorada»: el papel queda blanco parejo aunque la luz sea dispareja y el papel amarillento (el más oscuro: ${Math.min(...pc.map(c => Math.min(...c)))})`);
  ok(tc.every(c => c[2] - c[0] >= 60 && c[0] <= 90), "«Mejorada»: la tinta azul sigue azul y más oscura");
  const gris = mejorar(img, "gris");
  ok(papelDe(gris).every(c => c[0] >= 245 && c[0] === c[1] && c[1] === c[2]) && tintaDe(gris).every(c => c[0] <= 60), "«Blanco y negro»: papel blanco y tinta casi negra");
  ok(mejorar(img, "original") === img, "«Original» deja la foto como está");
  // Pizarrón verde oscuro con gis: se invierte (gis oscuro sobre blanco)
  const piz = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, c = tinta(x, y) ? [215, 220, 210] : [38, 68, 52]; piz[o] = c[0]; piz[o + 1] = c[1]; piz[o + 2] = c[2]; piz[o + 3] = 255; }
  const pi = { width: w, height: h, data: piz };
  ok(esOscuro(grises(pi)) && !esOscuro(grises(img)), "Reconoce un pizarrón oscuro (y no confunde el papel con uno)");
  const pm = mejorar(pi, "mejorada");
  ok(papelDe(pm).every(c => c[0] >= 245) && tintaDe(pm).every(c => c[0] <= 80), "Pizarrón oscuro: el fondo queda blanco y el gis oscuro, para leerlo como una hoja");
}

// ---------- 7. Texto ----------
{
  const t = limpiarTexto("  La célula   es la unidad\n|\n— ~ .\nbási-\nca de la vida.\n\n\n\nNúcleo: ADN\n1.\nx = 2\nf(x) = x² → f'(x) = 2x\n~ |= -- ._");
  ok(t === "La célula es la unidad\nbásica de la vida.\n\nNúcleo: ADN\nx = 2\nf(x) = x² → f'(x) = 2x", "Limpia el texto: quita rayas y puntos sueltos, une «bási-ca», deja un solo renglón vacío entre párrafos y respeta las fórmulas");
  const datos = { text: "basura", blocks: [
    { paragraphs: [{ lines: [{ text: "Fotosíntesis\n", confidence: 91 }, { text: "%$#@ ~~\n", confidence: 12 }] }, { lines: [{ text: "Luz + agua + CO2\n", confidence: 78 }] }] },
    { paragraphs: [{ lines: [{ text: "Tarea: pág. 40\n", confidence: 88 }] }] }
  ] };
  ok(textoDeResultado(datos) === "Fotosíntesis\nLuz + agua + CO2\n\nTarea: pág. 40", "Del resultado del lector toma un renglón por renglón, un párrafo por zona de la foto, y deja fuera los renglones dudosos");
  ok(textoDeResultado({ text: "Hola\nmundo" }) === "Hola\nmundo", "Sin bloques, usa el texto tal cual (limpio)");
  ok(textoDeResultado({ blocks: [{ paragraphs: [{ lines: [{ text: "~~~", confidence: 5 }] }] }] }) === "", "Si no hay nada claro, no devuelve basura");
  const p = renglonesAPendientes("- Comprar bata\n• Leer cap. 3\n1. Tarea de cálculo\n2) Repasar\n[ ] Llevar USB\n[x] Pagar\n☐ Imprimir\n—\n\n  Estudiar  ");
  ok(JSON.stringify(p) === JSON.stringify(["Comprar bata", "Leer cap. 3", "Tarea de cálculo", "Repasar", "Llevar USB", "Pagar", "Imprimir", "Estudiar"]), "Una lista escaneada se vuelve pendientes: sin viñetas, números ni casillas");
}

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
