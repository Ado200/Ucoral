// Prueba de las hojas a mano en un navegador de verdad: escribir con un lápiz (con presión), el mouse y el dedo,
// borrar, deshacer, marcatextos, leer tu letra en el aparato, corregir lo leído, buscar dentro de tu letra (también
// con una letra cambiada), moverse y acercar con los dedos, descargar en SVG, y el reconocedor del navegador cuando existe.
// La letra «a mano» sale de las letras Hershey (un solo trazo, de molde y corrida): paquete hersheytext de npm.
//   npm install --no-save --no-package-lock tesseract.js@5.1.1 tesseract.js-core@5.1.1 @tesseract.js-data/spa@1.0.0 hersheytext@2.0.0
// (o LECTOR_MODULOS=/ruta/a/node_modules y HERSHEY=/ruta/a/hersheytext.json). Necesita el comando openssl.
// Uso: node pruebas/mano.mjs
import { chromium, devices } from "playwright";
import http from "node:http";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { readFile, mkdtemp } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/Ucoral/";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".woff2": "font/woff2",
  ".wasm": "application/wasm", ".gz": "application/gzip" };

// ---------- La app ----------
const app = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404); return res.end(); }
  let ruta = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (ruta.endsWith("/")) ruta += "index.html";
  if (ruta.includes("..")) { res.writeHead(400); return res.end(); }
  try { const c = await readFile(join(RAIZ, ruta)); res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream" }); res.end(c); }
  catch { res.writeHead(404); res.end("No existe"); }
});
await new Promise(r => app.listen(0, "127.0.0.1", r));
const APP = `http://127.0.0.1:${app.address().port}${BASE}`;

// ---------- «jsdelivr» de mentira: /npm/<paquete>@<versión>/<archivo>, solo con la versión instalada ----------
const MODULOS = process.env.LECTOR_MODULOS || join(RAIZ, "node_modules");
const pedidosCdn = [], rechazadosCdn = [];
const carpeta = await mkdtemp(join(tmpdir(), "ucoral-cdn-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(carpeta, "llave.pem"), "-out", join(carpeta, "cert.pem"),
  "-days", "1", "-subj", "/CN=cdn.jsdelivr.net"], { stdio: "ignore" });
const cdn = https.createServer({ key: readFileSync(join(carpeta, "llave.pem")), cert: readFileSync(join(carpeta, "cert.pem")) }, async (req, res) => {
  const m = decodeURIComponent(new URL(req.url, "https://x").pathname).match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@v?([^/]+)\/(.+)$/);
  pedidosCdn.push(req.url);
  try {
    if (!m || m[3].includes("..")) throw new Error("dirección rara");
    const instalada = JSON.parse(await readFile(join(MODULOS, m[1], "package.json"), "utf8")).version;
    if (instalada !== m[2]) throw new Error(`pidió ${m[1]}@${m[2]} y la instalada es ${instalada}`);
    const c = await readFile(join(MODULOS, m[1], m[3]));
    res.writeHead(200, { "Content-Type": TIPOS[extname(m[3])] || "application/octet-stream", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=31536000, immutable" });
    res.end(c);
  } catch (e) {
    rechazadosCdn.push(`${req.url} (${e.message})`);
    res.writeHead(404, { "Access-Control-Allow-Origin": "*" }); res.end();
  }
});
await new Promise(r => cdn.listen(0, "127.0.0.1", r));

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };

// Chromium manda cdn.jsdelivr.net a este equipo (sin pasar por un proxy, aunque el sistema tenga uno configurado)
// Sin proxy (para llegar al CDN falso) y en UTF-8: con el idioma «C», Chromium nombra «download» a los archivos con acentos
const sinProxy = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k))), LANG: "C.UTF-8", LC_ALL: "C.UTF-8" };
const navegador = await chromium.launch({
  args: [`--host-resolver-rules=MAP cdn.jsdelivr.net 127.0.0.1:${cdn.address().port}`, "--ignore-certificate-errors", "--no-proxy-server"], env: sinProxy
});

