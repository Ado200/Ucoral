// El widget «Hoy» de la app de Android: lo que la app le pasa al teléfono y lo que pasa al tocarlo.
// 1. En Node: qué clases, entregas y tarjetas van al widget (semanas A/B, materias archivadas, límites, Diario).
// 2. En un navegador de verdad (Chromium) haciéndose pasar por la app de Android, con el plugin del widget de mentira:
//    la app le manda tu día (sin repetir lo mismo), cada botón del widget hace lo suyo (también con la app cerrada)
//    y Ajustes ofrece ponerlo en tu pantalla de inicio. En el navegador normal no aparece nada de esto.
// El dibujo del widget (Java) no se puede probar aquí: lo arma y compila el flujo «App de Android».
// Uso: node pruebas/widget.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { datosWidget } from "../js/widget.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/Ucoral/";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".woff2": "font/woff2" };
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404); return res.end(); }
  let ruta = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (ruta.endsWith("/")) ruta += "index.html";
  if (ruta.includes("..")) { res.writeHead(400); return res.end(); }
  try { const c = await readFile(join(RAIZ, ruta)); res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream" }); res.end(c); }
  catch { res.writeHead(404); res.end("No existe"); }
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
const ORIGEN = "http://127.0.0.1:" + servidor.address().port;
const APP = ORIGEN + BASE;

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- Datos de mentira: «hoy» es el lunes 14 de diciembre de 2026 a las 10:15 (hora local) ----------
const f = (mes, dia, hora = 10, min = 0, seg = 0) => new Date(2026, mes, dia, hora, min, seg).getTime();
const AHORA = f(11, 14, 10, 15);
const SEMANA = { lunes: "2026-12-14", letra: "A" };   // esta semana es A; la que sigue, B
const ZONA = Intl.DateTimeFormat().resolvedOptions().timeZone;

const materias = [
  { id: "cal", nombre: "Cálculo", color: "coral", clases: [
    { id: "c1", dia: 1, inicio: "09:00", fin: "10:30", salon: "A-204" },
    { id: "c2", dia: 3, inicio: "09:00", fin: "10:30", salon: "A-204" },
    { id: "c3", dia: 1, inicio: "07:00", fin: "08:00", salon: "" } ] },      // ya terminó hoy
  { id: "fis", nombre: "Física", color: "sol", clases: [
    { id: "c4", dia: 1, inicio: "13:00", fin: "14:30", salon: "", semana: "A" },
    { id: "c5", dia: 2, inicio: "13:00", fin: "14:30", salon: "", semana: "B" } ] },
  { id: "his", nombre: "Historia", color: "lila", clases: [{ id: "c6", dia: 5, inicio: "11:00", fin: "12:00", salon: "Lab 3" }] },
  { id: "qui", nombre: "Química", color: "mar", archivada: true, clases: [{ id: "c7", dia: 1, inicio: "11:00", fin: "12:00", salon: "" }] }
];
const nota = (id, tipo, extra = {}) => ({ id, tipo, titulo: id, cuerpo: "", items: [], materia: null, etiquetas: [], fijada: false,
  creada: f(11, 1), editada: f(11, 1), borrada: null, fecha: null, clase: "tarea", avance: "pendiente", recordar: null, antes: null, ...extra });
const tarjeta = (id, due) => ({ id, oculto: "x", oracion: "Una x.", creada: f(11, 1), ef: 2.5, n: 0, iv: 0, due });
const notas = [
  nota("Ensayo", "entrega", { materia: "his", fecha: f(11, 12, 23, 59) }),            // vencida
  nota("Tarea 5", "entrega", { materia: "cal", fecha: f(11, 14, 23, 59) }),           // hoy
  nota("  ", "entrega", { fecha: f(11, 15, 8, 0) }),                                  // mañana, sin título ni materia
  nota("Ya entregada", "entrega", { materia: "cal", fecha: f(11, 15, 9), avance: "entregada" }),
  nota("En la papelera", "entrega", { materia: "cal", fecha: f(11, 15, 9), borrada: f(11, 13) }),
  nota("De Química", "entrega", { materia: "qui", fecha: f(11, 15, 9) }),            // materia archivada
  nota("Sin fecha", "entrega", { materia: "cal" }),
  nota("Apuntes", "apunte", { materia: "cal", tarjetas: [tarjeta("t1", f(11, 13)), tarjeta("t2", f(11, 14, 12, 0, 30)), tarjeta("t3", f(11, 14, 12, 0, 50)), tarjeta("t4", f(11, 20))] }),
  nota("Química vieja", "apunte", { materia: "qui", tarjetas: [tarjeta("t5", f(11, 1))] }),
  nota("Borrado", "apunte", { borrada: f(11, 10), tarjetas: [tarjeta("t6", f(11, 1))] }),
  nota("Mi día", "diario", { cuerpo: "Hoy me fue bien." })
];
// El Diario no tiene tarjetas en la app; si algún día las tuviera, tampoco irían al widget
const diarioConTarjetas = nota("Mi día secreto", "diario", { tarjetas: [tarjeta("t7", f(11, 1))] });

// ---------- 1. Lo que va al widget, sin navegador ----------
{
  const d = datosWidget({ notas: [...notas, diarioConTarjetas], materias, semana: SEMANA }, AHORA);
  const clases = d.c.map(c => [c.n, new Date(c.i).getDate(), new Date(c.i).getHours(), c.s]);
  ok(igual(clases, [["Cálculo", 14, 9, "A-204"], ["Física", 14, 13, ""], ["Cálculo", 16, 9, "A-204"], ["Historia", 18, 11, "Lab 3"], ["Cálculo", 21, 7, ""], ["Cálculo", 21, 9, "A-204"]]),
    "Clases de 8 días: la de ahora sí, las que ya terminaron hoy no, Física solo en semana A y nada de materias archivadas");
  ok(d.c[0].f === f(11, 14, 10, 30) && d.horario === true, "Cada clase lleva cuándo empieza y termina de verdad, y se sabe que hay horario");
  ok(igual(d.e.map(e => [e.n, e.m]), [["Ensayo", "Historia"], ["Tarea 5", "Cálculo"], ["Sin título", ""]]),
    "Entregas sin entregar y con fecha, en orden: ni entregadas, ni de la papelera, ni de materias archivadas, ni sin fecha");
  ok(d.ev === 0 && d.e[0].t === f(11, 12, 23, 59), "Cada entrega lleva su fecha límite");
  ok(igual(d.r, [[0, 1], [f(11, 14, 12, 1), 2], [f(11, 20), 1]]),
    "Tarjetas juntas por minuto: las que ya tocan en 0 y las demás al minuto siguiente; sin las del Diario, la papelera ni lo archivado");
  ok(!JSON.stringify(d).includes("Mi día") && !JSON.stringify(d).includes("bien"), "Nada del Diario ni el texto de tus apuntes");

  const muchas = [];
  for (let k = 0; k < 25; k++) muchas.push(nota("Vieja " + k, "entrega", { fecha: f(10, 1 + k) }), nota("Nueva " + k, "entrega", { fecha: f(11, 15 + (k % 10), 8, k) }));
  const m = datosWidget({ notas: muchas, materias: [], semana: null }, AHORA);
  ok(m.e.length === 40 && m.ev === 5 && m.e[0].n === "Vieja 5" && m.e[19].n === "Vieja 24" && m.e[20].t >= AHORA,
    "Con muchas: las 20 vencidas más recientes, las 20 que siguen y cuántas vencidas más hay");
  ok(m.horario === false && m.c.length === 0, "Sin horario: lo dice y no manda clases");
  const sinSemana = datosWidget({ notas: [], materias, semana: null }, AHORA);
  ok(sinSemana.c.some(c => c.n === "Física" && new Date(c.i).getDate() === 15), "Sin semana A/B elegida, las clases de semana A y B salen todas");
}

// ---------- 2. En la app de Android (Capacitor y el plugin del widget de mentira) ----------
function appDeMentira({ puestos = 0, puedeFijar = true, pendiente = null } = {}) {
  const w = window.__widget = { llamadas: [], oyentes: [], puestos, puedeFijar, fijados: 0 };
  window.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      UcoralWidget: {
        actualizar: async ({ datos }) => { w.llamadas.push(JSON.parse(datos)); },
        estado: async () => ({ puestos: w.puestos, puedeFijar: w.puedeFijar }),
        fijar: async () => { w.fijados++; return { pedido: w.puedeFijar }; },
        // Como Capacitor: si tocaste el widget con la app cerrada, el toque espera a que la app escuche
        addListener: async (evento, fn) => {
          if (evento === "accion") { w.oyentes.push(fn); if (pendiente) setTimeout(() => fn({ accion: pendiente }), 0); }
          return { remove: async () => {} };
        }
      }
    }
  };
  window.__tocar = accion => w.oyentes.forEach(fn => fn({ accion }));
}

