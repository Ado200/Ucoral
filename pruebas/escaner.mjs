// Prueba del escáner en un navegador de verdad, con fotos de mentira hechas aquí: una hoja chueca sobre una mesa
// (en perspectiva, con luz dispareja), recortarla, enderezarla, filtros, sacar su texto con el lector, agregarlo
// a la nota, escanear una foto que ya estaba en la nota, una lista que se vuelve pendientes, y que el lector
// funcione sin internet después de usarlo una vez.
// El lector (tesseract.js) se sirve desde un «jsdelivr» de mentira en este equipo, con los paquetes de npm:
//   npm install --no-save --no-package-lock tesseract.js@5.1.1 @tesseract.js-data/spa@1.0.0
// (o LECTOR_MODULOS=/ruta/a/node_modules si están en otro lado). Necesita el comando openssl.
// Uso: node pruebas/escaner.mjs
import { chromium } from "playwright";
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
const cerca = (a, b, margen) => Math.abs(a - b) <= margen;

// Chromium manda cdn.jsdelivr.net a este equipo (sin pasar por un proxy, aunque el sistema tenga uno configurado)
const sinProxy = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k)));
const navegador = await chromium.launch({
  args: [`--host-resolver-rules=MAP cdn.jsdelivr.net 127.0.0.1:${cdn.address().port}`, "--ignore-certificate-errors", "--no-proxy-server"], env: sinProxy
});
const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 }, ignoreHTTPSErrors: true });
const p = await ctx.newPage();
const errores = [], consola = [];
p.on("pageerror", e => errores.push(e.message));
p.on("console", m => { if (["error", "warning"].includes(m.type())) consola.push(m.text()); });
if (process.env.VER_CONSOLA) p.on("console", m => console.log("  [consola]", m.type(), m.text().slice(0, 300)));

const notas = () => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));
const aviso = () => p.locator("#esAviso").textContent();
const esquinas = () => p.$$eval("#esLienzo .es-esquina", bs => bs.map(b => ({ x: parseFloat(b.style.left) / 100, y: parseFloat(b.style.top) / 100 })));

// Una cámara de mentira (foco 0.6 de la diagonal, centrada): dónde se ven las esquinas de una hoja girada en el espacio
function proyectar(ancho, alto, giros, f, u0, v0, dist) {
  const [ax, ay, az] = giros.map(g => g * Math.PI / 180);
  return [[0, 0], [ancho, 0], [ancho, alto], [0, alto]].map(([x, y]) => {
    let X = x - ancho / 2, Y = y - alto / 2, Z = 0;
    [Y, Z] = [Y * Math.cos(ax) - Z * Math.sin(ax), Y * Math.sin(ax) + Z * Math.cos(ax)];
    [X, Z] = [X * Math.cos(ay) + Z * Math.sin(ay), -X * Math.sin(ay) + Z * Math.cos(ay)];
    [X, Y] = [X * Math.cos(az) - Y * Math.sin(az), X * Math.sin(az) + Y * Math.cos(az)];
    return { x: f * X / (Z + dist) + u0, y: f * Y / (Z + dist) + v0 };
  });
}