// ---------- Escribir como una persona: con el lápiz (con presión), el mouse o el dedo ----------
// Letras Hershey (de un solo trazo, como a mano): «futural» es de molde y «scripts» es corrida
const HERSHEY = JSON.parse(readFileSync(process.env.HERSHEY || join(MODULOS, "hersheytext", "hersheytext.json"), "utf8"));
function trazosDe(frase, fuente, x0, base, alto, semilla = 3, temblor = 0.5) {
  let s = semilla;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const chars = HERSHEY[fuente].chars, esc = alto / 21, r = [];
  let x = x0;
  for (const ch of frase) {
    if (ch === " ") { x += 10 * esc; continue; }
    const g = chars[ch.charCodeAt(0) - 33];
    if (!g) continue;
    for (const parte of g.d.split("M").filter(Boolean)) {
      const nums = parte.replace(/L/g, " ").trim().split(/[\s,]+/).map(Number), pts = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push([x + (nums[i] + (azar() - 0.5) * temblor) * esc, base - 22 * esc + (nums[i + 1] + (azar() - 0.5) * temblor) * esc]);
      r.push(pts);
    }
    x += g.o * 1.68 * esc;
  }
  return r;
}
// Un punto cada 2 unidades, como llegan del lápiz
function densificar(pts, paso = 2) {
  const r = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / paso));
    for (let k = 1; k <= n; k++) r.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return r;
}
let cdp = null;
const medidas = () => p.evaluate(() => {
  const z = document.getElementById("maZona"), r = z.getBoundingClientRect();
  return { left: r.left, top: r.top, s: document.getElementById("maHoja").getBoundingClientRect().width / 1000, sl: z.scrollLeft, st: z.scrollTop };
});
// Los trazos se dibujan en el siguiente cuadro: esperar dos cuadros, no un tiempo fijo (sin GPU un cuadro tarda hasta 200 ms)
const pintado = (pg = p) => pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function escribir(trazos, { tipo = "pen", presion = (i, n) => 0.45 + 0.35 * Math.sin(Math.PI * i / Math.max(1, n - 1)) } = {}) {
  const m = await medidas();
  const enPantalla = ([x, y]) => ({ x: m.left + x * m.s - m.sl, y: m.top + y * m.s - m.st });
  for (const t of trazos) {
    // Los eventos de un trazo se mandan seguidos (en orden), sin esperar a que el navegador conteste cada uno
    const pts = densificar(t, 3), envios = [];
    for (let i = 0; i < pts.length; i++) {
      const q = enPantalla(pts[i]);
      envios.push(cdp.send("Input.dispatchMouseEvent", { type: i ? "mouseMoved" : "mousePressed", x: q.x, y: q.y, button: "left", buttons: 1, clickCount: 1, pointerType: tipo === "pen" ? "pen" : "mouse", ...(tipo === "pen" ? { force: presion(i, pts.length) } : {}) }));
    }
    const q = enPantalla(pts[pts.length - 1]);
    envios.push(cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: q.x, y: q.y, button: "left", buttons: 0, clickCount: 1, pointerType: tipo === "pen" ? "pen" : "mouse" }));
    await Promise.all(envios);
  }
  await pintado();
}
async function tocar(caminos) {
  // caminos: [[{x, y}, …] por dedo], en pixeles de la pantalla, todos del mismo largo
  const pasos = caminos[0].length;
  for (let i = 0; i < pasos; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: caminos.map((c, k) => ({ x: c[i].x, y: c[i].y, id: k + 1, radiusX: 4, radiusY: 4 })) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pintado();
}
// La hoja se abre con una animación: hasta que termina, no está en su lugar
const hojaLista = (pg = p) => pg.waitForFunction(() => { const d = document.getElementById("dlgMano"); return d.open && d.getAnimations({ subtree: true }).every(a => a.playState !== "running"); });
const notas = () => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));
const deLaHoja = async () => (await notas()).find(n => (n.hojas || []).length);
// Qué tan grueso quedó un trazo horizontal: pixeles oscuros en la columna x, entre y0 y y1 (en unidades de la hoja)
const grosorEn = (x, y0, y1) => p.evaluate(({ x, y0, y1 }) => {
  const z = document.getElementById("maZona"), s = document.getElementById("maHoja").getBoundingClientRect().width / 1000;
  const c = document.getElementById("maFondo"), dpr = c.width / z.clientWidth;
  const X = Math.round((x * s - z.scrollLeft) * dpr), Y0 = Math.round((y0 * s - z.scrollTop) * dpr), Y1 = Math.round((y1 * s - z.scrollTop) * dpr);
  const d = c.getContext("2d").getImageData(X, Y0, 1, Y1 - Y0).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) n++;
  return n;
}, { x, y0, y1 });
const colorEn = (x, y) => p.evaluate(({ x, y }) => {
  const z = document.getElementById("maZona"), s = document.getElementById("maHoja").getBoundingClientRect().width / 1000;
  const c = document.getElementById("maFondo"), dpr = c.width / z.clientWidth;
  return [...c.getContext("2d").getImageData(Math.round((x * s - z.scrollLeft) * dpr), Math.round((y * s - z.scrollTop) * dpr), 1, 1).data].slice(0, 3);
}, { x, y });