const MIC = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];
const navegador = await chromium.launch({ args: MIC });
const copia = { app: "ucoral", version: 1, fecha: new Date(AHORA).toISOString(), materias, notas };
async function abrir({ nativa = true, opciones = {}, conDatos = true } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 }, locale: "es-MX", timezoneId: ZONA, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.clock.setFixedTime(AHORA);
  await ctx.grantPermissions(["microphone"], { origin: ORIGEN });
  await ctx.addInitScript(s => localStorage.setItem("ucoral.semanaAB", JSON.stringify(s)), SEMANA);
  if (nativa) await ctx.addInitScript(appDeMentira, opciones);
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  if (conDatos) {
    await p.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(copia)) });
    await p.waitForFunction(() => (document.getElementById("avisoTexto").textContent || "").startsWith("Listo"));
  }
  return { ctx, p, errores };
}
const llamadas = p => p.evaluate(() => window.__widget.llamadas);
const ultima = async p => (await llamadas(p)).at(-1);
const esperarLlamadas = (p, n, ms = 6000) => p.waitForFunction(n => window.__widget.llamadas.length >= n, n, { timeout: ms }).then(() => true).catch(() => false);
const esperar = ms => new Promise(r => setTimeout(r, ms));
const filtro = (p, sel) => p.$eval(`#filtros ${sel}`, b => b.click());
const vista = p => p.$eval("#filtros [aria-current=\"true\"]", b => b.dataset.vista || b.dataset.materia || "").catch(() => "");
const esperarAviso = (p, re, tiempo = 5000) => p.waitForFunction(r => new RegExp(r).test(document.getElementById("avisoTexto")?.textContent || ""), re.source, { timeout: tiempo }).then(() => true).catch(() => false);
const leerNotas = p => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));

