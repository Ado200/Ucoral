// «Progreso» y los colores de la app en un navegador de verdad (Chromium): carga una copia con estudio, entregas,
// tarjetas y calificaciones de mentira, revisa las cifras y las gráficas (también con el teclado y como tabla),
// que nada salga del aparato, y que cada color se lea bien en claro y en oscuro.
// Uso: node pruebas/progreso.mjs        (con CAPTURAS=carpeta, además guarda capturas para el PR)
// Necesita Playwright: npm install --no-save --no-package-lock playwright && npx playwright install chromium
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { AHORA, materias, notas } from "./progreso-datos.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const RESULTADOS = join(RAIZ, "pruebas", "resultados");
const CAPTURAS = process.env.CAPTURAS || "";
const BASE = "/Ucoral/";
// Las fechas de mentira están en la hora local de esta máquina: el navegador usa la misma zona
const ZONA = Intl.DateTimeFormat().resolvedOptions().timeZone;
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".woff2": "font/woff2" };

const servidor = http.createServer(async (req, res) => {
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
const ORIGEN = "http://127.0.0.1:" + servidor.address().port;
const APP = ORIGEN + BASE;

let fallos = 0, total = 0;
await mkdir(RESULTADOS, { recursive: true });
async function ok(cond, mensaje, pagina) {
  total++;
  if (cond) { console.log("✓ " + mensaje); return; }
  fallos++;
  console.log("✗ " + mensaje);
  if (pagina) await pagina.screenshot({ path: join(RESULTADOS, "progreso-fallo-" + total + ".png") }).catch(() => {});
}
async function captura(p, nombre, opciones = {}) {
  if (!CAPTURAS) return;
  await mkdir(CAPTURAS, { recursive: true });
  await p.screenshot({ path: join(CAPTURAS, nombre + ".jpg"), quality: 88, ...opciones });
}
const pintado = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

const navegador = await chromium.launch();
const copia = { app: "ucoral", version: 1, fecha: new Date(AHORA).toISOString(), materias, notas };

async function abrir({ ancho = 1280, alto = 900, oscuro = false, conDatos = true, antes = null } = {}) {
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: alto }, isMobile: ancho < 700, hasTouch: ancho < 700,
    deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: oscuro ? "dark" : "light", locale: "es-MX", timezoneId: ZONA,
    serviceWorkers: "block", reducedMotion: "reduce"
  });
  await ctx.clock.setFixedTime(AHORA);
  if (antes) await ctx.addInitScript(antes);
  const p = await ctx.newPage();
  const errores = [], fuera = [];
  p.on("pageerror", e => errores.push(e.message));
  p.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
  p.on("request", r => { if (!r.url().startsWith(ORIGEN) && !r.url().startsWith("data:")) fuera.push(r.url()); });
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  if (conDatos) {
    await p.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(copia)) });
    await p.waitForFunction(() => (document.getElementById("avisoTexto").textContent || "").startsWith("Listo"));
  }
  return { ctx, p, errores, fuera };
}

// Toca algo de los filtros como lo haría una persona: en el celular, desde la fila de arriba; en la computadora,
// desde el riel de la izquierda (se abre al pasar el cursor; luego se aparta el cursor para que se cierre)
async function tocarFiltro(p, selector) {
  const { width } = p.viewportSize();
  if (width < 900) await p.evaluate(sel => { window.scrollTo(0, 0); const f = document.getElementById("filtros"), b = f.querySelector(sel); f.classList.remove("oculto"); f.scrollLeft = Math.max(0, b.offsetLeft - f.clientWidth / 2); }, selector);
  await p.click(`#filtros ${selector}`);
  if (width >= 900) { await p.mouse.move(width - 4, 140); await p.waitForFunction(() => document.getElementById("filtros").getBoundingClientRect().width < 100); }
}
async function irA(p, vista) {
  await tocarFiltro(p, `[data-vista="${vista}"]`);
  if (vista === "progreso") await p.waitForSelector(".tablero");
}
const texto = (p, sel) => p.$eval(sel, el => el.textContent.replace(/\s+/g, " ").trim());
const caja = (p, sel) => p.$eval(sel, el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, der: r.right, abajo: r.bottom }; });