// ---------- En la computadora, con un lápiz ----------
const ctx = await navegador.newContext({ viewport: { width: 1200, height: 860 }, hasTouch: true, ignoreHTTPSErrors: true, acceptDownloads: true });
const p = await ctx.newPage();
const errores = [];
p.on("pageerror", e => errores.push(e.message));
if (process.env.VER_CONSOLA) p.on("console", m => console.log("  [consola]", m.type(), m.text().slice(0, 300)));
cdp = await ctx.newCDPSession(p);
await p.goto(APP);
await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
// La versión que se ve es la de js/app.js (así se sabe que no quedó una copia vieja en la caché)
const VERSION = readFileSync(join(RAIZ, "js/app.js"), "utf8").match(/VERSION = "([\d.]+)"/)[1];
ok((await p.textContent("#version")).includes(VERSION), "Versión " + VERSION);

await p.click("#fab");
ok(await p.isVisible('#menuNuevo [data-nuevo="mano"]'), "El menú «+» ofrece «A mano»");
await p.click('#menuNuevo [data-nuevo="mano"]');
await hojaLista();
ok(await p.evaluate(() => document.getElementById("editor").open), "Abre la hoja para escribir sobre un apunte nuevo");
const R = await p.evaluate(async () => { const z = document.getElementById("maZona"); return { ancho: z.clientWidth, alto: z.clientHeight, hoja: document.getElementById("maHoja").getBoundingClientRect().height }; });
ok(R.ancho > 900 && R.alto > 500 && R.hoja > R.alto, `La hoja ocupa casi toda la ventana y se desplaza hacia abajo (${R.ancho}×${R.alto}, hoja de ${Math.round(R.hoja)} px)`);

// Con presión: el mismo trazo, suave y fuerte
const REN = 45;   // el renglón en una pantalla de computadora
await escribir([[[300, 9 * REN], [700, 9 * REN]]], { presion: () => 0.15 });
await escribir([[[300, 11 * REN], [700, 11 * REN]]], { presion: () => 0.95 });
const suave = await grosorEn(500, 9 * REN - 15, 9 * REN + 15), fuerte = await grosorEn(500, 11 * REN - 15, 11 * REN + 15);
ok(suave >= 1 && fuerte >= suave * 2, `La presión del lápiz cambia el grosor (${suave} px suave, ${fuerte} px fuerte)`);
ok(await p.evaluate(() => document.getElementById("maSoloLapiz").checked), "Al usar un lápiz, el dedo deja de rayar (para apoyar la palma)");

// Borrador: pasa por encima de las dos rayas y las quita; Deshacer las regresa
await p.click('#dlgMano [data-herr="borrador"]');
await escribir([[[500, 8 * REN], [500, 12 * REN]]]);
ok(await grosorEn(500, 9 * REN - 15, 9 * REN + 15) === 0 && await grosorEn(500, 11 * REN - 15, 11 * REN + 15) === 0, "El borrador quita los trazos que toca");
await p.click("#maDeshacer");
await pintado();
ok(await grosorEn(500, 9 * REN - 15, 9 * REN + 15) > 0 && await grosorEn(500, 11 * REN - 15, 11 * REN + 15) > 0, "«Deshacer» regresa lo borrado");
await p.keyboard.press("Control+Shift+Z");
await pintado();
ok(await grosorEn(500, 11 * REN - 15, 11 * REN + 15) === 0, "«Rehacer» (Ctrl+Mayús+Z) lo vuelve a borrar");
await p.click('#dlgMano [data-herr="pluma"]');

