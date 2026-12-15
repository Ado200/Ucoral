// Calificaciones por categoría en un navegador de verdad (Chromium): en «Editar materia» agregas categorías
// (exámenes 50 %, tareas 30 %, proyectos 20 %…), cada calificación elige la suya y el promedio, lo que llevas del curso
// y lo que necesitas para aprobar se calculan por categoría. Sin categorías, todo queda como antes.
// Uso: node pruebas/calificaciones.mjs   (CAPTURAS=carpeta para guardar capturas)
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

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
const CAPTURAS = process.env.CAPTURAS || "";
if (CAPTURAS) await mkdir(CAPTURAS, { recursive: true });

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };
const navegador = await chromium.launch();
const errores = [];
const texto = (p, sel) => p.textContent(sel).then(t => t.replace(/\s+/g, " ").trim());
const filaCalif = (p, k) => p.locator("#dmCalifs .fila-calif:not(.cabeza)").nth(k);
const filaCat = (p, k) => p.locator("#dmCategorias .fila-cat:not(.cabeza)").nth(k);
async function captura(p, nombre) {
  if (!CAPTURAS) return;
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.screenshot({ path: join(CAPTURAS, nombre + ".png") });
}
async function editar(p) {
  await p.click('.panel-materia [data-accion="editar-materia"]');
  await p.waitForSelector("#dlgMateria[open]");
}
async function guardar(p) {
  await p.click('#formMateria button[type="submit"]');
  await p.waitForSelector("#dlgMateria", { state: "hidden" });
}