// ---------- 1. Cifras de la semana ----------
{
  const { ctx, p, errores, fuera } = await abrir();
  await ok(await p.isVisible('#filtros [data-vista="progreso"]'), "«Progreso» está entre las vistas");
  await irA(p, "progreso");
  await ok(await p.$eval('#filtros [data-vista="progreso"]', b => b.getAttribute("aria-current")) === "true", "La vista queda marcada como la actual");
  await ok(await texto(p, ".tb-rango") === "Del 7 al 13 de diciembre", "Dice de qué semana son las cifras (del lunes al domingo)");
  await ok(await texto(p, ".heroe .tb-numero") === "2 h 15 min", "La cifra grande: lo que estudiaste esta semana (2 h 15 min)");
  await ok((await texto(p, ".heroe .tb-detalle")) === "▲ 1 h 15 min más que la semana pasada a estas alturas", "Y cuánto más que la semana pasada a la misma hora");
  const chicas = await p.$$eval(".tb-cifras > .tb-cifra:not(.heroe)", cs => cs.map(c => [c.querySelector(".tb-numero").textContent, c.querySelector(".tb-detalle").textContent.trim()]));
  await ok(chicas[0][0] === "4 días", `Racha de 4 días (dio ${chicas[0][0]})`);
  await ok(chicas[1][0] === "1" && chicas[1][1] === "1 vencida", `Entregas: 1 esta semana y 1 vencida (dio ${chicas[1].join(" / ")})`);
  await ok(chicas[2][0] === "1" && chicas[2][1].startsWith("de 2 en total"), "Tarjetas: 1 por repasar de 2");
  await ok(await p.$eval(".tb-estado.peligro", el => !!el.querySelector("svg use[href='#i-alerta']")), "Lo vencido se marca con ícono y texto, no solo con color");
  const numeroGrande = await p.$eval(".heroe .tb-numero", el => parseFloat(getComputedStyle(el).fontSize));
  await ok(numeroGrande >= 48, `La cifra grande mide al menos 48 px (mide ${numeroGrande})`);

  await p.click('.tb-cifra[data-vista-ir="entregas"]');
  await ok(await p.$eval('#filtros [data-vista="entregas"]', b => b.getAttribute("aria-current")) === "true", "Tocar «Entregas» lleva a las entregas");
  await irA(p, "progreso");
  await p.click(".tb-cifra[data-repasar]");
  await ok(await p.isVisible("#dlgRepaso[open]"), "Tocar «Tarjetas» abre el repaso");
  // Al cerrar el repaso la vista se vuelve a dibujar (con las tarjetas que quedan), un momento después de que la ventana
  // se esconde: se espera a la vista nueva para no medir la que está por quitarse
  await p.$eval(".tablero", t => { t.dataset.antes = "1"; });
  await p.keyboard.press("Escape");
  await p.waitForSelector("#dlgRepaso", { state: "hidden" });
  await p.waitForFunction(() => document.querySelector(".tablero") && !document.querySelector(".tablero[data-antes]"));

  // ---------- 2. Estudio por día ----------
  await ok(await p.$$eval(".tb-col[role='img']", cs => cs.length) === 10 && await p.$$eval(".tb-col.futuro", cs => cs.length) === 4, "14 días: 10 con su barra y los 4 que faltan de esta semana vacíos");
  const rayas = await p.$$eval(".tb-raya > span", rs => rs.map(r => r.textContent));
  await ok(rayas.join("|") === "30 min|1 h|1 h 30", `Rayas guía redondas: ${rayas.join(", ")}`);
  const alto = (await caja(p, ".tb-col.tb-hoy")).h;
  const viernes = await caja(p, ".tb-col:nth-child(5) .tb-barra"), miercoles = await caja(p, ".tb-col.tb-hoy .tb-barra");
  await ok(Math.abs(viernes.h - alto) <= 1 && Math.abs(miercoles.h - alto / 2) <= 1, `La altura de cada barra es proporcional a los minutos (90 → ${viernes.h.toFixed(1)} de ${alto.toFixed(1)}, 45 → ${miercoles.h.toFixed(1)})`);
  await ok(viernes.w <= 24, `Barras delgadas (${viernes.w.toFixed(0)} px)`);
  const etiquetas = await p.$$eval(".tb-valor", vs => vs.map(v => v.textContent));
  const valor = await caja(p, ".tb-valor");
  await ok(etiquetas.length === 1 && etiquetas[0] === "1 h 30" && valor.abajo <= viernes.y + 1, "Solo el día con más estudio lleva su cifra, encima de su barra");
  const letras = await p.$$eval(".tb-letra", ls => ls.map(l => l.textContent).join(""));
  await ok(letras === "LMMJVSDLMMJVSD", "Abajo, la letra de cada día");
  await ok(await p.$eval(".tb-col.tb-hoy .tb-letra", l => getComputedStyle(l).fontWeight) >= 700, "Hoy se distingue en el eje");
  await ok(await p.$eval(".tb-col.tb-hoy", c => { const e = getComputedStyle(c); return e.borderTopWidth === "0px" && e.marginBottom === "0px" && e.backgroundColor === "rgba(0, 0, 0, 0)"; }), "La columna de hoy no toma el estilo de otras partes de la app (sin borde ni fondo)");

  // Globito: con el ratón…
  await p.hover(".tb-col:nth-child(9)");          // lunes de esta semana (el 8.º día, después del hueco entre semanas)
  await p.waitForSelector(".tb-tip:not([hidden])");
  const globo = [await texto(p, ".tb-tip b"), await texto(p, ".tb-tip span")];
  await ok(globo[0] === "1 h" && /^lunes,? 7 de diciembre$/.test(globo[1]), `Al pasar el ratón, el valor exacto y la fecha (${globo.join(" · ")})`);
  const tip = await caja(p, ".tb-tip"), tablero = await caja(p, ".tablero");
  await ok(tip.x >= tablero.x - 1 && tip.der <= tablero.der + 1, "El globito no se sale de la pantalla");
  await p.mouse.move(5, 5);
  await p.waitForSelector(".tb-tip", { state: "hidden" });
  // …y con el teclado: una sola parada con Tab, las flechas cambian de día
  await p.focus('.tb-col[tabindex="0"]');
  await ok(await texto(p, ".tb-tip b") === "45 min" && await p.$eval(":focus", el => el.classList.contains("tb-hoy")), "Con el teclado se llega a hoy y se lee su valor");
  await ok(await p.$eval(":focus", el => { const e = getComputedStyle(el); return e.outlineStyle === "solid" && e.outlineOffset === "-2px" && e.boxShadow === "none"; }), "Un solo anillo de foco, dentro de la columna");
  await p.keyboard.press("ArrowLeft");
  await ok(await texto(p, ".tb-tip b") === "30 min" && await p.$$eval('.tb-col[tabindex="0"]', cs => cs.length) === 1, "La flecha izquierda va al día anterior");
  await p.keyboard.press("Home");
  await ok(await texto(p, ".tb-tip b") === "40 min", "Inicio va al primer día");
  await p.keyboard.press("End");
  await ok(await p.$eval(":focus", el => el.classList.contains("tb-hoy")), "Fin va a hoy (los días que faltan no se pueden elegir)");
  await ok(await p.$eval(":focus", el => el.getAttribute("aria-label")).then(l => l.includes("45 min") && l.includes("(hoy)")), "Cada día dice su fecha y su valor a los lectores de pantalla");
  await p.click(".tb-titulo h3");
  await ok(await p.isHidden(".tb-tip"), "Tocar fuera de la gráfica esconde el globito");

  // Como tabla
  await p.click(".tb-seccion:has(.tb-columnas) .tb-tabla summary");
  const filas = await p.$$eval(".tb-seccion:has(.tb-columnas) tbody tr", trs => trs.map(tr => [...tr.children].map(c => c.textContent)));
  await ok(filas.length === 10 && filas[4][1] === "1 h 30 min" && filas[9][0].includes("(hoy)"), "«Ver como tabla» trae cada día con su valor");

  // ---------- 3. Por materia y calificaciones ----------
  const porMateria = await p.$$eval(".tb-fila", fs => fs.map(f => [f.querySelector(".tb-nombre").textContent.trim(), f.querySelector(".tb-punta").textContent]));
  await ok(JSON.stringify(porMateria) === JSON.stringify([["Física", "5 h 35"], ["Cálculo", "25 min"]]), `Por materia, de la que más a la que menos y sin las archivadas (${JSON.stringify(porMateria)})`);
  const b1 = await caja(p, ".tb-fila:nth-child(1) .tb-barra-h"), b2 = await caja(p, ".tb-fila:nth-child(2) .tb-barra-h"), punta = await caja(p, ".tb-fila:nth-child(1) .tb-punta");
  await ok(Math.abs(b2.w / b1.w - 25 / 335) < 0.02, "El largo de cada barra es proporcional a su tiempo");
  await ok(b1.der <= punta.x && punta.der <= (await caja(p, ".tb-fila:nth-child(1)")).der + 1, "El tiempo va en la punta de la barra, sin encimarse ni salirse");
  await p.hover(".tb-fila:nth-child(1)");
  await ok((await texto(p, ".tb-tip")).includes("93% de tu estudio"), "Al pasar el ratón por una materia dice qué parte de tu estudio fue");
  const meds = await p.$$eval(".tb-medidor", ms => ms.map(m => ({ nombre: m.querySelector(".tb-nombre").textContent.trim(), cifra: m.querySelector(".tb-cifra-medidor").textContent, bajo: m.classList.contains("bajo"),
    lleno: m.querySelector(".tb-lleno").getBoundingClientRect().width / m.querySelector(".tb-riel").getBoundingClientRect().width,
    minimo: (m.querySelector(".tb-minimo").getBoundingClientRect().left - m.querySelector(".tb-riel").getBoundingClientRect().left) / m.querySelector(".tb-riel").getBoundingClientRect().width })));
  await ok(meds.length === 2 && meds[0].nombre === "CálculoDebajo de 60" && meds[0].bajo && meds[0].cifra === "50" && meds[1].nombre === "Física" && meds[1].cifra === "8.0" && !meds[1].bajo, `Calificaciones: Cálculo 50 (debajo de 60) y Física 8.0 (${JSON.stringify(meds.map(m => [m.nombre, m.cifra]))})`);
  await ok(Math.abs(meds[0].lleno - 0.5) < 0.02 && Math.abs(meds[1].lleno - 0.8) < 0.02 && meds.every(m => Math.abs(m.minimo - 0.6) < 0.02), "Cada medidor se llena según el promedio y la raya de aprobar queda en 60 %");
  const hechas = await p.$$eval(".tb-hechos li", ls => ls.map(l => l.textContent.trim()));
  await ok(JSON.stringify(hechas) === JSON.stringify(["1 apunte nuevo", "1 hoja a mano", "1 nota de voz (3 min)", "1 tarjeta de repaso", "1 entrega anotada", "1 idea"]), `Lo hecho esta semana: ${hechas.join(", ")}`);
  await ok(await p.isVisible(".tb-estudiar [data-crono-empezar]"), "Se puede empezar a estudiar desde aquí");
  await captura(p, "progreso-computadora", { fullPage: true });

  // Salir con una materia
  await tocarFiltro(p, '[data-materia="fis"]');
  await ok(await p.isHidden(".tablero") && await p.isVisible(".panel-materia"), "Elegir una materia sale de «Progreso» y muestra sus apuntes");
  // «Ver tu progreso» desde Hoy
  await tocarFiltro(p, '[data-materia="fis"]');
  await p.waitForSelector('#lista [data-vista-ir="progreso"]');
  await p.click('#lista [data-vista-ir="progreso"]');
  await ok(await p.isVisible(".tablero"), "En «Hoy», «Ver tu progreso» lleva aquí");
  await ok(!errores.length, "Sin errores en la consola" + (errores.length ? ": " + errores.join(" | ") : ""));
  await ok(!fuera.length, "Nada sale del aparato: todas las cuentas se hacen aquí" + (fuera.length ? ": " + fuera.join(", ") : ""));
  await ctx.close();
}