// Tres renglones: dos de molde con el lápiz y uno de letra corrida con el mouse
const L1 = trazosDe("La mitosis tiene cuatro fases", "futural", 90, 3 * REN, REN * 0.62, 5);
const L2 = trazosDe("Examen de calculo el viernes", "scripts", 90, 5 * REN, REN * 0.6, 7);
const L3 = trazosDe("Derivadas y limites", "futural", 90, 7 * REN, REN * 0.62, 9);
await escribir(L1);
await escribir(L2, { tipo: "mouse" });
await escribir(L3);
const antes = await p.evaluate(() => document.getElementById("maDeshacer").disabled);
ok(!antes, "Cada trazo se puede deshacer");
// Marcatextos amarillo y una raya de pluma que lo cruza: el marcatextos queda debajo de la tinta
await p.click('#dlgMano [data-herr="marca"]');
await escribir([[[300, 13 * REN], [600, 13 * REN]]]);
await p.click('#dlgMano [data-herr="pluma"]');
await escribir([[[450, 12 * REN], [450, 14 * REN]]]);
const amarillo = await colorEn(350, 13 * REN), cruce = await colorEn(450, 13 * REN);
ok(amarillo[0] > 200 && amarillo[1] > 180 && amarillo[2] < 190, `El marcatextos pinta de amarillo (${amarillo})`);
ok(cruce[0] + cruce[1] + cruce[2] < 300, `La tinta queda encima del marcatextos (${cruce})`);
// Lo quito para que no estorbe al leer
await p.click('#dlgMano [data-herr="borrador"]');
await escribir([[[320, 13 * REN], [580, 13 * REN]]]);
await p.click('#dlgMano [data-herr="pluma"]');

// Leer la letra: en la pausa, o al abrir «Texto de tu letra»
await p.click("#maTextoCaja summary");
// Hasta que termine de leer lo último (pudo empezar a leer en una pausa, antes del marcatextos)
await p.waitForFunction(() => !document.getElementById("dlgMano").hasAttribute("aria-busy") && /Así leí tu letra/.test(document.getElementById("maEstado").textContent) && /mitosis/i.test(document.getElementById("maTexto").value), null, { timeout: 120000 }).catch(() => {});
const leido = await p.inputValue("#maTexto");
console.log("  Leído:", JSON.stringify(leido));
ok(/mitosis/i.test(leido) && /cuatro/i.test(leido) && /fases/i.test(leido), "Lee la letra de molde del primer renglón");
ok(/limites/i.test(leido) && /(derivadas|denvadas|dervadas)/i.test(leido), "Lee el tercer renglón");
const corrida = ["examen", "calculo", "viernes"].filter(w => new RegExp(w, "i").test(leido));
console.log(`  De la letra corrida leyó ${corrida.length} de 3 palabras: ${corrida.join(", ") || "ninguna"}`);
const aviso = await p.textContent("#maEstado");
ok(/Así leí tu letra/.test(aviso), "Avisa que el texto se puede corregir" + (/Así leí/.test(aviso) ? "" : ` (dice: «${aviso}»)`));

