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
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".md": "text/plain; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".woff2": "font/woff2" };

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
  await ctx.route("**/js/config.js", r => r.fulfill({ contentType: "text/javascript", body: 'export const GOOGLE_CLIENT_ID = "prueba.apps.googleusercontent.com";\nexport const SERVIDOR_COMPARTIR = "";' }));  await ctx.route("https://accounts.google.com/gsi/client", r => r.fulfill({ contentType: "text/javascript", body: `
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
async function abrir({ ancho = 390, alto = 844, oscuro = false, nube = false, hora = null, avisos = false } = {}) {
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: alto }, isMobile: ancho < 700, hasTouch: ancho < 700,
    deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: oscuro ? "dark" : "light", locale: "es-MX", acceptDownloads: true,
    serviceWorkers: nube ? "block" : "allow", timezoneId: "America/Cancun", permissions: avisos ? ["notifications"] : [],
    reducedMotion: "reduce"   // sin desplazamiento suave ni animaciones: los clics no esperan a que algo deje de moverse
  });
  if (hora) await ctx.clock.setFixedTime(hora);
  if (nube) await conectarGoogleFalso(ctx);
  const pagina = await ctx.newPage();
  const errores = [];
  pagina.on("pageerror", e => errores.push(e.message));
  pagina.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
  await pagina.goto(APP);
  await pagina.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return { ctx, pagina, errores };
}
const width4 = p => p.viewportSize().width - 4;
const tarjetas = p => p.$$eval(".tarjeta", ts => ts.map(t => t.querySelector("h3").textContent.trim()));

// Cambia de vista como lo haría una persona: en el celular, Todo, Entregas, Horario y Diario están en la barra de abajo;
// en la computadora, en el riel de la izquierda (se abre al pasar el cursor; luego se aparta el cursor para que se cierre).
async function irA(p, vista) {
  const pestana = { todo: "hoy", entregas: "entregas", horario: "horario", diario: "diario" }[vista];
  if (pestana && await p.isVisible(`#barraInferior [data-ir="${pestana}"]`)) return p.click(`#barraInferior [data-ir="${pestana}"]`);
  await tocarFiltro(p, `[data-vista="${vista}"]`);
}
// Toca algo de la fila de filtros (celular) o del riel (computadora), como alguien que la tiene a la vista:
// en el celular, arriba de la página (la fila se esconde al bajar) y con la fila desplazada para que se vea.
async function tocarFiltro(p, selector) {
  const { width } = p.viewportSize();
  if (width < 900) {
    const [, css, texto = ""] = selector.match(/^(.*?)(?::has-text\("(.*)"\))?$/);
    await p.evaluate(([css, texto]) => {
      window.scrollTo(0, 0);
      const f = document.getElementById("filtros"), b = [...f.querySelectorAll(css)].find(x => x.textContent.includes(texto));
      f.classList.remove("oculto");
      if (b) f.scrollLeft = Math.max(0, b.offsetLeft - f.clientWidth / 2);   // la Papelera queda fija a la derecha: no hay que buscarla
    }, [css, texto]);
  }
  await p.click(`#filtros ${selector}`);
  if (width >= 900) { await p.mouse.move(width - 4, 140); await p.waitForFunction(() => document.getElementById("filtros").getBoundingClientRect().width < 100); }
}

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
  if (await p.isVisible('#lista [data-accion="nueva-materia"]')) await p.click('#lista [data-accion="nueva-materia"]');
  else await tocarFiltro(p, '[data-accion="nueva-materia"]');
  await p.fill("#dmNombre", nombre);
  if (color) await p.check(`#dmColores input[value="${color}"]`, { force: true });
  await p.click('#formMateria button[type="submit"]');
  await p.waitForSelector("#dlgMateria", { state: "hidden" });
}


// ---------- Fase 3: materias con horario y entregas ----------
// Martes 8 de diciembre de 2026, 10:15 en Cancún (UTC-5)
const MARTES = new Date("2026-12-08T10:15:00-05:00");
const diaCampo = (dias, h = "23:59") => { const d = new Date(MARTES.getTime() - 5 * 3600000); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10) + "T" + h; };