// ---------- 4. En el celular, en oscuro ----------
{
  const { ctx, p, errores } = await abrir({ ancho: 390, alto: 844, oscuro: true });
  const fila = await p.evaluate(() => { const f = document.getElementById("filtros").getBoundingClientRect(), a = document.querySelector('#filtros [data-vista="progreso"]').getBoundingClientRect(), b = document.querySelector('#filtros [data-vista="papelera"]').getBoundingClientRect(); return { dentro: a.left >= f.left && a.right <= b.left }; });
  await ok(fila.dentro, "En el celular, «Progreso» se ve en la fila de filtros sin desplazarla (no queda debajo de la Papelera)");
  await irA(p, "progreso");
  const ancho = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  await ok(ancho[0] <= ancho[1], `Nada se sale a los lados en un celular (${ancho.join(" de ")})`);
  const plot = await caja(p, ".tb-plot"), cols = await p.$$eval(".tb-col", cs => cs.map(c => c.getBoundingClientRect().width));
  await ok(cols.every(w => w >= 18) && plot.x >= 40, `Las 14 columnas caben (${Math.min(...cols).toFixed(0)} px cada una)`);
  const rayas = await p.$$eval(".tb-raya > span", rs => rs.map(r => r.getBoundingClientRect().left));
  await ok(rayas.every(x => x >= 0), "Las cifras de las rayas guía se ven completas");
  await p.tap(".tb-col:nth-child(5)");
  await ok(await texto(p, ".tb-tip b") === "1 h 30 min", "En el celular, tocar un día muestra su valor (y se queda)");
  await pintado(p);
  await ok(await p.isVisible(".tb-tip"), "El globito no desaparece al soltar el dedo");
  await captura(p, "progreso-celular-oscuro", { fullPage: true });
  await ok(!errores.length, "Sin errores en la consola (celular)" + (errores.length ? ": " + errores.join(" | ") : ""));
  await ctx.close();
}