{
  const { ctx, p, errores } = await abrir();
  ok(await esperarLlamadas(p, 1), "Al abrir la app, le pasa tu día al widget");
  let d = await ultima(p);
  ok(d && d.v === 1 && d.hecho === AHORA && d.c[0].n === "Cálculo" && d.e.length === 3 && d.r[0][1] === 1,
    "Con tus clases, entregas y tarjetas (las mismas cuentas que en Node)");

  // Cambiar de vista vuelve a dibujar la app, pero al widget no le cambia nada: no se le manda otra vez
  const antes = (await llamadas(p)).length;
  await filtro(p, '[data-vista="entregas"]');
  await filtro(p, '[data-vista="todo"]');
  await esperar(2200);
  ok((await llamadas(p)).length === antes, "Si para el widget nada cambió, no se le vuelve a mandar");

  // Entregar «Tarea 5»: el widget se entera
  await filtro(p, '[data-vista="entregas"]');
  await p.locator(".tarjeta", { hasText: "Tarea 5" }).locator("[data-entregar]").click();
  ok(await esperarLlamadas(p, antes + 1), "Al marcar una entrega como entregada, el widget se actualiza");
  d = await ultima(p);
  ok(d.e.length === 2 && !d.e.some(e => e.n === "Tarea 5"), "…y ya no la cuenta");

  // Los botones del widget
  await p.evaluate(() => window.__tocar("apunte"));
  await p.waitForSelector("#editor[open]");
  ok(await p.$eval("#edTitulo", t => t.value === ""), "«+» del widget: abre un apunte nuevo");
  await p.fill("#edTitulo", "Idea desde el widget");
  await p.evaluate(() => window.__tocar("entregas"));
  await p.waitForFunction(() => !document.getElementById("editor").open);
  ok(await vista(p) === "entregas", "Al tocar las entregas del widget con un apunte abierto, se cierra y se ven tus entregas");
  ok(await (async () => { for (let k = 0; k < 30; k++) { if ((await leerNotas(p)).some(n => n.titulo === "Idea desde el widget")) return true; await esperar(100); } return false; })(),
    "…y lo que escribías quedó guardado");

  await filtro(p, '[data-materia="his"]');
  await p.evaluate(() => window.__tocar("hoy"));
  await p.waitForSelector("#lista .hoy");
  ok(await vista(p) === "todo" && await p.$eval("#lista .hoy-fecha", h => h.textContent.trim() === "Lunes, 14 de diciembre"),
    "Al tocar el widget: quita el filtro de la materia y muestra Hoy");

  await p.evaluate(() => window.__tocar("horario"));
  await p.waitForFunction(() => document.querySelector('#filtros [data-vista="horario"][aria-current="true"]'));
  ok(await p.$eval("#lista", l => l.textContent.includes("Cálculo") && l.textContent.includes("Física")), "Al tocar la clase: se ve tu horario");

  await p.evaluate(() => window.__tocar("repasar"));
  await p.waitForSelector("#dlgRepaso[open]");
  ok(await p.$eval("#drProgreso", e => e.textContent.trim() === "1 de 1"), "«Repasar» del widget: abre el repaso con las tarjetas que tocan");
  await p.evaluate(() => window.__tocar("voz"));
  await p.waitForSelector("#editor[open]");
  ok(!(await p.$("#dlgRepaso[open]")), "Lo que estaba abierto (el repaso) se cierra antes");
  ok(await p.$eval("#edTitulo", t => t.value.startsWith("Nota de voz")) && await p.waitForSelector("#edGrabando:not([hidden])", { timeout: 5000 }).then(() => true).catch(() => false),
    "«Nota de voz» del widget: abre un apunte que ya está grabando");
  await p.click("#edGrabando button, #edDetener", { timeout: 3000 }).catch(() => {});

  ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
  await ctx.close();
}