// La «foto»: mesa de madera con luz dispareja y la hoja (texto negro sobre papel crema) en perspectiva;
// o un pizarrón verde con gis en una pared clara
async function foto(renglones, esq, { ancho = 1600, alto = 1200, hojaW = 1300, hojaH = 1000, pizarron = false } = {}) {
  const url = await p.evaluate(async ({ renglones, esq, ancho, alto, hojaW, hojaH, pizarron }) => {
    const m = await import("./js/escaner.js");
    const hoja = document.createElement("canvas");
    hoja.width = hojaW; hoja.height = hojaH;
    const h = hoja.getContext("2d");
    h.fillStyle = pizarron ? "#2e4a3b" : "#f3efe4"; h.fillRect(0, 0, hojaW, hojaH);
    h.fillStyle = pizarron ? "#ecebe3" : "#1a1d27"; h.font = "600 66px sans-serif"; h.textBaseline = "top";
    renglones.forEach((r, i) => h.fillText(r, 80, 90 + i * 120));
    const hd = h.getImageData(0, 0, hojaW, hojaH).data;
    const c = document.createElement("canvas");
    c.width = ancho; c.height = alto;
    const f = c.getContext("2d"), img = f.createImageData(ancho, alto), d = img.data;
    const H = m.homografia(esq, [{ x: 0, y: 0 }, { x: hojaW, y: 0 }, { x: hojaW, y: hojaH }, { x: 0, y: hojaH }]);
    let s = 1;
    const azar = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
      const q = m.aplicar(H, x + 0.5, y + 0.5), o = (y * ancho + x) * 4, luz = 0.72 + 0.26 * (x / ancho) - 0.12 * (y / alto);
      let col;
      if (q.x >= 0 && q.y >= 0 && q.x < hojaW && q.y < hojaH) { const k = ((q.y | 0) * hojaW + (q.x | 0)) * 4; col = [hd[k], hd[k + 1], hd[k + 2]]; }
      else col = pizarron ? [212 - 12 * Math.sin(x / 400), 206 - 12 * Math.sin(x / 400), 194] : [96 + 26 * Math.sin(y / 21 + x / 300), 64 + 16 * Math.sin(y / 21 + x / 300), 42];
      const r = (azar() - 0.5) * 14;
      d[o] = col[0] * luz + r; d[o + 1] = col[1] * luz + r; d[o + 2] = col[2] * luz + r; d[o + 3] = 255;
    }
    f.putImageData(img, 0, 0);
    return c.toDataURL("image/jpeg", 0.92);
  }, { renglones, esq, ancho, alto, hojaW, hojaH, pizarron });
  return { name: "pizarron.jpg", mimeType: "image/jpeg", buffer: Buffer.from(url.split(",")[1], "base64") };
}

await p.goto(APP);
await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
ok(await p.evaluate(() => !!navigator.serviceWorker.controller), "El modo sin conexión (sw.js) ya controla la página");

const ESQ = proyectar(1300, 1000, [24, -20, 5], 1200, 800, 600, 1900);
ok(ESQ.every(q => q.x > 40 && q.x < 1560 && q.y > 40 && q.y < 1160), "(La hoja de mentira cabe en la foto: " + ESQ.map(q => `${q.x | 0},${q.y | 0}`).join(" · ") + ")");
const HOJA = await foto(["La célula", "Es la unidad básica de la vida.", "Tiene membrana, citoplasma", "y núcleo."], ESQ);

// ---------- 1. Escanear desde el menú «+» ----------
await p.click("#fab");
ok(await p.isVisible('#menuNuevo [data-nuevo="escanear"]'), "El menú «+» ofrece «Escanear»");
const [selector] = await Promise.all([p.waitForEvent("filechooser"), p.click('#menuNuevo [data-nuevo="escanear"]')]);
ok(await p.evaluate(() => document.getElementById("editor").open), "«Escanear» abre un apunte nuevo y, en el mismo toque, el selector de fotos");
await selector.setFiles(HOJA);
await p.waitForFunction(() => document.getElementById("dlgEscanear").open && !document.getElementById("dlgEscanear").hasAttribute("aria-busy"), null, { timeout: 15000 });
ok(/Encontré la orilla/.test(await aviso()), "Encuentra la hoja sola: «" + (await aviso()) + "»");
const q1 = await esquinas();
const errorEsq = Math.max(...q1.map((q, i) => Math.hypot(q.x * 1600 - ESQ[i].x, q.y * 1200 - ESQ[i].y)));
ok(errorEsq < 6, `Las esquinas quedan sobre las puntas de la hoja (a ${errorEsq.toFixed(1)} puntos de 1600, contando que se meten un poquito)`);
ok(await p.isVisible("#esLienzo .es-esquina") && await p.isVisible("#esRecortar") && await p.isHidden("#esGuardar"), "Paso 1: se ven las 4 esquinas para moverlas y «Recortar»");

// Girar cuatro veces deja todo como estaba
const anchoAntes = await p.$eval("#esFoto", c => c.width / c.height);
await p.click("#esGirar");
const anchoGirado = await p.$eval("#esFoto", c => c.width / c.height), q2 = await esquinas();
ok(cerca(anchoGirado, 1 / anchoAntes, 0.02) && cerca(q2[1].x, 1 - q1[0].y, 0.002) && cerca(q2[1].y, q1[0].x, 0.002), "«Girar» gira la foto un cuarto de vuelta y las esquinas con ella");
for (let i = 0; i < 3; i++) await p.click("#esGirar");
const q3 = await esquinas();
ok(q3.every((q, i) => cerca(q.x, q1[i].x, 0.002) && cerca(q.y, q1[i].y, 0.002)), "Cuatro giros dejan todo como estaba");

