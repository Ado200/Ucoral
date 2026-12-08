// Prueba de humo: abre Ucoral en un navegador de verdad (Chromium) y recorre lo principal.
// Uso: node pruebas/humo.mjs        (con CAPTURAS=carpeta, además guarda capturas para el PR)
// Necesita Playwright: npm install --no-save --no-package-lock playwright && npx playwright install chromium
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const RESULTADOS = join(RAIZ, "pruebas", "resultados");
const CAPTURAS = process.env.CAPTURAS || "";
const BASE = "/Ucoral/";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".md": "text/plain; charset=utf-8" };

let enLinea = true;
const servidor = http.createServer(async (req, res) => {
  if (!enLinea) { req.socket.destroy(); return; }
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404); return res.end(); }
  let ruta = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (ruta.endsWith("/")) ruta += "index.html";
  if (ruta.includes("..")) { res.writeHead(400); return res.end(); }
  try {
    const cuerpo = await readFile(join(RAIZ, ruta));
    res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream" });
    res.end(cuerpo);
  } catch { res.writeHead(404); res.end("No existe"); }
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
const APP = "http://127.0.0.1:" + servidor.address().port + BASE;

let fallos = 0, total = 0;
await mkdir(RESULTADOS, { recursive: true });
async function ok(cond, mensaje, pagina) {
  total++;
  if (cond) { console.log("✓ " + mensaje); return; }
  fallos++;
  console.log("✗ " + mensaje);
  if (pagina) await pagina.screenshot({ path: join(RESULTADOS, "fallo-" + total + ".png") }).catch(() => {});
}
async function captura(pagina, nombre) {
  if (!CAPTURAS) return;
  await mkdir(CAPTURAS, { recursive: true });
  await pagina.waitForTimeout(250);
  await pagina.screenshot({ path: join(CAPTURAS, nombre + ".jpg"), quality: 86 });
}

const navegador = await chromium.launch();