// Corregir: agregar una palabra que no se escribió y ver que la búsqueda la usa
await p.fill("#maTexto", leido + "\nfotosintesis");
await p.click("#maListo");
await p.waitForFunction(() => !document.getElementById("dlgMano").open);
await p.waitForTimeout(900);
ok(await p.isVisible("#edHojas .ed-hoja img"), "La hoja queda en el apunte, con su vista previa");
ok(/mitosis/i.test(await p.textContent("#edHojas figcaption")), "Debajo de la hoja se ve lo que se leyó: " + (await p.textContent("#edHojas figcaption")));
ok(/^A mano · /.test(await p.inputValue("#edTitulo")), "El apunte nuevo se titula solo: " + await p.inputValue("#edTitulo"));
await p.click("#edCerrar");
await p.waitForTimeout(500);
const n1 = await deLaHoja();
const h1 = n1 && n1.hojas[0];
ok(h1 && h1.trazos.length >= L1.length + L2.length + L3.length && h1.trazos.every(t => Array.isArray(t.p) && t.p.every(Number.isInteger)), `Se guardan los trazos en números enteros (${h1 ? h1.trazos.length : 0} trazos, ${h1 ? JSON.stringify(h1.trazos).length : 0} caracteres)`);
ok(h1 && h1.corregido && /fotosintesis/.test(h1.texto) && h1.palabras.length >= 6 && h1.palabras.every(w => w.w > 0 && w.h > 0), `Se guarda el texto corregido y dónde está cada palabra (${h1 ? h1.palabras.length : 0} palabras)`);

// ---------- Buscar dentro de tu letra ----------
ok(await p.isVisible(".tarjeta .tarjeta-hoja"), "La tarjeta del apunte muestra la hoja");
const buscar = async q => { await p.fill("#buscar", q); await p.waitForTimeout(250); return p.$$eval(".tarjeta", ts => ts.length); };
ok(await buscar("mitosis") === 1, "Buscar «mitosis» encuentra la hoja escrita a mano");
const src = await p.getAttribute(".tarjeta .tarjeta-hoja", "src");
ok(/fill-opacity="\.55"/.test(decodeURIComponent(src)), "Y resalta la palabra en tu letra");
ok(await buscar("mitocis") === 1, "Encuentra aunque el lector (o tú) cambie una letra: «mitocis»");
ok(await buscar("fotosintesis") === 1, "Encuentra lo que corregiste a mano en el texto");
ok(await buscar("zanahoria") === 0, "No encuentra lo que no está escrito");
await buscar("mitosis");
await p.click(".tarjeta .tarjeta-abrir");
await p.waitForFunction(() => document.getElementById("editor").open);
ok(/fill-opacity="\.55"/.test(decodeURIComponent(await p.getAttribute("#edHojas img", "src"))), "En el apunte, la vista previa también resalta lo que buscaste");
await p.click("#edHojas .ed-hoja-abrir");
await hojaLista();
ok(/Resalté/.test(await p.textContent("#maEstado")), "Al abrir la hoja desde la búsqueda, lo encontrado sale resaltado");

// ---------- Moverse con los dedos ----------
const m0 = await medidas();
const trazosAntes = (await deLaHoja()).hojas[0].trazos.length;
await tocar([[0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ x: m0.left + 400, y: m0.top + 400 - k * 25 }))]);
await p.waitForTimeout(700);
const m1 = await medidas();
ok(m1.st > m0.st + 100, `Con el lápiz activado, un dedo desplaza la hoja en vez de rayar (bajó ${Math.round(m1.st - m0.st)} px)`);
await tocar([
  [0, 1, 2, 3, 4, 5].map(k => ({ x: m0.left + 450 - k * 30, y: m0.top + 300 })),
  [0, 1, 2, 3, 4, 5].map(k => ({ x: m0.left + 550 + k * 30, y: m0.top + 300 }))
]);
await p.waitForTimeout(200);
const m2 = await medidas();
ok(m2.s > m1.s * 1.5, `Con dos dedos se acerca la hoja (de ${m1.s.toFixed(2)} a ${m2.s.toFixed(2)} px por unidad)`);
await p.click("#maMas");
for (let i = 0; i < 5; i++) await p.click("#maAlejar");
ok(Math.abs((await medidas()).s - m0.s) < 0.01, "«Alejar» la regresa al ancho de la ventana");