// Con el teclado
await p.focus('#esLienzo .es-esquina[data-esquina="0"]');
await p.keyboard.press("ArrowRight"); await p.keyboard.press("Shift+ArrowDown");
const q4 = await esquinas();
ok(cerca(q4[0].x - q1[0].x, 0.005, 0.0005) && cerca(q4[0].y - q1[0].y, 0.025, 0.0005), "Las esquinas se mueven con las flechas (y con Mayús, más)");
ok(/arriba a la izquierda/.test(await p.getAttribute('#esLienzo .es-esquina[data-esquina="0"]', "aria-label")), "Cada esquina dice cuál es (para lectores de pantalla)");
await p.keyboard.press("ArrowLeft"); await p.keyboard.press("Shift+ArrowUp");

// Arrastrar con el ratón: la lupa aparece mientras arrastras
const caja = await p.locator('#esLienzo .es-esquina[data-esquina="1"]').boundingBox();
await p.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
await p.mouse.down();
await p.mouse.move(caja.x + caja.width / 2 - 30, caja.y + caja.height / 2 + 20, { steps: 4 });
const lupaVisible = await p.isVisible("#esLupa");
await p.mouse.up();
const q5 = await esquinas(), ancho = await p.$eval("#esLienzo", l => l.clientWidth);
ok(cerca((q5[1].x - q1[1].x) * ancho, -30, 2) && lupaVisible && await p.isHidden("#esLupa"), "Las esquinas se arrastran (sin brincar) y la lupa se ve solo mientras arrastras");
await p.click("#esTodo");
const q6 = await esquinas();
ok(JSON.stringify(q6) === JSON.stringify([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]), "«Toda la foto» pone las esquinas en las orillas");
await p.click("#esCerrar");
ok(!(await p.evaluate(() => document.getElementById("dlgEscanear").open)), "Se puede cerrar el escáner");

// ---------- 2. Recortar, filtros y texto ----------
const [sel2] = await Promise.all([p.waitForEvent("filechooser"), p.click("#edEscanear")]);
await sel2.setFiles(HOJA);
await p.waitForFunction(() => document.getElementById("dlgEscanear").open && !document.getElementById("dlgEscanear").hasAttribute("aria-busy"), null, { timeout: 15000 });
ok(await p.isVisible("#edEscanear"), "El editor también tiene «Escanear»");
await p.click("#esRecortar");
await p.waitForFunction(() => document.getElementById("dlgEscanear").dataset.paso === "resultado", null, { timeout: 15000 });
const prop = await p.$eval("#esFoto", c => c.width / c.height);
ok(cerca(prop, 1.3, 0.03), `La hoja enderezada tiene su forma real (${prop.toFixed(3)}; la de verdad es 1.3)`);
ok(await p.isVisible("#esFiltros") && await p.isVisible("#esGuardar") && await p.isVisible("#esSacarTexto") && await p.isHidden("#esLienzo .es-esquina"), "Paso 2: filtros, «Guardar foto» y «Sacar texto»");
// Muestra de colores: el papel en una orilla (blanco con «Mejorada») y si es gris de verdad con «Blanco y negro»
const muestra = () => p.$eval("#esFoto", c => { const d = c.getContext("2d").getImageData(Math.round(c.width * 0.03), Math.round(c.height * 0.5), 1, 1).data; return [...d.slice(0, 3)]; });
const papel = await muestra();
ok(papel.every(v => v >= 238), `«Mejorada»: el papel queda blanco aunque la foto tenga sombra (${papel})`);
await p.click('#esFiltros label:has(input[value="gris"])');
await p.waitForFunction(() => !document.getElementById("dlgEscanear").hasAttribute("aria-busy"));
const gris = await p.$eval("#esFoto", c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4000) if (d[i] !== d[i + 1] || d[i + 1] !== d[i + 2]) return false; return true; });
ok(gris, "«Blanco y negro» queda en grises");
await p.click('#esFiltros label:has(input[value="original"])');
await p.waitForFunction(() => !document.getElementById("dlgEscanear").hasAttribute("aria-busy"));
await p.waitForTimeout(50);
const original = await muestra();
ok(original.some(v => v < 225), `«Original» se ve como la foto, con su sombra (${original})`);
await p.click('#esFiltros label:has(input[value="mejorada"])');