// Con la app cerrada: el toque espera a que la app arranque y luego se hace
{
  const { ctx, p, errores } = await abrir({ opciones: { pendiente: "apunte" }, conDatos: false });
  ok(await p.waitForSelector("#editor[open]", { timeout: 5000 }).then(() => true).catch(() => false),
    "Si tocaste «+» con la app cerrada, la app abre directo un apunte nuevo");
  ok(!errores.length, "Sin errores al arrancar desde el widget");
  await ctx.close();
}

// ---------- 3. Ajustes: ponerlo en tu pantalla de inicio ----------
async function ajustes(p) {
  await p.click("#btnAjustes");
  await p.waitForSelector("#dlgAjustes[open]");
  await p.waitForFunction(() => !document.getElementById("ajWidget").hidden && document.getElementById("ajWidgetTexto").textContent.length > 0);
  return p.evaluate(() => ({
    texto: document.getElementById("ajWidgetTexto").textContent,
    boton: !document.getElementById("btnWidget").hidden,
    nota: !document.getElementById("ajWidgetNota").hidden
  }));
}
{
  const { ctx, p } = await abrir({ conDatos: false });
  const a = await ajustes(p);
  ok(a.boton && a.nota && a.texto.startsWith("Ve tu próxima clase"), "Sin widget: Ajustes ofrece ponerlo y explica cómo hacerlo a mano");
  await p.click("#btnWidget");
  ok(await esperarAviso(p, /^Confirma en la ventana de tu teléfono/) && await p.evaluate(() => window.__widget.fijados === 1),
    "El botón le pide al teléfono ponerlo (tú confirmas en la ventana del teléfono)");
  // Ya lo pusiste: al volver a la app, Ajustes lo dice
  await p.evaluate(() => { window.__widget.puestos = 1; Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await p.waitForFunction(() => document.getElementById("ajWidgetTexto").textContent.startsWith("Ya está"));
  ok(await p.evaluate(() => document.getElementById("btnWidget").hidden && document.getElementById("ajWidgetNota").hidden),
    "Con el widget ya puesto: lo dice y no ofrece el botón");
  await ctx.close();
}
{
  const { ctx, p } = await abrir({ opciones: { puedeFijar: false }, conDatos: false });
  const a = await ajustes(p);
  ok(!a.boton && a.nota, "Si el teléfono no deja ponerlo desde la app: sin botón, con las instrucciones");
  await ctx.close();
}
{
  const { ctx, p, errores } = await abrir({ nativa: false, conDatos: false });
  await p.click("#btnAjustes");
  await p.waitForSelector("#dlgAjustes[open]");
  await esperar(300);
  ok(await p.$eval("#ajWidget", s => s.hidden) && await p.evaluate(() => !window.Capacitor), "En el navegador (no en la app de Android) no aparece nada del widget");
  ok(!errores.length, "Sin errores en el navegador");
  await ctx.close();
}

await navegador.close();
servidor.close();
console.log(`\n${fallos ? "✗" : "✓"} ${total - fallos} de ${total} comprobaciones bien.`);
process.exit(fallos ? 1 : 0);