// ---------- Google y Drive de mentira (para probar la nube sin internet ni cuentas reales) ----------
const DRIVE = new Map();   // id → texto del archivo
let siguienteId = 1;
const llamadasDrive = [];
async function conectarGoogleFalso(ctx) {
  await ctx.route("**/js/config.js", r => r.fulfill({ contentType: "text/javascript", body: 'export const GOOGLE_CLIENT_ID = "prueba.apps.googleusercontent.com";' }));
  await ctx.route("https://accounts.google.com/gsi/client", r => r.fulfill({ contentType: "text/javascript", body: `
    window.google = { accounts: { oauth2: {
      initTokenClient(cfg) { return { requestAccessToken(op) { setTimeout(() => {
        if (window.__googleFalla) return cfg.error_callback && cfg.error_callback({ type: window.__googleFalla });
        cfg.callback({ access_token: "token-prueba", expires_in: 3600 });
      }, 20); } }; },
      hasGrantedAllScopes() { return true; },
      revoke(t, cb) { cb && cb(); }
    } } };` }));
  await ctx.route("https://www.googleapis.com/**", async r => {
    const req = r.request(), url = new URL(req.url()), m = req.method();
    llamadasDrive.push(m + " " + url.pathname);
    if (req.headers()["authorization"] !== "Bearer token-prueba") return r.fulfill({ status: 401, body: "{}" });
    const json = (o, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(o) });
    if (url.pathname === "/oauth2/v3/userinfo") return json({ email: "alumna@uni.ejemplo.mx" });
    if (url.pathname === "/drive/v3/files" && m === "GET") return json({ files: [...DRIVE.keys()].reverse().map(id => ({ id })) });
    let id = (url.pathname.match(/\/files\/([^/]+)$/) || [])[1];
    if (url.pathname === "/upload/drive/v3/files" && m === "POST") {
      const partes = req.postData().split(/--ucoral[a-z0-9]+/);
      const meta = JSON.parse(partes[1].split("\r\n\r\n")[1]);
      if (meta.parents[0] !== "appDataFolder" || meta.name !== "ucoral.json") return json({ error: "carpeta" }, 400);
      id = "archivo" + siguienteId++;
      DRIVE.set(id, partes[2].split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, ""));
      return json({ id });
    }
    if (!id || !DRIVE.has(id)) return json({ error: "no existe" }, 404);
    if (m === "GET") return r.fulfill({ status: 200, contentType: "application/json", body: DRIVE.get(id) });
    if (m === "PATCH") { DRIVE.set(id, req.postData()); return json({ id }); }
    if (m === "DELETE") { DRIVE.delete(id); return r.fulfill({ status: 204, body: "" }); }
    return json({ error: "?" }, 400);
  });
}
const estadoNube = p => p.$eval("#btnNube", b => b.dataset.estado);
const esperarNube = (p, estado, ms = 15000) => p.waitForFunction(e => document.getElementById("btnNube").dataset.estado === e, estado, { timeout: ms }).then(() => true, () => false);
async function guardarAhora(p) {
  await p.click("#btnNube");
  await p.waitForSelector("#dlgCuenta[open]");
  await p.click("#cuSincronizar");
  const ok = await esperarNube(p, "al-dia");
  await p.keyboard.press("Escape");
  return ok;
}
async function abrir({ ancho = 390, alto = 844, oscuro = false, nube = false } = {}) {
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: alto }, isMobile: ancho < 700, hasTouch: ancho < 700,
    deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: oscuro ? "dark" : "light", locale: "es-MX", acceptDownloads: true,
    serviceWorkers: nube ? "block" : "allow"
  });
  if (nube) await conectarGoogleFalso(ctx);
  const pagina = await ctx.newPage();
  const errores = [];
  pagina.on("pageerror", e => errores.push(e.message));
  pagina.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
  await pagina.goto(APP);
  await pagina.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return { ctx, pagina, errores };
}
const tarjetas = p => p.$$eval(".tarjeta", ts => ts.map(t => t.querySelector("h3").textContent.trim()));

// Escribe un apunte completo desde el botón +
async function nuevoApunte(p, { tipo = "apunte", titulo = "", texto = "", items = [], materia = "", etiquetas = [] }) {
  await p.click("#fab");
  await p.click(`#menuNuevo [data-nuevo="${tipo}"]`);
  await p.waitForSelector("#editor[open]");
  if (titulo) await p.fill("#edTitulo", titulo);
  if (texto) await p.fill("#edTexto", texto);
  for (const [k, it] of items.entries()) {
    const campos = await p.$$('#edItems input[type="text"]');
    if (k === 0) await campos[0].fill(it);
    else { await campos[k - 1].press("Enter"); await p.keyboard.type(it); }
  }
  if (materia) await p.selectOption("#edMateria", { label: materia });
  for (const e of etiquetas) { await p.fill("#edEtiqueta", e); await p.press("#edEtiqueta", "Enter"); }
}
const cerrarEditor = async p => { await p.click("#edCerrar"); await p.waitForSelector("#editor", { state: "hidden" }); };

async function crearMateria(p, nombre, color) {
  await p.click('#filtros [data-accion="nueva-materia"], #lista [data-accion="nueva-materia"]');
  await p.fill("#dmNombre", nombre);
  if (color) await p.check(`#dmColores input[value="${color}"]`, { force: true });
  await p.click('#formMateria button[type="submit"]');
  await p.waitForSelector("#dlgMateria", { state: "hidden" });
}