// Papel, SVG y «Borrar todo»
await p.check('input[name="maPapel"][value="cuadricula"]');
const [descarga] = await Promise.all([p.waitForEvent("download"), p.click("#maSvg")]);
const svg = readFileSync(await descarga.path(), "utf8");
ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1000 /.test(svg) && (svg.match(/<path /g) || []).length > 50 && /\.svg$/.test(descarga.suggestedFilename()), `«Descargar SVG» guarda la hoja en un formato abierto (${descarga.suggestedFilename()}, ${Math.round(svg.length / 1024)} KB)`);
await p.click("#maLimpiar");
await p.waitForTimeout(100);
ok(await p.evaluate(() => /Borré la hoja/.test(document.body.textContent)), "«Borrar todo» avisa y se puede deshacer");
await p.click("#maDeshacer");
await p.click("#maListo");
await p.waitForTimeout(900);
const n2 = await deLaHoja();
ok(n2.hojas[0].fondo === "cuadricula" && n2.hojas[0].trazos.length === trazosAntes, "Se guarda el papel elegido y lo que se deshizo regresó completo");

// Compartir y PDF llevan la hoja como imagen; solo se aceptan imágenes data: (sin código metido)
const imagenes = await p.evaluate(async () => {
  const c = await import("./js/compartir.js"), t = await import("./js/trazos.js");
  const n = (await new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; })).find(n => (n.hojas || []).length);
  return { imgs: c.imagenesDe(n).map(s => s.slice(0, 30)), malas: ['x" onerror="alert(1)', "javascript:alert(1)", "https://malo.example/a.png", 'data:image/png;base64,AAA" onload="x'].filter(t.esImagenSegura).length, buena: t.esImagenSegura("data:image/png;base64,iVBORw0KGgo=") };
});
ok(imagenes.imgs.length === 1 && imagenes.imgs[0].startsWith("data:image/svg+xml"), "Al compartir o exportar a PDF, la hoja va como imagen SVG");
ok(imagenes.malas === 0 && imagenes.buena, "Las imágenes de una nota compartida no pueden traer código");

// Después de recargar, la hoja sigue ahí
await p.click("#edCerrar");
await p.reload();
await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
await p.fill("#buscar", "");
await p.click(".tarjeta .tarjeta-abrir");
await p.waitForFunction(() => document.getElementById("editor").open);
await p.click("#edHojas .ed-hoja-abrir");
await hojaLista();
await pintado();
ok(await grosorEn(90 + 5, 3 * REN - 30, 3 * REN + 5) > 0, "Al recargar, la hoja se abre con lo escrito");
await p.keyboard.press("Escape");
await p.waitForFunction(() => !document.getElementById("dlgMano").open);
ok(await p.evaluate(() => document.getElementById("editor").open), "Esc cierra la hoja y deja el apunte abierto");
await p.click("#edCerrar");

// ---------- Con el reconocedor de letra del navegador (como Chrome en ChromeOS) ----------
const p2 = await ctx.newPage();
p2.on("pageerror", e => errores.push(e.message));
await p2.addInitScript(() => {
  window.HandwritingStroke = class { constructor() { this.puntos = []; } addPoint(q) { this.puntos.push(q); } };
  navigator.queryHandwritingRecognizer = async c => (c.languages.includes("es") ? { textAlternatives: true, textSegmentation: true } : null);
  navigator.createHandwritingRecognizer = async () => ({
    startDrawing: () => {
      const trazos = [];
      return {
        addStroke: s => trazos.push(s),
        getPrediction: async () => [{ text: "hola mundo", segmentationResult: [
          { grapheme: "h", beginIndex: 0, endIndex: 1, drawingSegments: [{ strokeIndex: 0, beginPointIndex: 0, endPointIndex: trazos[0].puntos.length - 1 }] },
          { grapheme: "m", beginIndex: 5, endIndex: 6, drawingSegments: [{ strokeIndex: trazos.length - 1, beginPointIndex: 0, endPointIndex: trazos[trazos.length - 1].puntos.length - 1 }] }
        ] }, { text: "hola munda" }],
        clear() {}
      };
    },
    finish() {}
  });
});
const cdpAntes = cdp;
await p2.goto(APP);
await p2.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
cdp = await ctx.newCDPSession(p2);
await p2.click("#fab");
await p2.click('#menuNuevo [data-nuevo="mano"]');
await hojaLista(p2);
{
  const m = await p2.evaluate(() => { const z = document.getElementById("maZona"), r = z.getBoundingClientRect(); return { left: r.left, top: r.top, s: document.getElementById("maHoja").getBoundingClientRect().width / 1000 }; });
  for (const t of trazosDe("hola mundo", "futural", 90, 3 * REN, REN * 0.62, 11)) {
    const pts = densificar(t);
    for (let i = 0; i < pts.length; i++) await cdp.send("Input.dispatchMouseEvent", { type: i ? "mouseMoved" : "mousePressed", x: m.left + pts[i][0] * m.s, y: m.top + pts[i][1] * m.s, button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.6 });
    const u = pts[pts.length - 1];
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: m.left + u[0] * m.s, y: m.top + u[1] * m.s, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
  }
}
await p2.click("#maListo");
await p2.waitForFunction(() => /hola mundo/.test(document.querySelector("#edHojas figcaption")?.textContent || ""), null, { timeout: 10000 }).catch(() => {});
ok(/hola mundo/.test(await p2.textContent("#edHojas").catch(() => "")), "Si el navegador trae reconocedor de letra, lo usa (sin descargar el lector)");
await p2.click("#edCerrar");
await p2.waitForTimeout(500);
const n3 = (await p2.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }))).find(n => (n.hojas || []).some(h => /hola/.test(h.texto)));
ok(n3 && n3.hojas[0].palabras.some(w => w.t === "munda"), "Guarda también las otras lecturas del reconocedor para buscar");
await p2.close();
cdp = cdpAntes;