try {
  const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 }, locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce" });
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");

  // Una materia con calificaciones como siempre (cada una vale su %)
  await p.click('#filtros [data-accion="nueva-materia"]');
  await p.fill("#dmNombre", "Cálculo");
  for (const [k, [n, v, w]] of [["Parcial 1", "6", "30"], ["Tarea 1", "10", "20"], ["Tarea 2", "8", "10"], ["Final", "", "40"]].entries()) {
    await p.click("#dmAgregarCalif");
    await filaCalif(p, k).locator('[data-campo="nombre"]').fill(n);
    if (v) await filaCalif(p, k).locator('[data-campo="valor"]').fill(v);
    await filaCalif(p, k).locator('[data-campo="peso"]').fill(w);
  }
  let prom = await texto(p, "#dmPromedio");
  ok(/Promedio: 7\.7/.test(prom) && /ponderado/.test(prom), "Sin categorías el promedio es el de siempre (ponderado, 7.7): " + prom);
  ok(/llevas 60% del curso/.test(prom), "«Llevas» cuenta solo lo calificado (30 + 20 + 10 = 60 %, no el final que falta): " + prom);
  const rapidas = await p.$$eval("#dmCatRapidas button", bs => bs.map(b => b.textContent.trim()));
  ok(rapidas.join("|") === "Exámenes|Tareas|Proyectos|Participación|Otra", "Hay botones para agregar categorías comunes de un toque: " + rapidas.join(", "));
  ok(await p.isVisible("#dmCatsAyuda"), "Sin categorías, explica para qué sirven");
  await captura(p, "calif-1-sin-categorias");

  // Agregar categorías con los botones
  await p.click('#dmCatRapidas [data-cat="Exámenes"]');
  ok(await p.$eval("#dmCategorias .fila-cat:not(.cabeza) [data-campo='peso']", i => i === document.activeElement), "Al tocar «Exámenes» se agrega y queda listo para escribir cuánto vale");
  ok(!(await p.$$eval("#dmCatRapidas button", bs => bs.map(b => b.textContent.trim()))).includes("Exámenes"), "El botón de una categoría que ya tienes se esconde");
  ok(await p.isHidden("#dmCatsAyuda"), "Con categorías, la explicación se esconde");
  await filaCat(p, 0).locator('[data-campo="peso"]').fill("50");
  ok(await p.locator('#dmCalifs [data-campo="peso"]').count() === 0 && await p.locator('#dmCalifs select[data-campo="categoria"]').count() === 4,
    "Con categorías, cada calificación elige su categoría en vez de cuánto vale");
  ok(/Categoría/.test(await texto(p, "#dmCalifs .fila-calif.cabeza")), "La columna dice «Categoría»");
  prom = await texto(p, "#dmPromedio");
  ok(/4 calificaciones no tienen categoría/.test(prom), "Avisa las calificaciones que todavía no tienen categoría (no cuentan): " + prom);
  await p.click('#dmCatRapidas [data-cat="Tareas"]');
  ok(/Falta cuánto vale: Tareas/.test(await texto(p, "#dmCatAviso")), "Avisa la categoría que no dice cuánto vale: " + await texto(p, "#dmCatAviso"));
  await filaCat(p, 1).locator('[data-campo="peso"]').fill("30");
  ok(/Suman 80%/.test(await texto(p, "#dmCatAviso")) && await p.$eval("#dmCatAviso", a => !a.classList.contains("bien")), "Si no suman 100 %, lo dice: " + await texto(p, "#dmCatAviso"));
  await p.click('#dmCatRapidas [data-cat="Proyectos"]');
  await filaCat(p, 2).locator('[data-campo="peso"]').fill("20");
  ok(/Suman 100%/.test(await texto(p, "#dmCatAviso")) && await p.$eval("#dmCatAviso", a => a.classList.contains("bien")), "Con 50 + 30 + 20 dice que suman 100 %: " + await texto(p, "#dmCatAviso"));

  // Cada calificación en su categoría
  const ids = await p.$$eval("#dmCategorias .fila-cat:not(.cabeza)", fs => fs.map(f => f.dataset.id));
  for (const [k, cat] of [[0, 0], [1, 1], [2, 1], [3, 0]]) await filaCalif(p, k).locator("select").selectOption(ids[cat]);
  prom = await texto(p, "#dmPromedio");
  ok(/Promedio: 7\.1/.test(prom) && /por categorías/.test(prom), "El promedio se calcula por categorías (50 % × 6 y 30 % × 9 = 7.1): " + prom);
  ok(/llevas 55% del curso/.test(prom), "Llevas la mitad de los exámenes y todas las tareas (25 + 30 = 55 %): " + prom);
  ok(!/no tienen? categoría/.test(prom), "Ya no avisa de calificaciones sin categoría");
  const proms = await p.$$eval("#dmCategorias .dm-cat-prom", os => os.map(o => o.textContent.trim()));
  ok(proms.join("|") === "6.0|9.0|—", "Cada categoría muestra su promedio: " + proms.join(", "));
  await p.click("#dmAgregarCalif");
  ok(await filaCalif(p, 4).locator("select").inputValue() === ids[0], "Una calificación nueva empieza en la categoría de la anterior");
  await filaCalif(p, 4).locator("[data-quitar-fila]").click();
  await captura(p, "calif-2-con-categorias");
  await p.click('#dmCatRapidas [data-cat=""]');
  ok(await p.$eval("#dmCategorias .fila-cat:not(.cabeza):last-child [data-campo='nombre']", i => i === document.activeElement), "«Otra» agrega una categoría y la deja lista para ponerle nombre");

  // Guardar (la categoría vacía de «Otra» no se guarda) y ver la materia
  await guardar(p);
  const panel = await texto(p, ".panel-materia");
  ok(/Promedio 7\.1/.test(panel), "La materia muestra el promedio por categorías: " + panel);
  ok(/Para aprobar \(6\): necesitas al menos 4\.0 en lo que falta/.test(panel) && /Para 8: necesitas al menos 8\.5 en lo que falta/.test(panel),
    "Lo que necesitas cuenta lo que falta de cada categoría (el final y los proyectos)");

  // Al volver a abrirla siguen ahí; sin categorías vuelve lo que valía cada una
  // (el diálogo se cierra antes de que termine de guardarse: se espera a que quede en el aparato antes de recargar)
  await p.waitForFunction(async () => {
    const { Almacen } = await import("./js/almacen.js");
    return (await Almacen.todas("materias")).some(m => m.nombre === "Cálculo" && (m.categorias || []).length === 3);
  });
  await p.reload();
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  await p.click('#filtros [data-materia]:has-text("Cálculo")');
  ok(/Promedio 7\.1/.test(await texto(p, ".panel-materia")), "Después de recargar sigue igual (se guardó en el aparato)");
  await editar(p);
  const cats = await p.$$eval("#dmCategorias .fila-cat:not(.cabeza)", fs => fs.map(f => f.querySelector('[data-campo="nombre"]').value + " " + f.querySelector('[data-campo="peso"]').value));
  ok(cats.join("|") === "Exámenes 50|Tareas 30|Proyectos 20", "Las categorías se guardaron (sin la vacía): " + cats.join(", "));
  ok((await p.$$eval("#dmCalifs select", ss => ss.map(s => s.selectedOptions[0].textContent))).join("|") === "Exámenes|Tareas|Tareas|Exámenes", "Cada calificación sigue en su categoría");
  for (let k = 2; k >= 0; k--) await filaCat(p, k).locator("[data-quitar-fila]").click();
  ok(await p.locator('#dmCalifs [data-campo="peso"]').count() === 4 && /Promedio: 7\.7/.test(await texto(p, "#dmPromedio")),
    "Al quitar las categorías vuelve lo que valía cada calificación: " + await texto(p, "#dmPromedio"));
  await p.click("#dlgMateria [data-cerrar]");

  // «Progreso» también usa las categorías
  await p.click('#filtros [data-vista="progreso"]');
  await p.waitForSelector(".tablero .tb-medidor");
  ok((await texto(p, ".tb-medidor .tb-cifra-medidor")).startsWith("7.1"), "«Progreso» muestra el promedio por categorías: " + await texto(p, ".tb-medidor .tb-cifra-medidor"));
  await ctx.close();

  // En el teléfono (claro y oscuro): cada categoría se lee completa
  for (const oscuro of [false, true]) {
    const c2 = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce", colorScheme: oscuro ? "dark" : "light" });
    const t = await c2.newPage();
    t.on("pageerror", e => errores.push(e.message));
    await t.goto(APP);
    await t.waitForFunction(() => document.documentElement.dataset.listo === "1");
    await t.evaluate(() => document.querySelector('#filtros [data-accion="nueva-materia"]').click());
    await t.fill("#dmNombre", "Cálculo");
    for (const [n, w] of [["Exámenes", "50"], ["Tareas", "30"], ["Proyectos", "20"]]) {
      await t.click(`#dmCatRapidas [data-cat="${n}"]`);
      await t.locator("#dmCategorias .fila-cat:not(.cabeza)").last().locator('[data-campo="peso"]').fill(w);
    }
    for (const [k, [n, v, cat]] of [["Parcial 1", "6", "Exámenes"], ["Tarea 1", "10", "Tareas"], ["Tarea 2", "8", "Tareas"], ["Final", "", "Exámenes"]].entries()) {
      await t.click("#dmAgregarCalif");
      await filaCalif(t, k).locator('[data-campo="nombre"]').fill(n);
      if (v) await filaCalif(t, k).locator('[data-campo="valor"]').fill(v);
      await filaCalif(t, k).locator("select").selectOption({ label: cat });
    }
    if (!oscuro) ok(await t.$$eval("#dmCalifs select", ss => ss.every(s => {
      const c = document.createElement("canvas").getContext("2d");
      c.font = getComputedStyle(s).font;
      return c.measureText(s.selectedOptions[0].textContent).width + 40 <= s.clientWidth;
    })), "En el teléfono el nombre de cada categoría se lee completo");
    await t.$eval("#dmCatRapidas", e => e.scrollIntoView({ block: "end" }));
    await captura(t, "calif-telefono" + (oscuro ? "-oscuro" : ""));
    await c2.close();
  }
} catch (e) {
  ok(false, "La prueba no terminó: " + e.message.split("\n")[0]);
}
ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
web.close();
console.log(`\n${total - fallos} de ${total} bien`);
if (fallos) process.exit(1);