await p.click("#esSacarTexto");
ok(await p.isVisible("#esProgreso"), "Mientras lee, se ve cuánto lleva");
await p.waitForFunction(() => document.getElementById("dlgEscanear").dataset.paso === "texto", null, { timeout: 120000 })
  .catch(async e => { console.log("Pedidos al CDN:", pedidosCdn, "Rechazados:", rechazadosCdn, "Aviso:", await aviso(), "Consola:", consola); throw e; });
const texto = await p.inputValue("#esTexto");
const palabras = ["célula", "unidad", "básica", "vida", "membrana", "citoplasma", "núcleo"];
const leidas = palabras.filter(w => texto.toLowerCase().includes(w));
ok(leidas.length >= 6, `Lee el texto de la foto (${leidas.length} de ${palabras.length} palabras): ${JSON.stringify(texto)}`);
ok(!rechazadosCdn.length, "El lector se pidió con las direcciones y versiones correctas" + (rechazadosCdn.length ? ": " + rechazadosCdn.join(", ") : ""));
ok(await p.isChecked("#esConFoto") && /Guardar también la foto/.test(await p.textContent("#esConFotoTexto")), "Ofrece guardar también la foto (marcado)");
await p.fill("#esTexto", texto + "\nNota mía");
await p.click("#esAgregar");
await p.waitForFunction(() => !document.getElementById("dlgEscanear").open);
await p.waitForTimeout(700);
let guardadas = await notas();
let n = guardadas.find(x => x.cuerpo.includes("Nota mía"));
ok(n && leidas.every(w => n.cuerpo.toLowerCase().includes(w)), "El texto (con tu corrección) queda en el apunte y se guarda");
ok(n && /^Escaneo · /.test(n.titulo) && (await p.inputValue("#edTitulo")) === n.titulo, `El apunte escaneado se titula solo: «${n && n.titulo}»`);
ok(n && n.fotos.length === 1 && n.fotos[0].startsWith("data:image/jpeg"), "La hoja escaneada queda como foto del apunte (JPEG)");
const tam = await p.evaluate(src => new Promise(ok => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.src = src; }), n.fotos[0]);
ok(Math.max(...tam) <= 1600 && cerca(tam[0] / tam[1], 1.3, 0.03), `La foto guardada mide a lo más 1600 puntos y conserva la forma de la hoja (${tam.join("×")}, ${Math.round(n.fotos[0].length * 0.75 / 1024)} KB)`);
const rico = await p.$eval(".rico", r => r.innerText);
ok(rico.includes("Nota mía") && !rico.startsWith("\n"), "El texto se ve en el editor, sin un renglón vacío al principio");

// ---------- 3. Escanear una foto que ya está en la nota ----------
ok(await p.isVisible(".ed-foto-escanear"), "Cada foto de la nota tiene su botón para escanearla");
await p.click(".ed-foto-escanear");
await p.waitForFunction(() => document.getElementById("dlgEscanear").open && !document.getElementById("dlgEscanear").hasAttribute("aria-busy"), null, { timeout: 15000 });
ok(/No distinguí/.test(await aviso()), "Una foto que ya es pura hoja no tiene orilla que recortar: usa la foto completa");
await p.click("#esRecortar");
await p.waitForFunction(() => document.getElementById("dlgEscanear").dataset.paso === "resultado");
ok((await p.textContent("#esGuardar")) === "Reemplazar foto", "Con una foto de la nota, el botón dice «Reemplazar foto»");
await p.click('#esFiltros label:has(input[value="gris"])');
await p.click("#esGuardar");
await p.waitForTimeout(700);
guardadas = await notas();
const n2 = guardadas.find(x => x.id === n.id);
ok(n2.fotos.length === 1 && n2.fotos[0] !== n.fotos[0], "«Reemplazar foto» cambia esa foto (no agrega otra)");
await p.click("#edCerrar");