// ---------- En el celular, con el dedo ----------
const cel = await navegador.newContext({ ...devices["Pixel 7"], ignoreHTTPSErrors: true });
const pc = await cel.newPage();
pc.on("pageerror", e => errores.push(e.message));
await pc.goto(APP);
await pc.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
await pc.click("#fab");
await pc.click('#menuNuevo [data-nuevo="mano"]');
await hojaLista(pc);
const enCel = await pc.evaluate(() => { const d = document.getElementById("dlgMano").getBoundingClientRect(), z = document.getElementById("maZona"); return { d: [d.width, d.height], z: [z.clientWidth, z.clientHeight], ventana: [innerWidth, innerHeight] }; });
ok(Math.abs(enCel.d[0] - enCel.ventana[0]) <= 1 && Math.abs(enCel.d[1] - enCel.ventana[1]) <= 1 && enCel.z[1] > enCel.ventana[1] * 0.6, `En el celular la hoja ocupa toda la pantalla (${enCel.z.join("×")} para escribir)`);
const cdpCel = await cel.newCDPSession(pc);
const mc = await pc.evaluate(() => { const z = document.getElementById("maZona"), r = z.getBoundingClientRect(); return { left: r.left, top: r.top }; });
for (let k = 0; k < 2; k++) {
  const pts = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ x: mc.left + 60 + i * 20, y: mc.top + 120 + k * 50 + Math.sin(i) * 8 }));
  for (let i = 0; i < pts.length; i++) await cdpCel.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [{ x: pts[i].x, y: pts[i].y, id: 1, radiusX: 4, radiusY: 4 }] });
  await cdpCel.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
// Cambiar de app justo después de escribir (antes de que se guarde solo): lo escrito ya tiene que estar guardado
const notasCel = () => pc.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));
const visible = v => pc.evaluate(v => { Object.defineProperty(document, "visibilityState", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
await visible("hidden");
await pc.waitForTimeout(150);
const alSalir = (await notasCel()).find(n => (n.hojas || []).length);
ok(alSalir && alSalir.hojas[0].trazos.length === 2, `Si cambias de app justo después de escribir, lo escrito ya quedó guardado (${alSalir ? alSalir.hojas[0].trazos.length : 0} trazos)`);
await visible("visible");
await pc.click("#maListo");
await pc.waitForTimeout(800);
const enCelular = await notasCel();
const hc = enCelular.find(n => (n.hojas || []).length);
ok(hc && hc.hojas[0].trazos.length === 2 && hc.hojas[0].renglon >= 70, `Con el dedo se escribe, con renglones más anchos en el celular (${hc ? hc.hojas[0].trazos.length : 0} trazos, renglón de ${hc ? hc.hojas[0].renglon : "?"})`);
await cel.close();

ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
app.close();
cdn.close();
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