// ---------- 5. Sin nada anotado ----------
{
  const { ctx, p, errores } = await abrir({ conDatos: false });
  await irA(p, "progreso");
  await ok(await texto(p, ".heroe .tb-numero") === "0 min" && await p.isHidden(".tb-columnas") && (await texto(p, ".tablero")).includes("Crea una materia para medir cuánto estudias"), "Sin datos dice cómo empezar y no dibuja gráficas vacías");
  await ok(!errores.length, "Sin errores en la consola (vacío)" + (errores.length ? ": " + errores.join(" | ") : ""));
  await ctx.close();
}

// ---------- 6. Colores de la app ----------
const variables = p => p.evaluate(() => { const c = getComputedStyle(document.documentElement), v = n => c.getPropertyValue("--" + n).trim(); return { primario: v("primario"), fondo: v("fondo"), color: document.documentElement.dataset.color || "", barra: document.querySelector('meta[name="theme-color"]').content }; });
{
  const { ctx, p, errores } = await abrir();
  await p.click("#btnAjustes");
  await p.waitForSelector("#dlgAjustes[open]");
  const nombres = await p.$$eval('#dlgAjustes input[name="color"]', rs => rs.map(r => r.closest("label").textContent.trim()));
  await ok(nombres.join(",") === "Arrecife,Océano,Bosque,Lavanda,Atardecer,Grafito", "En Ajustes hay 6 colores con su nombre");
  await ok(await p.$eval('#dlgAjustes input[value="arrecife"]', r => r.checked), "De entrada está «Arrecife», el de siempre");
  await captura(p, "colores-ajustes", { clip: await caja(p, "#dlgAjustes").then(c => ({ x: c.x, y: c.y, width: c.w, height: Math.min(c.h, 360) })) });
  await p.click('#dlgAjustes label:has(input[value="oceano"])');
  let v = await variables(p);
  await ok(v.color === "oceano" && v.primario === "#1f5fbf" && await p.evaluate(() => localStorage.getItem("ucoral.color")) === "oceano", "Elegir «Océano» cambia el color principal al momento y lo guarda en el aparato");
  await ok(v.barra === v.fondo && v.fondo === "#f4ede1", "La barra del sistema toma el fondo de la app");
  await p.click('#dlgAjustes label:has(input[value="oscuro"])');
  v = await variables(p);
  await ok(v.fondo === "#06101f" && v.primario === "#8ec5ff" && v.barra === "#06101f", "En oscuro, el fondo y el color principal toman el tono de «Océano» (y la barra del sistema también)");
  await p.reload();
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  v = await variables(p);
  await ok(v.color === "oceano" && v.fondo === "#06101f", "Al volver a abrir la app sigue con «Océano» en oscuro");
  await p.click("#btnAjustes");
  await ok(await p.$eval('#dlgAjustes input[value="oceano"]', r => r.checked), "Ajustes muestra el color elegido");
  await p.click('#dlgAjustes label:has(input[value="arrecife"])');
  await p.click('#dlgAjustes label:has(input[value="auto"])');
  v = await variables(p);
  await ok(v.color === "" && v.primario === "#0a7c77" && v.fondo === "#f4ede1", "«Arrecife» vuelve a los colores de siempre");
  await p.keyboard.press("Escape");

  // Cada color se lee bien: texto sobre el botón principal, el color sobre la tarjeta y el texto sobre el fondo
  const contrastes = await p.evaluate(() => {
    const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const L = h => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map(x => x + x).join(""); const [r, g, b] = [0, 2, 4].map(i => lin(parseInt(h.slice(i, i + 2), 16))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const raiz = document.documentElement, salida = [];
    for (const color of ["arrecife", "oceano", "bosque", "lavanda", "atardecer", "grafito"]) for (const tema of ["claro", "oscuro"]) {
      if (color === "arrecife") delete raiz.dataset.color; else raiz.dataset.color = color;
      raiz.dataset.tema = tema;
      const c = getComputedStyle(raiz), v = n => c.getPropertyValue("--" + n).trim();
      salida.push({ color, tema, boton: cr(v("sobre-primario"), v("primario")), enlace: cr(v("primario"), v("superficie")), texto: cr(v("texto"), v("superficie")), suave: cr(v("texto"), v("primario-suave")), acento: cr(v("sobre-acento"), v("acento")) });
    }
    delete raiz.dataset.color; delete raiz.dataset.tema;
    return salida;
  });
  const malos = contrastes.filter(x => x.boton < 4.5 || x.enlace < 4.5 || x.texto < 7 || x.suave < 7 || x.acento < 3.5);
  await ok(contrastes.length === 12 && !malos.length, "Los 6 colores se leen bien en claro y en oscuro (contraste AA o mejor)" + (malos.length ? ": " + JSON.stringify(malos) : ""));
  await ok(!errores.length, "Sin errores en la consola (colores)" + (errores.length ? ": " + errores.join(" | ") : ""));
  await ctx.close();
}
{
  // Un valor raro guardado no rompe nada; y con el sistema en oscuro, el color sigue al sistema
  const { ctx, p } = await abrir({ conDatos: false, oscuro: true, antes: () => { if (!sessionStorage.getItem("ya")) { sessionStorage.setItem("ya", "1"); localStorage.setItem("ucoral.color", "rojo\"><script>"); } } });
  let v = await variables(p);
  await ok(v.color === "" && v.primario === "#5ff0dc", "Un color guardado que no existe se ignora");
  await p.evaluate(() => localStorage.setItem("ucoral.color", "lavanda"));
  await p.reload();
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  v = await variables(p);
  await ok(v.color === "lavanda" && v.fondo === "#0e0b1a" && v.primario === "#c7b3ff", "Con el sistema en oscuro, «Lavanda» usa su versión oscura");
  await captura(p, "colores-lavanda-oscuro");
  await ctx.close();
}
if (CAPTURAS) {
  // Capturas de dos colores más en la pantalla principal
  for (const [color, oscuro] of [["bosque", false], ["atardecer", false], ["grafito", true]]) {
    const { ctx, p } = await abrir({ ancho: 390, alto: 844, oscuro, antes: `localStorage.setItem("ucoral.color", "${color}")` });
    await captura(p, `colores-${color}${oscuro ? "-oscuro" : ""}`);
    await ctx.close();
  }
}

await navegador.close();
servidor.close();
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