// ---------- 4. Una lista escaneada se vuelve pendientes ----------
const LISTA = await foto(["- Comprar bata", "- Leer el capítulo 3", "- Tarea de cálculo"], proyectar(1300, 1000, [-15, 18, -4], 1200, 800, 600, 2000));
await p.click("#fab");
await p.click('#menuNuevo [data-nuevo="pendientes"]');
const [sel3] = await Promise.all([p.waitForEvent("filechooser"), p.click("#edEscanear")]);
await sel3.setFiles(LISTA);
await p.waitForFunction(() => document.getElementById("dlgEscanear").open && !document.getElementById("dlgEscanear").hasAttribute("aria-busy"), null, { timeout: 15000 });
await p.click("#esRecortar");
await p.waitForFunction(() => document.getElementById("dlgEscanear").dataset.paso === "resultado");
await p.click("#esSacarTexto");
await p.waitForFunction(() => document.getElementById("dlgEscanear").dataset.paso === "texto", null, { timeout: 120000 });
ok((await p.textContent("#esAgregar")) === "Agregar como pendientes", "En una lista, el botón dice «Agregar como pendientes»");
await p.uncheck("#esConFoto");
await p.click("#esAgregar");
await p.waitForTimeout(700);
const items = await p.$$eval('#edItems input[type="text"]', xs => xs.map(x => x.value));
const esperados = ["Comprar bata", "Leer el capítulo 3", "Tarea de cálculo"];
ok(esperados.every(e => items.some(i => i.toLowerCase() === e.toLowerCase())), `Cada renglón se vuelve un pendiente, sin la raya: ${JSON.stringify(items)}`);
ok(!(await p.$$(".ed-foto")).length, "Sin la casilla de la foto, no se guarda la foto");
await p.click("#edCerrar");

// ---------- 5. Sin internet, después de usarlo una vez (y con un pizarrón verde) ----------
const PIZARRON = await foto(["Derivadas", "La derivada es la pendiente", "de la recta tangente."], proyectar(1300, 1000, [-14, 12, -2], 1200, 800, 600, 1700), { pizarron: true });
const guardado = await p.evaluate(async () => { const c = await caches.open("lector-de-texto-v1"); return (await c.keys()).map(r => r.url); });
ok(guardado.some(u => u.endsWith("tesseract.min.js")), "sw.js guardó el lector para usarlo sin internet: " + guardado.map(u => u.split("/npm/")[1]).join(", "));
await new Promise(r => cdn.close(r));
cdn.closeAllConnections?.();
await ctx.setOffline(true);
await p.reload();
await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent, null, { timeout: 15000 });
const antes = pedidosCdn.length;
await p.click("#fab");
await p.click('#menuNuevo [data-nuevo="apunte"]');
const [sel4] = await Promise.all([p.waitForEvent("filechooser"), p.click("#edEscanear")]);
await sel4.setFiles(PIZARRON);
await p.waitForFunction(() => document.getElementById("dlgEscanear").open && !document.getElementById("dlgEscanear").hasAttribute("aria-busy"), null, { timeout: 15000 });
ok(/Encontré la orilla/.test(await aviso()), "Encuentra un pizarrón verde (oscuro) en una pared clara");
await p.click("#esRecortar");
await p.waitForFunction(() => document.getElementById("dlgEscanear").dataset.paso === "resultado");
const fondoPizarron = await muestra();
ok(fondoPizarron.every(v => v >= 238), `El pizarrón queda como hoja blanca con letras oscuras (${fondoPizarron})`);
await p.click("#esSacarTexto");
await p.waitForFunction(() => ["texto", "resultado"].includes(document.getElementById("dlgEscanear").dataset.paso) && !document.getElementById("dlgEscanear").hasAttribute("aria-busy"), null, { timeout: 120000 });
const sinRed = await p.inputValue("#esTexto");
ok(/derivada/i.test(sinRed) && /pendiente/i.test(sinRed) && /tangente/i.test(sinRed) && pedidosCdn.length === antes, "Sin internet, el lector funciona con lo guardado y lee el gis del pizarrón: " + (sinRed ? JSON.stringify(sinRed) : "«" + (await aviso()) + "»"));
await ctx.setOffline(false);

ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
app.close();
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
