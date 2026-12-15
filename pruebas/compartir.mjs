// Compartir con clave, sin servidor, en un navegador de verdad (Chromium): el panel «Compartir» del editor (clave
// sugerida, enlace, copiar, cambiar la clave, nota cambiada), la página que abre la nota (ver.html) con la clave buena y
// la mala, «Guardar en mis apuntes» en el Ucoral de otra persona, la nota con fotos que va en archivo (.ucoral), un
// enlace cortado y la app de Android (con el plugin de mentira). Los enlaces se abren además en Node con js/con-clave.js.
// Uso: node pruebas/compartir.mjs   (CAPTURAS=carpeta guarda capturas)
// (necesita: npm install --no-save --no-package-lock playwright@1.63.0)
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { textoDeCopia } from "../js/copia.js";
import { abrir as abrirNota, bytesDeEnlace, bytesDeArchivo, normalizarClave } from "../js/con-clave.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/Ucoral/";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".woff2": "font/woff2" };
const web = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404); return res.end(); }
  let ruta = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (ruta.endsWith("/")) ruta += "index.html";
  if (ruta.includes("..")) { res.writeHead(400); return res.end(); }
  try { const c = await readFile(join(RAIZ, ruta)); res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream" }); res.end(c); }
  catch { res.writeHead(404); res.end("No existe"); }
});
await new Promise(r => web.listen(0, "127.0.0.1", r));
const APP = "http://127.0.0.1:" + web.address().port + BASE;

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };
const CAPTURAS = process.env.CAPTURAS || "";
if (CAPTURAS) await mkdir(CAPTURAS, { recursive: true });
const captura = async (p, nombre) => { if (CAPTURAS) { await p.waitForTimeout(200); await p.screenshot({ path: join(CAPTURAS, nombre) }); } };
const navegador = await chromium.launch();
const errores = [];

async function contexto({ ancho = 1200, alto = 900, movil = false, oscuro = false, app = null, config = null } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, isMobile: movil, hasTouch: movil, deviceScaleFactor: CAPTURAS ? 2 : 1, locale: "es-MX", timezoneId: "America/Cancun",
    serviceWorkers: "block", reducedMotion: "reduce", acceptDownloads: true, colorScheme: oscuro ? "dark" : "light", permissions: ["clipboard-read", "clipboard-write"] });
  if (app) await ctx.addInitScript(app);
  if (config) await ctx.route("**/js/config.js", r => r.fulfill({ contentType: "text/javascript", body: config }));
  return ctx;
}
async function abrirApp(ctx) {
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return p;
}
const paginaNueva = async ctx => { const p = await ctx.newPage(); p.on("pageerror", e => errores.push(e.message)); return p; };