try {
  // ===== 1. Arranque en el celular =====
  {
    const { ctx, pagina: p, errores } = await abrir();
    await ok(await p.title() === "Ucoral · tus apuntes de la uni", "Arranca con el título correcto", p);
    const bienvenida = await p.textContent("#lista");
    await ok(/Bienvenido a Ucoral/.test(bienvenida), "Sin apuntes, da la bienvenida y explica qué hacer", p);
    await captura(p, "cel-1-bienvenida");

    // Materias
    await crearMateria(p, "Cálculo diferencial", "mar");
    await crearMateria(p, "Programación", "coral");
    const chips = await p.$$eval("#filtros [data-materia]", bs => bs.map(b => b.textContent.trim()));
    await ok(chips.length === 2 && chips[0].startsWith("Cálculo") && chips[1].startsWith("Programación"), "Crea materias y las ordena por nombre " + JSON.stringify(chips), p);
    await ok(await p.$eval('#filtros [aria-current="true"]', b => b.textContent.trim().startsWith("Programación")), "Al crear una materia, la abre", p);
    await p.click('#filtros [data-vista="todo"]');

    // Apunte con materia y etiquetas
    await nuevoApunte(p, { titulo: "Límites laterales", texto: "Si el límite por la izquierda y por la derecha coinciden, el límite existe.\nRepasar ejemplos del cuaderno.", materia: "Cálculo diferencial", etiquetas: ["examen", "#Parcial 1"] });
    await ok(await p.textContent("#edEstado").then(t => /Guardando|Guardado/.test(t)), "El editor guarda solo mientras escribes", p);
    await ok(await p.$eval("#edAgregarItem", b => !b.offsetParent) && await p.$eval("#edItems", b => !b.offsetParent), "Un apunte no muestra la lista de pendientes", p);
    await captura(p, "cel-3-editor");
    const etiquetasEd = await p.$$eval("#edEtiquetas .etiqueta", es => es.map(e => e.textContent.trim()));
    await ok(JSON.stringify(etiquetasEd) === JSON.stringify(["#examen", "#parcial-1"]), "Las etiquetas se limpian (sin #, minúsculas, guiones) " + JSON.stringify(etiquetasEd), p);
    await cerrarEditor(p);
    const t1 = await p.$eval(".tarjeta", t => ({ titulo: t.querySelector("h3").textContent.trim(), materia: (t.querySelector(".materia") || {}).textContent, etiquetas: [...t.querySelectorAll(".etiqueta")].map(e => e.textContent) }));
    await ok(t1.titulo === "Límites laterales" && t1.materia === "Cálculo diferencial" && t1.etiquetas.join() === "#examen,#parcial-1", "La tarjeta muestra título, materia y etiquetas " + JSON.stringify(t1), p);

    // Pendientes
    await nuevoApunte(p, { tipo: "pendientes", titulo: "Entregas de la semana", items: ["Tarea 3 de Programación", "Leer capítulo 4", "Imprimir formulario"], materia: "Programación" });
    await p.check('#edItems li:nth-child(2) input[type="checkbox"]');
    await captura(p, "cel-4-pendientes");
    await cerrarEditor(p);
    let prog = await p.$eval('.tarjeta.pendientes .progreso', e => e.textContent.trim());
    await ok(prog === "1 de 3", "Pendientes: la tarjeta muestra el avance «" + prog + "»", p);
    await p.check('.tarjeta.pendientes .mini-lista li:nth-child(1) input');
    prog = await p.$eval('.tarjeta.pendientes .progreso', e => e.textContent.trim());
    await ok(prog === "2 de 3", "Se pueden palomear pendientes desde la tarjeta sin abrirla «" + prog + "»", p);

    // Idea rápida
    await p.fill("#rapidaTexto", "Proyecto final: app para encontrar salón libre");
    await p.press("#rapidaTexto", "Enter");
    await p.waitForSelector(".tarjeta.idea");
    await ok((await p.textContent(".tarjeta.idea .extracto")).includes("salón libre"), "La idea rápida se guarda con Enter", p);

    // Un apunte vacío no se guarda
    const antes = (await tarjetas(p)).length;
    await p.click("#fab"); await p.click('#menuNuevo [data-nuevo="apunte"]'); await p.waitForSelector("#editor[open]");
    await cerrarEditor(p);
    await ok((await tarjetas(p)).length === antes, "Un apunte vacío no se guarda", p);

    // Fijar
    await p.click('.tarjeta-abrir:text("Límites laterales")');
    await p.click("#edFijar");
    await cerrarEditor(p);
    const secciones = await p.$$eval(".seccion-titulo", hs => hs.map(h => h.textContent));
    const primera = (await tarjetas(p))[0];
    await ok(secciones.join() === "Fijadas,Lo demás" && primera === "Límites laterales", "Fijar sube el apunte a «Fijadas» " + JSON.stringify(secciones), p);
    await captura(p, "cel-2-lista");

    // Búsqueda sin acentos y con #etiqueta
    await p.fill("#buscar", "limite");
    await p.waitForTimeout(250);
    let r = await tarjetas(p);
    const marcas = await p.$$eval(".tarjeta mark", ms => ms.map(m => m.textContent));
    await ok(r.length === 1 && r[0] === "Límites laterales" && marcas[0] === "Límite", "Busca sin importar acentos y resalta lo encontrado " + JSON.stringify({ r, marcas }), p);
    await captura(p, "cel-5-busqueda");
    await p.fill("#buscar", "#parcial");
    await p.waitForTimeout(250);
    r = await tarjetas(p);
    await ok(r.length === 1, "Busca por #etiqueta", p);
    await p.fill("#buscar", "programacion tarea");
    await p.waitForTimeout(250);
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Entregas de la semana", "Busca en pendientes y en el nombre de la materia, con varias palabras", p);
    await p.fill("#buscar", "");
    await p.waitForTimeout(250);

    // Filtros
    await p.click('#filtros [data-materia]:has-text("Cálculo")');
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Límites laterales", "Filtra por materia", p);
    await p.click('#filtros [data-vista="todo"]');
    await p.click('.tarjeta .etiqueta:text("#examen")');
    r = await tarjetas(p);
    const filtro = await p.textContent("#filtroActivo");
    await ok(r.length === 1 && filtro.includes("#examen"), "Tocar una etiqueta filtra por ella", p);
    await p.click('#filtroActivo [data-quitar="etiqueta"]');
    await p.click('#filtros [data-vista="pendientes"]');
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Entregas de la semana", "La vista «Pendientes» solo muestra listas", p);
    await p.click('#filtros [data-vista="todo"]');

    // Papelera con deshacer
    await p.click('.tarjeta-abrir:text("Entregas de la semana")');
    await p.click("#edBorrar");
    await p.waitForSelector("#aviso:not([hidden])");
    await ok(!(await tarjetas(p)).includes("Entregas de la semana"), "Borrar manda a la papelera", p);
    await p.click("#avisoAccion");
    await p.waitForTimeout(150);
    await ok((await tarjetas(p)).includes("Entregas de la semana"), "«Deshacer» lo regresa", p);
    await p.click('.tarjeta-abrir:text("Entregas de la semana")');
    await p.click("#edBorrar");
    await p.click('#filtros [data-vista="papelera"]');
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Entregas de la semana", "La papelera muestra lo borrado", p);
    await p.click('[data-eliminar]');
    await p.waitForSelector("#dlgConfirmar[open]");
    const conf = await p.textContent("#dlgConfirmar");
    await ok(/no se podrá recuperar/.test(conf), "Borrar para siempre pide confirmación", p);
    await p.click('#dlgConfirmar button[value="no"]');
    await p.click("[data-restaurar]");
    await p.click('#filtros [data-vista="todo"]');
    await ok((await tarjetas(p)).includes("Entregas de la semana"), "Restaurar lo regresa a tus apuntes", p);

    // Se queda guardado al recargar
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
    r = await tarjetas(p);
    await ok(r.length === 3 && r[0] === "Límites laterales", "Al volver a abrir, todo sigue ahí (guardado en el aparato) " + JSON.stringify(r), p);
    const tarea = await p.$$eval('.tarjeta.pendientes input:checked', cs => cs.length);
    await ok(tarea === 2, "Los pendientes palomeados se quedan palomeados", p);

    // Borrar una materia no borra sus apuntes
    await p.click('#filtros [data-materia]:has-text("Cálculo")');
    await p.click('#filtroActivo [data-accion="editar-materia"]');
    await p.click("#dmBorrar");
    await p.waitForSelector("#dlgConfirmar[open]");
    await p.click("#dcSi");
    await p.waitForTimeout(150);
    r = await tarjetas(p);
    const sinMateria = await p.$eval('.tarjeta[data-id] h3', h => h.closest(".tarjeta").querySelector(".materia"));
    await ok(r.includes("Límites laterales") && !sinMateria, "Borrar una materia deja sus apuntes sin materia", p);

    // Copia de seguridad
    await p.click("#btnAjustes");
    const [descarga] = await Promise.all([p.waitForEvent("download"), p.click("#btnExportar")]);
    const copia = JSON.parse(await readFile(await descarga.path(), "utf8"));
    await ok(copia.app === "ucoral" && copia.notas.length === 3 && copia.materias.length === 1, "Descarga una copia con todo " + JSON.stringify({ notas: copia.notas.length, materias: copia.materias.length }), p);
    await p.keyboard.press("Escape");

    // Sin conexión
    await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
    if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload(); await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 }); }
    enLinea = false;
    await ctx.setOffline(true);
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.listo === "1", null, { timeout: 10000 }).catch(() => {});
    r = await tarjetas(p);
    await ok(r.length === 3, "Sin internet, la app abre igual con tus apuntes", p);
    await ctx.setOffline(false);
    enLinea = true;

    await ok(!errores.length, "Sin errores en el celular" + (errores.length ? ": " + errores.join(" | ") : ""), p);

    // Cargar la copia en un aparato nuevo
    const otro = await abrir();
    await otro.pagina.click("#btnAjustes");
    await otro.pagina.setInputFiles("#archivoImportar", await descarga.path());
    await otro.pagina.waitForSelector("#aviso:not([hidden])");
    const r2 = await tarjetas(otro.pagina);
    await ok(r2.length === 3 && /3 nuevos/.test(await otro.pagina.textContent("#avisoTexto")), "Cargar la copia en otro aparato trae todo " + JSON.stringify(r2), otro.pagina);
    await otro.ctx.close();
    await ctx.close();
  }

  // ===== 2. Computadora, claro y oscuro =====
  for (const oscuro of [false, true]) {
    const { ctx, pagina: p, errores } = await abrir({ ancho: 1280, alto: 820, oscuro });
    const tema = oscuro ? "oscuro" : "claro";
    await crearMateria(p, "Cálculo diferencial", "mar");
    await crearMateria(p, "Programación", "coral");
    await crearMateria(p, "Inglés", "alga");
    await p.click('#filtros [data-vista="todo"]');
    await nuevoApunte(p, { titulo: "Límites laterales", texto: "Si el límite por la izquierda y por la derecha coinciden, el límite existe.\nRepasar ejemplos del cuaderno.", materia: "Cálculo diferencial", etiquetas: ["examen"] });
    await p.click("#edFijar");
    await cerrarEditor(p);
    await nuevoApunte(p, { tipo: "pendientes", titulo: "Entregas de la semana", items: ["Tarea 3 de Programación", "Leer capítulo 4", "Imprimir formulario"], materia: "Programación" });
    await p.check('#edItems li:nth-child(2) input[type="checkbox"]');
    await cerrarEditor(p);
    await nuevoApunte(p, { titulo: "Present perfect", texto: "have/has + participio.\nI have studied · She has finished", materia: "Inglés", etiquetas: ["gramatica"] });
    await cerrarEditor(p);
    await nuevoApunte(p, { titulo: "Clase 12: arreglos", texto: "Un arreglo guarda varios valores del mismo tipo.\nlet notas = [9, 8, 10]\nSe recorre con for.", materia: "Programación", etiquetas: ["examen"] });
    await cerrarEditor(p);
    await p.fill("#rapidaTexto", "Proyecto final: app para encontrar salón libre");
    await p.press("#rapidaTexto", "Enter");
    await p.waitForTimeout(200);
    const lateral = await p.$eval("#filtros", f => getComputedStyle(f).flexDirection);
    await ok(lateral === "column", "En computadora, los filtros van a un costado (" + tema + ")", p);
    await ok((await p.$$eval('#filtros [data-etiqueta]', es => es.filter(e => e.offsetParent).length)) === 2, "En computadora se ven las etiquetas a un costado (" + tema + ")", p);
    await captura(p, "compu-" + tema + "-1-lista");
    await p.click('.tarjeta-abrir:text("Clase 12: arreglos")');
    await captura(p, "compu-" + tema + "-2-editor");
    await cerrarEditor(p);
    await ok(!errores.length, "Sin errores en computadora (" + tema + ")" + (errores.length ? ": " + errores.join(" | ") : ""), p);
    await ctx.close();
  }

  // ===== 3. Cuenta, Drive y sincronizar entre dos aparatos =====
  {
    const cel = await abrir({ nube: true });
    const p = cel.pagina;
    await ok(await estadoNube(p) === "apagada" && (await p.textContent("#nubeTexto")) === "Sin cuenta", "Sin cuenta, la nube dice «Sin cuenta»", p);
    await crearMateria(p, "Cálculo diferencial", "mar");
    await p.click('#filtros [data-vista="todo"]');
    await nuevoApunte(p, { titulo: "Límites laterales", texto: "Si los dos límites coinciden, el límite existe.", materia: "Cálculo diferencial", etiquetas: ["examen"] });
    await cerrarEditor(p);
    await nuevoApunte(p, { tipo: "pendientes", titulo: "Entregas", items: ["Tarea 3", "Leer capítulo 4"] });
    await cerrarEditor(p);

    await p.click("#btnNube");
    await p.waitForSelector('#dlgCuenta [data-seccion="intro"]:not([hidden])');
    await captura(p, "nube-1-intro");
    await p.click("#cuEntrar");
    await p.waitForSelector('#dlgCuenta [data-seccion="crear"]:not([hidden])');
    await ok((await p.textContent('[data-seccion="crear"] .cu-correo')) === "alumna@uni.ejemplo.mx", "Después de Google, muestra con qué correo entraste", p);
    await p.fill("#cuFrase1", "corto");
    await p.fill("#cuFrase2", "corto");
    await p.click("#cuCrear");
    await ok(/al menos 8/.test(await p.textContent("#cuError")), "Pide una frase de al menos 8 caracteres", p);
    await p.fill("#cuFrase1", "mi gato come mango");
    await p.fill("#cuFrase2", "mi gato come manga");
    await p.click("#cuCrear");
    await ok(/no son iguales/.test(await p.textContent("#cuError")), "Avisa si las dos frases no coinciden", p);
    await p.fill("#cuFrase2", "mi gato come mango");
    await p.click("#cuCrear");
    await ok(/casilla/.test(await p.textContent("#cuError")), "Pide confirmar que entiende que la frase no se recupera", p);
    await p.check("#cuEntiendo");
    await captura(p, "nube-2-frase");
    await p.click("#cuCrear");
    await ok(await esperarNube(p, "al-dia"), "Con la frase, guarda en Drive y queda «Al día»", p);
    await captura(p, "nube-3-al-dia");
    const archivo = [...DRIVE.values()][0] || "";
    const sobre = JSON.parse(archivo || "{}");
    await ok(DRIVE.size === 1 && sobre.app === "ucoral" && sobre.sal && sobre.iv && sobre.datos, "En Drive queda un solo archivo, en la carpeta oculta de la app", p);
    await ok(!/Límites|Entregas|Cálculo|examen|Tarea/.test(archivo), "Lo que llega a Drive va cifrado: no se lee ningún título, materia ni etiqueta", p);
    await p.keyboard.press("Escape");

    // Segundo aparato: ya tenía una idea suya
    const compu = await abrir({ ancho: 1280, alto: 820, nube: true });
    const q = compu.pagina;
    await q.fill("#rapidaTexto", "Idea desde la compu: grupo de estudio");
    await q.press("#rapidaTexto", "Enter");
    await q.click("#btnNube");
    await q.click("#cuEntrar");
    await q.waitForSelector('#dlgCuenta [data-seccion="pedir"]:not([hidden])');
    await ok(true, "En otro aparato, como ya hay datos en Drive, pide la frase en vez de crear una nueva", q);
    await q.fill("#cuFrase", "mi perro come mango");
    await q.click("#cuAbrir");
    await q.waitForFunction(() => document.getElementById("cuError").textContent.length > 0);
    await ok(/no abre tus apuntes/.test(await q.textContent("#cuError")), "Una frase equivocada no abre nada", q);
    await captura(q, "nube-4-pedir-frase");
    await q.fill("#cuFrase", "mi gato come mango");
    await q.click("#cuAbrir");
    await ok(await esperarNube(q, "al-dia"), "Con la frase correcta, el otro aparato queda «Al día»", q);
    await q.keyboard.press("Escape");
    let r = await tarjetas(q);
    await ok(r.length === 3 && r.includes("Límites laterales") && r.includes("Entregas"), "El otro aparato recibe los apuntes y conserva los suyos " + JSON.stringify(r), q);
    await ok((await q.$$eval("#filtros [data-materia]", bs => bs.map(b => b.textContent))).some(t => t.startsWith("Cálculo")), "También llegan las materias", q);
    await captura(q, "nube-5-compu");

    // De vuelta en el celular: llega la idea de la compu
    await ok(await guardarAhora(p), "«Guardar ahora» sincroniza", p);
    r = await tarjetas(p);
    await ok(r.length === 3, "El celular recibe lo que se escribió en la compu " + JSON.stringify(r), p);

    // Editar en un aparato y ver el cambio en el otro
    await p.click('.tarjeta-abrir:text("Límites laterales")');
    await p.fill("#edTitulo", "Límites laterales (repaso)");
    await cerrarEditor(p);
    await guardarAhora(p);
    await guardarAhora(q);
    r = await tarjetas(q);
    await ok(r.includes("Límites laterales (repaso)") && !r.includes("Límites laterales"), "Un cambio en el celular llega a la compu", q);

    // Borrar para siempre en la compu: no revive en el celular
    await q.click('.tarjeta-abrir:text("Entregas")');
    await q.click("#edBorrar");
    await q.click('#filtros [data-vista="papelera"]');
    await q.click("[data-eliminar]");
    await q.click("#dcSi");
    await q.click('#filtros [data-vista="todo"]');
    await guardarAhora(q);
    await guardarAhora(p);
    r = await tarjetas(p);
    await ok(!r.includes("Entregas") && r.length === 2, "Lo borrado para siempre en un aparato se borra en el otro y no revive " + JSON.stringify(r), p);
    await guardarAhora(q);
    await ok(!(await tarjetas(q)).includes("Entregas"), "…ni vuelve a aparecer al sincronizar otra vez", q);

    // Al volver a abrir la app, la cuenta sigue (sin volver a pedir la frase)
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
    await ok(await esperarNube(p, "al-dia"), "Al volver a abrir, sigue conectado sin pedir la frase", p);

    // Sin permiso de Google (por ejemplo, el navegador bloquea la ventana): pide tocar para reconectar
    const sinGoogle = await abrir({ nube: true });
    await sinGoogle.pagina.evaluate(() => { window.__googleFalla = "popup_failed_to_open"; });
    await sinGoogle.pagina.click("#btnNube");
    await sinGoogle.pagina.click("#cuEntrar");
    await sinGoogle.pagina.waitForFunction(() => document.getElementById("cuError").textContent.length > 0);
    await ok(/bloqueó la ventana/.test(await sinGoogle.pagina.textContent("#cuError")), "Si el navegador bloquea la ventana de Google, lo explica", sinGoogle.pagina);
    await sinGoogle.ctx.close();

    // Salir y borrar de este aparato (computadora de la uni)
    await q.click("#btnNube");
    await q.click("#cuSalir");
    await captura(q, "nube-6-salir");
    await q.click("#cuSalirBorrar");
    await q.waitForSelector("#dlgConfirmar[open]");
    await q.click("#dcSi");
    await q.waitForTimeout(300);
    r = await tarjetas(q);
    await ok(r.length === 0 && await estadoNube(q) === "apagada" && DRIVE.size === 1, "«Salir y borrar de aquí» deja el aparato limpio y la nube intacta", q);
    await q.reload();
    await q.waitForFunction(() => document.documentElement.dataset.listo === "1");
    await ok((await tarjetas(q)).length === 0 && await estadoNube(q) === "apagada", "…y al volver a abrir no queda nada ni la cuenta", q);

    // Borrar la copia de la nube
    await p.click("#btnNube");
    await p.click("#cuBorrarNube");
    await p.waitForSelector("#dlgConfirmar[open]");
    await p.click("#dcSi");
    await p.waitForFunction(() => document.getElementById("btnNube").dataset.estado === "apagada");
    await ok(DRIVE.size === 0 && (await tarjetas(p)).length === 2, "«Borrar mis apuntes de la nube» borra Drive y deja lo de este aparato", p);

    await ok(!cel.errores.length && !compu.errores.length, "Sin errores con la nube" + ([...cel.errores, ...compu.errores].length ? ": " + [...cel.errores, ...compu.errores].join(" | ") : ""), p);
    await cel.ctx.close();
    await compu.ctx.close();
  }

  // ===== 4. Celular en oscuro (capturas) =====
  if (CAPTURAS) {
    const { ctx, pagina: p } = await abrir({ oscuro: true });
    await crearMateria(p, "Cálculo diferencial", "mar");
    await crearMateria(p, "Programación", "coral");
    await p.click('#filtros [data-vista="todo"]');
    await nuevoApunte(p, { titulo: "Límites laterales", texto: "Si el límite por la izquierda y por la derecha coinciden, el límite existe.", materia: "Cálculo diferencial", etiquetas: ["examen"] });
    await p.click("#edFijar");
    await cerrarEditor(p);
    await nuevoApunte(p, { tipo: "pendientes", titulo: "Entregas de la semana", items: ["Tarea 3 de Programación", "Leer capítulo 4", "Imprimir formulario"], materia: "Programación" });
    await p.check('#edItems li:nth-child(2) input[type="checkbox"]');
    await captura(p, "cel-oscuro-2-pendientes");
    await cerrarEditor(p);
    await p.fill("#rapidaTexto", "Proyecto final: app para encontrar salón libre");
    await p.press("#rapidaTexto", "Enter");
    await p.waitForTimeout(200);
    await captura(p, "cel-oscuro-1-lista");
    await p.click("#fab");
    await captura(p, "cel-oscuro-3-crear");
    await p.click("#fab");
    await p.click("#btnNube");
    await captura(p, "cel-oscuro-4-cuenta");
    await ctx.close();
  }
} catch (e) {
  fallos++;
  console.log("✗ La prueba se detuvo: " + (e && e.message ? e.message.split("\n")[0] : e));
} finally {
  await navegador.close();
  servidor.close();
}

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron. Capturas en pruebas/resultados/.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