async function materiaConHorario(p, nombre, color, clases, profesor = "") {
  await tocarFiltro(p, '[data-accion="nueva-materia"]');
  await p.fill("#dmNombre", nombre);
  await p.check(`#dmColores input[value="${color}"]`, { force: true });
  if (profesor) await p.fill("#dmProfesor", profesor);
  for (const [k, c] of clases.entries()) {
    await p.click("#dmAgregarClase");
    const fila = p.locator("#dmClases .fila-clase").nth(k);
    await fila.locator('[data-campo="dia"]').selectOption(String(c.dia));
    await fila.locator('[data-campo="inicio"]').fill(c.inicio);
    await fila.locator('[data-campo="fin"]').fill(c.fin);
    if (c.salon) await fila.locator('[data-campo="salon"]').fill(c.salon);
  }
  await p.click('#formMateria button[type="submit"]');
  await p.waitForSelector("#dlgMateria", { state: "hidden" });
}

async function nuevaEntrega(p, { titulo, fecha, materia = "", clase = "tarea", texto = "" }) {
  await p.click("#fab");
  await p.click('#menuNuevo [data-nuevo="entrega"]');
  await p.waitForSelector("#editor[open]");
  await p.fill("#edTitulo", titulo);
  if (fecha) await p.fill("#edFechaLimite", fecha);
  await p.selectOption("#edClase", clase);
  if (materia) await p.selectOption("#edMateria", { label: materia });
  if (texto) await p.fill("#edTexto", texto);
}