// ---------- Apuntes de prueba (se cargan como una copia) ----------
const HOY = Date.UTC(2026, 11, 10, 18);
const RICO = "<p>El <b>límite</b> existe si los laterales coinciden.</p><ul><li>izquierda</li><li>derecha</li></ul>";
async function cargar(p, { materias, notas }) {
  const texto = await textoDeCopia({ materias, notas, grabaciones: [], fecha: new Date().toISOString() });
  await p.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(texto) });
  await p.waitForFunction(n => window.Ucoral.estado.notas.length >= n, notas.length, { timeout: 10000 });
}
const materia = (id, nombre) => ({ id, nombre, color: "coral", profesor: "", clases: [], calificaciones: [], escala: 10, meta: null, archivada: false, creada: HOY, editada: HOY });
const nota = (id, extra) => ({ id, tipo: "apunte", titulo: "", cuerpo: "", materia: "m1", creada: HOY, editada: HOY, etiquetas: ["parcial"], items: [], fotos: [], hojas: [], audios: [], ...extra });
async function abrirEditor(p, id) {
  await p.waitForSelector(`[data-abrir="${id}"]`, { state: "attached" });
  await p.$eval(`[data-abrir="${id}"]`, b => b.click());
  await p.waitForSelector("#editor[open]");
}
async function abrirPanel(p) {
  await p.click("#edCompartir");
  await p.waitForSelector("#edEnlace:not([hidden]) #ccClave");
  await p.waitForFunction(() => /#nota=/.test(document.getElementById("ccEnlace").value) || /no cabe|larga/i.test(document.getElementById("ccEstado").textContent), null, { timeout: 20000 });
}
const enlace = p => p.inputValue("#ccEnlace");
const estadoPanel = p => p.textContent("#ccEstado");

try {
  // ===== Ana comparte desde su compu =====
  const ana = await contexto();
  const p = await abrirApp(ana);
  const foto = await p.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 700;
    const g = c.getContext("2d");
    for (let i = 0; i < 6000; i++) { g.fillStyle = `hsl(${(i * 37) % 360} 70% ${30 + (i % 50)}%)`; g.fillRect((i * 97) % 900, (i * 53) % 700, 9, 9); }
    return c.toDataURL("image/jpeg", 0.9);
  });
  const cuerpo = await p.evaluate(async html => (await import("./js/exportar.js")).textoDeHtml(html), RICO);
  await cargar(p, {
    materias: [materia("m1", "Cálculo diferencial")],
    notas: [
      nota("n1", { titulo: "Límites laterales", cuerpo, formato: RICO }),
      nota("n2", { titulo: "Pizarrón del lunes", cuerpo: "Lo que quedó en el pizarrón", fotos: [foto] }),
      nota("n3", { tipo: "pendientes", titulo: "Para el examen", items: [{ id: "i1", texto: "Repasar límites", hecho: true }, { id: "i2", texto: "Ejercicios 4 a 12", hecho: false }] })
    ]
  });
  await abrirEditor(p, "n1");
  await abrirPanel(p);
  const clave = await p.inputValue("#ccClave");
  const link1 = await enlace(p);
  ok(/^[a-z]+-[a-z]+-[a-z]+-\d{3}$/.test(clave), "El panel sugiere una clave fácil de dictar: " + clave);
  ok(link1.startsWith(APP + "ver.html#nota="), "El enlace con clave sale sin servidor (antes pedía conectar uno)");
  ok(!(await p.textContent("#edEnlace")).includes("conectar el servidor") && !(await p.$(".cc-servidor")), "Sin servidor no aparece la parte del servidor ni el aviso de conectarlo");
  ok(/otro lado/.test(await estadoPanel(p)), "Dice que la clave se pasa por otro lado");
  ok(await p.$eval("#edEnlace", c => { const r = c.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), "Al tocar «Compartir», el panel queda a la vista");
  await captura(p, "compartir-panel.png");
  await p.click('[data-compartir="clave-copiar"]');
  await p.waitForTimeout(150);
  ok(await p.evaluate(() => navigator.clipboard.readText()) === link1, "«Copiar enlace» copia el enlace");
  let abierta = await abrirNota(bytesDeEnlace(link1), clave);
  ok(abierta.titulo === "Límites laterales" && abierta.formato === RICO && abierta.materia === "Cálculo diferencial" && !("etiquetas" in abierta), "El enlace lleva la nota con su formato y su materia (sin tus etiquetas)");

  // Cambiar la clave
  await p.fill("#ccClave", "abc");
  await p.waitForTimeout(100);
  ok(await p.isDisabled('[data-compartir="clave-copiar"]') && /al menos 6/.test(await estadoPanel(p)), "Con una clave corta no deja copiar y dice por qué");
  await p.fill("#ccClave", "Mi Clave Secreta 7");
  await p.waitForFunction(old => { const v = document.getElementById("ccEnlace").value; return /#nota=/.test(v) && v !== old; }, link1, { timeout: 20000 });
  const link2 = await enlace(p);
  ok((await abrirNota(bytesDeEnlace(link2), "miclavesecreta7")).titulo === "Límites laterales", "Al cambiar la clave, el enlace se hace con la nueva");
  ok(await abrirNota(bytesDeEnlace(link2), clave).then(() => false, e => e.message === "clave"), "…y la clave de antes ya no abre ese enlace");
  // La nota cambia con el panel abierto: lo que se copia va al día
  await p.fill("#edTitulo", "Límites laterales (corregido)");
  await p.click('[data-compartir="clave-copiar"]');
  await p.waitForFunction(old => navigator.clipboard.readText().then(t => t !== old), link2, { timeout: 20000 }).catch(() => {});
  const link3 = await p.evaluate(() => navigator.clipboard.readText());
  ok((await abrirNota(bytesDeEnlace(link3), "Mi Clave Secreta 7")).titulo === "Límites laterales (corregido)", "Si cambias la nota con el panel abierto, lo que copias ya lleva el cambio");
  await p.keyboard.press("Escape");

  // Otra nota: la misma clave sugerida si vuelves a ella, otra para otra nota
  await abrirEditor(p, "n3");
  await abrirPanel(p);
  const claveN3 = await p.inputValue("#ccClave");
  ok(claveN3 !== clave && claveN3 !== "Mi Clave Secreta 7", "Cada nota tiene su propia clave sugerida");
  const linkN3 = await enlace(p);
  await p.keyboard.press("Escape");

  // ===== Beto abre el enlace en su celular (otro navegador, con su propio Ucoral) =====
  const beto = await contexto({ ancho: 390, alto: 844, movil: true });
  const pb = await abrirApp(beto);
  await cargar(pb, { materias: [materia("b1", "CÁLCULO DIFERENCIAL")], notas: [nota("b-n1", { materia: "b1", titulo: "Mi apunte", cuerpo: "algo" })] });
  const v = await paginaNueva(beto);
  await v.goto(link3);
  await v.waitForSelector("#verClave");
  ok((await v.textContent("h1")).includes("Te compartieron una nota") && await v.evaluate(() => document.activeElement.id) === "verClave", "El enlace pide la clave (y deja el cursor listo para escribirla)");
  await captura(v, "ver-clave-celular.png");
  await v.fill("#verClave", "otra cosa");
  await v.click("#verForma button");
  await v.waitForFunction(() => /no abre/.test(document.getElementById("verEstado").textContent), null, { timeout: 20000 });
  ok(true, "Con otra clave dice que esa clave no abre la nota");
  await v.fill("#verClave", "MI CLAVE secreta-7");
  await v.click("#verForma button");
  await v.waitForSelector(".ver-cuerpo", { timeout: 20000 });
  ok(await v.textContent("h1") === "Límites laterales (corregido)" && await v.$eval(".ver-cuerpo", c => c.querySelector("strong, b")?.textContent === "límite" && c.querySelectorAll("li").length === 2), "Con la clave (escrita a su manera) se ve la nota con su formato: negritas y lista");
  ok((await v.textContent(".pie")).includes("Cálculo diferencial") && await v.title() === "Límites laterales (corregido) · Ucoral", "Se ve de qué materia es");
  await captura(v, "ver-nota-celular.png");
  await v.click("#verGuardar");
  await v.waitForFunction(() => document.documentElement.dataset.listo === "1", null, { timeout: 15000 });
  await v.waitForSelector("#editor[open]", { timeout: 10000 });
  const recibida = await v.evaluate(() => { const n = window.Ucoral.estado.notas.find(x => x.titulo === "Límites laterales (corregido)"); return n && { materia: n.materia, formato: n.formato, etiquetas: n.etiquetas, url: location.search, total: window.Ucoral.estado.notas.length }; });
  ok(recibida && recibida.materia === "b1" && recibida.formato === RICO && !recibida.etiquetas.length && recibida.url === "" && recibida.total === 2, "«Guardar en mis apuntes» la deja en el Ucoral de Beto, en su materia con el mismo nombre y con su formato");
  ok(/Guardé la nota/.test(await v.textContent("#avisoTexto")), "…y le avisa: " + await v.textContent("#avisoTexto"));
  await v.reload();
  await v.waitForFunction(() => document.documentElement.dataset.listo === "1");
  ok(await v.evaluate(() => window.Ucoral.estado.notas.length) === 2, "Recargar no la vuelve a guardar");

  // Una lista de pendientes
  await v.goto(linkN3);
  await v.fill("#verClave", claveN3);
  await v.click("#verForma button");
  await v.waitForSelector(".ver-cuerpo");
  ok(await v.$$eval(".ver-cuerpo .ex-tarea", ts => ts.map(t => t.textContent.trim()).join("|")) === "☑ Repasar límites|☐ Ejercicios 4 a 12", "Una lista de pendientes se ve con lo que está hecho y lo que falta");

  // Un enlace cortado
  await v.goto(link3.slice(0, -60));
  await v.waitForSelector("h1");
  ok((await v.textContent("#nota")).includes("llegó incompleto") && !(await v.$("#verClave")), "Un enlace cortado avisa que llegó incompleto, sin pedir la clave");

  // ===== La nota con una foto grande: el enlace lleva el texto, el archivo todo =====
  await abrirEditor(p, "n2");
  await abrirPanel(p);
  const claveFoto = await p.inputValue("#ccClave");
  ok(/Guardar archivo/.test(await estadoPanel(p)), "Con una foto que no cabe en el enlace, dice que para mandarla toque «Guardar archivo»");
  const sinFoto = await abrirNota(bytesDeEnlace(await enlace(p)), claveFoto);
  ok(sinFoto.cuerpo === "Lo que quedó en el pizarrón" && !sinFoto.fotos.length && sinFoto.sinImagenes === 1, "El enlace lleva el texto y dice que falta 1 imagen");
  const [descarga] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.click('[data-compartir="clave-archivo"]')]);
  ok(descarga.suggestedFilename() === "Pizarrón del lunes.ucoral", "«Guardar archivo» baja «Pizarrón del lunes.ucoral»");
  const archivo = await readFile(await descarga.path(), "utf8");
  ok((await abrirNota(bytesDeArchivo(archivo), claveFoto)).fotos[0] === foto, "El archivo lleva la foto");
  ok(!archivo.includes("pizarrón") && !archivo.includes(normalizarClave(claveFoto)), "El archivo no lleva ni el texto ni la clave a la vista");
  await p.keyboard.press("Escape");
  await v.goto(APP + "ver.html");
  await v.waitForSelector("#verElegir");
  await captura(v, "ver-abrir-archivo.png");
  await v.setInputFiles("#verArchivo", { name: "otra.json", mimeType: "application/json", buffer: Buffer.from('{"app":"ucoral","version":1,"notas":[]}') });
  await v.waitForFunction(() => /no es una nota/.test(document.getElementById("verEstado").textContent));
  ok(true, "Un archivo que no es una nota compartida se rechaza con un aviso");
  await v.setInputFiles("#verArchivo", { name: "Pizarrón del lunes.ucoral", mimeType: "application/octet-stream", buffer: Buffer.from(archivo) });
  await v.waitForSelector("#verClave");
  await v.fill("#verClave", claveFoto);
  await v.press("#verClave", "Enter");
  await v.waitForSelector(".ver-cuerpo img", { timeout: 20000 });
  ok(await v.$eval(".ver-cuerpo img", i => i.complete && i.naturalWidth === 900), "Del archivo se ve la nota con su foto");
  await beto.close();

  // ===== Con servidor conectado, también está el enlace que se actualiza =====
  const conServidor = await contexto({ config: 'export const GOOGLE_CLIENT_ID = "";\nexport const SERVIDOR_COMPARTIR = "https://servidor.ejemplo";\nexport const APOYO_URL = "";' });
  const ps = await abrirApp(conServidor);
  await cargar(ps, { materias: [materia("m1", "Cálculo diferencial")], notas: [nota("n1", { titulo: "Con servidor", cuerpo: "hola" })] });
  await abrirEditor(ps, "n1");
  await abrirPanel(ps);
  ok(await ps.$(".cc-servidor [data-compartir='crear']") && /#nota=/.test(await enlace(ps)), "Con servidor se ven las dos formas: con clave y el enlace que se actualiza");
  await conServidor.close();

  // ===== En la app de Android (plugin de mentira) =====
  const android = await contexto({ ancho: 390, alto: 844, movil: true, app: () => {
    window.__guardados = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { UcoralArchivos: { guardar: async o => { window.__guardados.push(o); return { guardado: true }; }, imprimir: async () => {} } } };
  } });
  const pa = await abrirApp(android);
  await cargar(pa, { materias: [materia("m1", "Cálculo diferencial")], notas: [nota("n1", { titulo: "Desde el teléfono", cuerpo: "hola" })] });
  await abrirEditor(pa, "n1");
  await abrirPanel(pa);
  ok((await enlace(pa)).startsWith("https://ado200.github.io/Ucoral/ver.html#nota="), "En la app, el enlace abre en la página de internet de Ucoral");
  await captura(pa, "compartir-app-android.png");
  await pa.click('[data-compartir="clave-archivo"]');
  await pa.waitForFunction(() => window.__guardados.length === 1);
  const g = await pa.evaluate(() => window.__guardados[0]);
  ok(g.nombre === "Desde el teléfono.ucoral" && g.tipo === "application/octet-stream" && bytesDeArchivo(Buffer.from(g.datos, "base64").toString("utf8")), "En la app, «Guardar archivo» usa «Guardar como» de Android");
  await android.close();
  await ana.close();

  ok(!errores.length, "Sin errores en las páginas" + (errores.length ? ": " + errores.join(" | ") : ""));
} catch (e) {
  console.error(e);
  fallos++;
} finally {
  await navegador.close();
  web.close();
}
console.log(`\n${total - fallos} de ${total} bien`);
process.exit(fallos ? 1 : 0);