async function semestre(p) {
  await materiaConHorario(p, "Cálculo diferencial", "mar", [{ dia: 2, inicio: "09:00", fin: "11:00", salon: "A-12" }, { dia: 4, inicio: "09:00", fin: "11:00", salon: "A-12" }], "Dra. Pérez");
  await materiaConHorario(p, "Física", "sol", [{ dia: 2, inicio: "12:00", fin: "13:30", salon: "Lab 2" }, { dia: 3, inicio: "07:00", fin: "09:00", salon: "Lab 2" }]);
  await materiaConHorario(p, "Programación", "coral", [{ dia: 1, inicio: "11:00", fin: "13:00", salon: "Cómputo 3" }, { dia: 3, inicio: "11:00", fin: "13:00", salon: "Cómputo 3" }, { dia: 5, inicio: "08:00", fin: "10:00", salon: "Cómputo 3" }]);
  await materiaConHorario(p, "Inglés", "alga", [{ dia: 2, inicio: "15:00", fin: "16:00", salon: "B-4" }, { dia: 4, inicio: "15:00", fin: "16:00", salon: "B-4" }]);
  await irA(p, "todo");
  await nuevaEntrega(p, { titulo: "Tarea 4: derivadas", fecha: diaCampo(1), materia: "Cálculo diferencial", texto: "Ejercicios 1 al 20 de la página 134. Subir a la plataforma en PDF." });
  await cerrarEditor(p);
  await nuevaEntrega(p, { titulo: "Reporte de laboratorio 3", fecha: diaCampo(-1, "18:00"), materia: "Física", clase: "practica" });
  await cerrarEditor(p);
  await nuevaEntrega(p, { titulo: "Segundo parcial", fecha: diaCampo(8, "09:00"), materia: "Cálculo diferencial", clase: "examen" });
  await cerrarEditor(p);
  await nuevaEntrega(p, { titulo: "Avance del proyecto final", fecha: diaCampo(3, "13:00"), materia: "Programación", clase: "proyecto" });
  await p.check('#edAvance input[value="proceso"]', { force: true });
  await cerrarEditor(p);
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
    await irA(p, "todo");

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
    await tocarFiltro(p, '[data-materia]:has-text("Cálculo")');
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Límites laterales", "Filtra por materia", p);
    await irA(p, "todo");
    await p.click('.tarjeta .etiqueta:text("#examen")');
    r = await tarjetas(p);
    const filtro = await p.textContent("#filtroActivo");
    await ok(r.length === 1 && filtro.includes("#examen"), "Tocar una etiqueta filtra por ella", p);
    await p.click('#filtroActivo [data-quitar="etiqueta"]');
    await irA(p, "pendientes");
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Entregas de la semana", "La vista «Pendientes» solo muestra listas", p);
    await irA(p, "todo");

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
    await irA(p, "papelera");
    r = await tarjetas(p);
    await ok(r.length === 1 && r[0] === "Entregas de la semana", "La papelera muestra lo borrado", p);
    await p.click('[data-eliminar]');
    await p.waitForSelector("#dlgConfirmar[open]");
    const conf = await p.textContent("#dlgConfirmar");
    await ok(/no se podrá recuperar/.test(conf), "Borrar para siempre pide confirmación", p);
    await p.click('#dlgConfirmar button[value="no"]');
    await p.click("[data-restaurar]");
    await irA(p, "todo");
    await ok((await tarjetas(p)).includes("Entregas de la semana"), "Restaurar lo regresa a tus apuntes", p);

    // Se queda guardado al recargar
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
    r = await tarjetas(p);
    await ok(r.length === 3 && r[0] === "Límites laterales", "Al volver a abrir, todo sigue ahí (guardado en el aparato) " + JSON.stringify(r), p);
    const tarea = await p.$$eval('.tarjeta.pendientes input:checked', cs => cs.length);
    await ok(tarea === 2, "Los pendientes palomeados se quedan palomeados", p);

    // Borrar una materia no borra sus apuntes
    await tocarFiltro(p, '[data-materia]:has-text("Cálculo")');
    await p.click('#lista .panel-materia [data-accion="editar-materia"]');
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
    await irA(p, "todo");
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
    const etiquetasVisibles = () => p.$$eval('#filtros [data-etiqueta]', es => es.filter(e => e.offsetParent).length);
    await p.mouse.move(width4(p), 140);
    await p.waitForFunction(() => document.getElementById("filtros").getBoundingClientRect().width < 100);
    const cerrado = await etiquetasVisibles();
    await p.hover('#filtros [data-vista="todo"]');
    await p.waitForFunction(() => document.getElementById("filtros").getBoundingClientRect().width > 200);
    const abierto = await etiquetasVisibles();
    await ok(cerrado === 0 && abierto === 2, "En computadora, las etiquetas se ven al abrir el riel y no se asoman cortadas con el riel cerrado (" + tema + ") " + JSON.stringify({ cerrado, abierto }), p);
    await p.mouse.move(width4(p), 140);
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
    await irA(p, "todo");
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
    await irA(q, "papelera");
    await q.click("[data-eliminar]");
    await q.click("#dcSi");
    await irA(q, "todo");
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

  // ===== 5. Fase 3: entregas, recordatorios y horario (celular, martes 10:15) =====
  {
    const { ctx, pagina: p, errores } = await abrir({ hora: MARTES, avisos: true });
    // Una clase al revés no se guarda
    await p.click('#lista [data-accion="nueva-materia"]');
    await p.fill("#dmNombre", "Prueba");
    await p.click("#dmAgregarClase");
    await p.locator('#dmClases [data-campo="inicio"]').fill("10:00");
    await p.locator('#dmClases [data-campo="fin"]').fill("09:00");
    await p.click('#formMateria button[type="submit"]');
    await ok(await p.$eval("#dlgMateria", d => d.open) && await p.$eval('#dmClases [data-campo="fin"]', i => !i.validity.valid), "Una clase que termina antes de empezar no se guarda", p);
    await p.click("#dlgMateria [data-cerrar]");

    await semestre(p);
    const hoy = await p.textContent(".hoy");
    await ok(/Ahora\s*Cálculo diferencial\s*hasta 11:00.*A-12/s.test(hoy), "«Hoy» dice qué clase tienes ahora y en qué salón", p);
    await ok(/1 vencida · 1 para mañana · 1 esta semana/.test(hoy), "«Hoy» cuenta las entregas: " + hoy.replace(/\s+/g, " ").trim().slice(-60), p);
    await ok((await p.textContent('#filtros [data-vista="entregas"] .cuenta')).startsWith("3"), "El filtro «Entregas» muestra cuántas hay esta semana", p);
    await captura(p, "cel-f3-1-hoy");

    // La entrega nueva trae recordatorio un día antes
    await p.click('.tarjeta:has-text("Tarea 4") .tarjeta-abrir');
    await ok(await p.inputValue("#edRecordar") === "a1440" && /Te aviso hoy, 11:59/.test(await p.textContent("#edRecordarTexto")), "Una entrega nueva avisa un día antes: " + await p.textContent("#edRecordarTexto"), p);
    await captura(p, "cel-f3-2-editor");
    await cerrarEditor(p);

    // Próximas
    await irA(p, "entregas");
    const grupos = await p.$$eval("#lista > h2.seccion-titulo", hs => hs.map(h => h.firstChild.textContent.trim()));
    await ok(grupos.join() === "Vencidas,Mañana,Esta semana,Más adelante", "Entregas agrupadas por urgencia " + JSON.stringify(grupos), p);
    const vencida = await p.textContent('.tarjeta:has-text("Reporte") .limite');
    await ok(/venció hace/.test(vencida), "Lo vencido lo dice con palabras: " + vencida.trim(), p);
    await ok(await p.textContent('.tarjeta:has-text("Avance del proyecto") .pildora.proceso') === "En proceso", "Se ve en qué va cada entrega", p);
    await captura(p, "cel-f3-3-entregas");
    await p.click('.tarjeta:has-text("Reporte") [data-entregar]');
    await p.waitForTimeout(100);
    const g2 = await p.$$eval("#lista > h2.seccion-titulo", hs => hs.map(h => h.firstChild.textContent.trim()));
    await ok(!g2.includes("Vencidas") && await p.$eval("details.grupo-entregadas", d => d.textContent.includes("Reporte")), "«Ya la entregué» la pasa a «Entregadas»", p);

    // Horario en el celular: por día, empezando hoy
    await irA(p, "horario");
    const primerDia = await p.textContent(".horario-dia .seccion-titulo");
    const ahora = await p.textContent(".clase.ahora b");
    await ok(/Hoy · Martes/.test(primerDia) && ahora.startsWith("Cálculo"), "El horario empieza por hoy y marca la clase de ahora", p);
    await captura(p, "cel-f3-4-horario");

    // Calificaciones y promedio
    await p.click('.clase:has-text("Cálculo") >> nth=0');
    await ok(/Dra\. Pérez/.test(await p.textContent(".panel-materia")) && /Mar y Jue 9:00/.test(await p.textContent(".panel-materia")), "Tocar una clase abre su materia con profesor y horario: " + (await p.textContent(".pm-datos")).trim(), p);
    await p.click('.panel-materia [data-accion="editar-materia"]');
    for (const [k, [n, v, w]] of [["Parcial 1", "8", "30"], ["Tareas", "9", "20"]].entries()) {
      await p.click("#dmAgregarCalif");
      const fila = p.locator("#dmCalifs .fila-calif:not(.cabeza)").nth(k);
      await fila.locator('[data-campo="nombre"]').fill(n);
      await fila.locator('[data-campo="valor"]').fill(v);
      await fila.locator('[data-campo="peso"]').fill(w);
    }
    await ok(/Promedio: 8\.4/.test(await p.textContent("#dmPromedio")), "El promedio se calcula mientras escribes: " + await p.textContent("#dmPromedio"), p);
    await captura(p, "cel-f3-5-materia");
    await p.click('#formMateria button[type="submit"]');
    await p.waitForSelector("#dlgMateria", { state: "hidden" });
    await ok(/Promedio 8\.4/.test(await p.textContent(".panel-materia")), "La materia muestra su promedio", p);

    // Archivar
    await tocarFiltro(p, '[data-materia]:has-text("Física")');
    await p.click('.panel-materia [data-accion="editar-materia"]');
    await p.check("#dmArchivada");
    await p.click('#formMateria button[type="submit"]');
    await irA(p, "todo");
    const chips = await p.$$eval("#filtros [data-materia]", bs => bs.map(b => b.textContent));
    await ok(!chips.some(c => c.includes("Física")) && await p.$('#filtros [data-accion="ver-archivadas"]') && !(await tarjetas(p)).includes("Reporte de laboratorio 3"), "Archivar quita la materia y sus apuntes de la vista, sin borrarlos", p);
    await tocarFiltro(p, '[data-accion="ver-archivadas"]');
    await ok(await p.$('#filtros [data-materia]:has-text("Física")') !== null, "…y aparece en «Archivadas»", p);

    // Recordatorio que suena
    await p.click("#fab");
    await p.click('#menuNuevo [data-nuevo="idea"]');
    await p.fill("#edTexto", "Llevar calculadora");
    await p.selectOption("#edRecordar", "fijo");
    await p.fill("#edRecordarFecha", diaCampo(0, "10:30"));
    await cerrarEditor(p);
    await ok(/hoy, 10:30/.test(await p.textContent('.tarjeta:has-text("calculadora") .recordar-pie')), "La tarjeta muestra cuándo suena", p);
    await ctx.clock.setFixedTime(new Date(MARTES.getTime() + 20 * 60000));
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.waitForFunction(() => /Recordatorio/.test(document.getElementById("avisoTexto").textContent) && !document.getElementById("aviso").hidden, null, { timeout: 5000 }).catch(() => {});
    await ok(/Recordatorio: Llevar calculadora/.test(await p.textContent("#avisoTexto")), "A su hora, el recordatorio aparece: " + await p.textContent("#avisoTexto"), p);
    await p.click("#avisoAccion");
    await ok(await p.inputValue("#edTexto") === "Llevar calculadora", "«Abrir» abre el apunte del recordatorio", p);
    await cerrarEditor(p);
    await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await p.waitForTimeout(800);
    await ok(await p.$eval("#aviso", a => a.hidden || !/calculadora/.test(a.textContent)), "No vuelve a sonar dos veces", p);

    // Todo sigue al recargar
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
    await irA(p, "entregas");
    await ok((await tarjetas(p)).length === 3 && await p.textContent('.tarjeta:has-text("Avance") .pildora.proceso') === "En proceso", "Entregas, avance y materias siguen al volver a abrir", p);
    await ok(!errores.length, "Sin errores en la Fase 3" + (errores.length ? ": " + errores.join(" | ") : ""), p);
    await ctx.close();
  }

  // ===== 6. Fase 3 en computadora, claro y oscuro =====
  for (const oscuro of [false, true]) {
    const { ctx, pagina: p, errores } = await abrir({ ancho: 1280, alto: 860, oscuro, hora: MARTES });
    const tema = oscuro ? "oscuro" : "claro";
    await semestre(p);
    await nuevoApunte(p, { titulo: "Regla de la cadena", texto: "(f∘g)'(x) = f'(g(x)) · g'(x)", materia: "Cálculo diferencial", etiquetas: ["examen"] });
    await cerrarEditor(p);
    await captura(p, "compu-" + tema + "-f3-1-hoy");
    await irA(p, "horario");
    const cols = await p.$$eval(".horario-rejilla .col-dia h3", hs => hs.map(h => h.firstChild.textContent.trim()));
    await ok(cols.join() === "Lun,Mar,Mié,Jue,Vie", "En computadora, el horario es una cuadrícula de lunes a viernes (" + tema + ")", p);
    const caja = await p.$eval('.col-dia.es-hoy .clase:has-text("Cálculo")', b => ({ top: parseFloat(b.style.top), alto: b.getBoundingClientRect().height }));
    await ok(Math.round(caja.top) === Math.round(2 * 60 * 1.1) && caja.alto > 120, "Cada clase ocupa su hora en la cuadrícula " + JSON.stringify(caja), p);
    await ok(await p.$(".col-dia.es-hoy .ahora-linea") !== null, "Una línea marca la hora actual", p);
    await captura(p, "compu-" + tema + "-f3-2-horario");
    await irA(p, "entregas");
    await captura(p, "compu-" + tema + "-f3-3-entregas");
    await p.click('.tarjeta:has-text("Tarea 4") .tarjeta-abrir');
    await captura(p, "compu-" + tema + "-f3-4-editor");
    await cerrarEditor(p);
    await tocarFiltro(p, '[data-materia]:has-text("Cálculo")');
    await p.click('.panel-materia [data-accion="editar-materia"]');
    await captura(p, "compu-" + tema + "-f3-5-materia");
    await p.keyboard.press("Escape");
    await ok(!errores.length, "Sin errores en computadora (" + tema + ")" + (errores.length ? ": " + errores.join(" | ") : ""), p);
    await ctx.close();
  }

  // ===== 7. Revisión: aviso a la vista, PDF, formato seguro y sin conexión =====
  {
    const { ctx, pagina: p, errores } = await abrir();
    // El aviso con «Deshacer» flota sobre la pantalla (antes quedaba al final de la página, fuera de la vista)
    await nuevoApunte(p, { titulo: "Para borrar", texto: "Algo" });
    await p.click("#edBorrar");
    await p.waitForSelector("#aviso:not([hidden])");
    const aviso = await p.$eval("#aviso", a => {
      const r = a.getBoundingClientRect(), f = [...document.querySelectorAll(".fab")].find(b => b.getClientRects().length)?.getBoundingClientRect();
      const tapado = !!f && r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top;
      return { posicion: getComputedStyle(a).position, aLaVista: r.top >= 0 && r.bottom <= innerHeight, tapado };
    });
    await ok(aviso.posicion === "fixed" && aviso.aLaVista && !aviso.tapado, "El aviso con «Deshacer» flota a la vista, sin que lo tape el + " + JSON.stringify(aviso), p);

    // Subrayar PDF: el lector se carga, muestra el texto de la página y guarda lo subrayado en la nota
    const hoja = await navegador.newPage();
    await hoja.setContent("<p style='font: 22px sans-serif'>La derivada mide el cambio instantáneo de una función.</p>");
    const pdf = await hoja.pdf({ format: "A6" });
    await hoja.close();
    await nuevoApunte(p, { titulo: "Lectura de cálculo", texto: "Notas de la lectura" });
    await p.click("#edAnotarPdf");
    await p.waitForSelector("#dlgPdf[open]");
    await p.setInputFiles("#pdfArchivo", { name: "lectura.pdf", mimeType: "application/pdf", buffer: pdf });
    await p.waitForSelector("#pdfTexto:not([hidden])", { timeout: 20000 });
    await ok(/derivada mide el cambio instantáneo/.test(await p.textContent("#pdfTexto")), "«Subrayar PDF» abre el PDF y muestra su texto", p);
    await p.evaluate(frase => {
      const t = document.getElementById("pdfTexto").firstChild, i = t.nodeValue.indexOf(frase), r = document.createRange();
      r.setStart(t, i); r.setEnd(t, i + frase.length);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    }, "cambio instantáneo");
    await p.click("#pdfSubrayar");
    await ok((await p.textContent("#pdfLista")).includes("cambio instantáneo"), "Lo subrayado del PDF se guarda en la nota", p);
    await p.click("#dlgPdf [data-cerrar]");
    await cerrarEditor(p);

    // Formato seguro: una copia con HTML raro no ejecuta nada al abrir la nota, pero conserva la negrita
    const ahora = Date.now();
    const copiaRara = { app: "ucoral", version: 1, materias: [], notas: [{ id: "nota-rara", tipo: "apunte", titulo: "Copia rara", cuerpo: "Hola mundo", creada: ahora, editada: ahora,
      formato: '<p onclick="window.__xss = 3">Hola <b>mundo</b><img src="x" onerror="window.__xss = 1"></p><script>window.__xss = 2<\/script>' }] };
    await p.click("#btnAjustes");
    await p.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(copiaRara)) });
    await p.click('.tarjeta-abrir:text("Copia rara")');
    await p.waitForTimeout(300);
    const rico = await p.evaluate(() => ({ codigo: window.__xss || null, sobra: document.querySelectorAll(".rico img, .rico script, .rico [onclick]").length, negrita: !!document.querySelector(".rico b") }));
    await ok(!rico.codigo && !rico.sobra && rico.negrita, "El formato guardado se limpia: queda la negrita, sin imágenes ni código " + JSON.stringify(rico), p);
    await cerrarEditor(p);

    // Ver una nota compartida (ver.html) no reemplaza a Ucoral en el modo sin conexión
    await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
    if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) { await p.reload(); await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 }); }
    await p.goto(APP + "ver.html#nota.llave");
    await p.waitForTimeout(300);
    enLinea = false;
    await ctx.setOffline(true);
    await p.goto(APP + "?nuevo=nada");
    await p.waitForFunction(() => document.documentElement.dataset.listo === "1", null, { timeout: 10000 }).catch(() => {});
    await ok(await p.title() === "Ucoral · tus apuntes de la uni" && (await tarjetas(p)).includes("Lectura de cálculo"), "Sin internet abre Ucoral aunque lo último que viste fue una nota compartida", p);
    await ctx.setOffline(false);
    enLinea = true;

    await ok(!errores.length, "Sin errores en la revisión" + (errores.length ? ": " + errores.join(" | ") : ""), p);
    await ctx.close();
  }

  // ===== 4. Celular en oscuro (capturas) =====
  if (CAPTURAS) {
    const { ctx, pagina: p } = await abrir({ oscuro: true });
    await crearMateria(p, "Cálculo diferencial", "mar");
    await crearMateria(p, "Programación", "coral");
    await irA(p, "todo");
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
  console.log("✗ La prueba se detuvo: " + (e && e.message ? e.message.split("\n").slice(0, process.env.DETALLE ? 30 : 1).join("\n") : e));
} finally {
  await navegador.close();
  servidor.close();
}

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron. Capturas en pruebas/resultados/.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
