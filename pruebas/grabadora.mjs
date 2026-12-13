// Prueba de las notas de voz en un navegador de verdad, con un micrófono de mentira (Chromium genera un pitido):
// grabar mientras escribes, que cada renglón quede enlazado a su momento, escucharlo desde ahí, la copia con audio
// y que el audio se borre con su apunte.
// Uso: node pruebas/grabadora.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { textoDeCopia } from "../js/copia.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/Ucoral/";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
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
const APP = `http://127.0.0.1:${servidor.address().port}${BASE}`;

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };
const cerca = (a, b, margen) => Math.abs(a - b) <= margen;

const MIC = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"];
const navegador = await chromium.launch({ args: MIC });
const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errores = [];
p.on("pageerror", e => errores.push(e.message));

// Lo que hay guardado (apuntes y audios), leído directo de la base del navegador
const notas = () => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));
const audios = (pagina = p) => pagina.evaluate(() => new Promise(ok => {
  const r = indexedDB.open("ucoral-audio");
  r.onupgradeneeded = () => r.result.createObjectStore("audios");
  r.onsuccess = () => {
    const lista = [], c = r.result.transaction("audios").objectStore("audios").openCursor();
    c.onsuccess = () => { const k = c.result; if (!k) return ok(lista); lista.push({ id: k.key, nota: k.value.nota, tam: k.value.blob.size, tipo: k.value.blob.type }); k.continue(); };
  };
}));
const aviso = () => p.locator("#aviso").textContent().catch(() => "");
const barra = () => p.evaluate(() => Number(document.querySelector("[data-audio-barra]").value));

await p.goto(APP);
await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);

// ---------- 1. Grabar mientras escribes ----------
ok(await p.locator("#edGrabar").evaluate(b => !b.hidden), "El editor ofrece «Grabar voz» si el navegador puede grabar");
await p.click("#fab");
await p.click('#menuNuevo [data-nuevo="voz"]');
await p.waitForSelector("#edGrabando:not([hidden])", { timeout: 5000 }).catch(() => {});
ok(await p.isVisible("#edGrabando") && (await p.textContent("#edGrabar")) === "Detener grabación", "«Nota de voz» abre un apunte que ya está grabando");

const inicio = Date.now();
await p.keyboard.type("Derivadas: regla de la cadena");
await p.waitForTimeout(1800);
await p.keyboard.press("Enter");
await p.waitForTimeout(400);
await p.keyboard.type("Integrales por partes con ejemplos");
await p.waitForTimeout(1800);
await p.keyboard.press("Enter");
await p.keyboard.type("Tarea para el lunes");
await p.waitForTimeout(400);
ok(await p.locator(".rico-marca.viva").count() === 3, "Cada renglón que escribes mientras grabas lleva su punto rojo");

// Si cambias de app, lo grabado hasta ahí queda guardado aunque siga grabando
await p.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
await p.waitForTimeout(500);
await p.evaluate(() => { delete document.hidden; });
ok((await audios()).some(a => a.tam > 0) && await p.isVisible("#edGrabando"), "Al salir de la app se guarda lo grabado y sigue grabando");

await p.waitForTimeout(600);
const segundos = (Date.now() - inicio) / 1000;
await p.click("#edGrabandoParar");
await p.waitForFunction(() => document.querySelector("#edGrabando").hidden && /Grabación guardada/.test(document.querySelector("#aviso")?.textContent || ""), null, { timeout: 8000 }).catch(() => {});
ok(/Grabación guardada .*3 renglones quedaron enlazados/.test(await aviso()), "Al detener avisa cuánto duró y cuántos renglones quedaron enlazados");

let [nota] = await notas();
const grab = (nota.audios || [])[0] || { marcas: [] };
const t = grab.marcas.map(m => m.t);
ok(nota.audios.length === 1 && cerca(grab.dur, segundos, 1.5), `La nota guarda una grabación de ${grab.dur} s (se grabaron unos ${segundos.toFixed(1)} s)`);
ok(grab.marcas.length === 3 && grab.marcas[0].texto === "Derivadas: regla de la cadena" && t[0] < t[1] && t[1] < t[2], "Guarda los 3 renglones con el segundo en que los escribiste, en orden");
ok(cerca(t[1] - t[0], 2.2, 0.9) && cerca(t[2] - t[1], 1.8, 0.9), `Los momentos siguen tus pausas (${t.join(" s, ")} s)`);
const guardados = await audios();
ok(guardados.length === 1 && guardados[0].id === grab.id && guardados[0].nota === nota.id && guardados[0].tam > 1000 && /^audio\//.test(guardados[0].tipo),
  `El audio queda en este aparato, aparte del apunte (${guardados[0] && Math.round(guardados[0].tam / 1024)} KB, ${guardados[0] && guardados[0].tipo})`);
ok(!/rico-marca|sonando|data-/.test(nota.formato || "") && nota.cuerpo.split("\n").length === 3, "El texto del apunte queda limpio: los puntos no se meten en lo que escribiste");

// ---------- 2. Escuchar desde un renglón ----------
const alineados = await p.evaluate(() => {
  const rico = document.querySelector("#editor .rico"), marcas = [...document.querySelectorAll("#edMarcas .rico-marca")];
  const ps = [...rico.querySelectorAll("p")];
  return marcas.length === 3 && marcas.every((m, i) => Math.abs(m.getBoundingClientRect().top - ps[i].getBoundingClientRect().top) < 8);
});
ok(alineados, "Cada renglón enlazado tiene su punto ▶ a la misma altura");
await p.locator("#edMarcas .rico-marca").nth(2).click();
await p.waitForTimeout(400);
const desde = await barra();
ok(cerca(desde, t[2] - 2 + 0.4, 0.6), `Tocar el tercer renglón lo escucha desde 2 s antes de que lo escribieras (va en ${desde.toFixed(1)} s; el renglón es del ${t[2]} s)`);
ok(await p.locator("[data-audio-play]").getAttribute("aria-pressed") === "true", "El botón de la grabación pasa a «Pausar» mientras suena");
await p.waitForFunction(() => { const b = document.querySelector(".rico-sonando"); return b && !b.hidden; }, null, { timeout: 3000 }).catch(() => {});
const resaltado = await p.evaluate(() => {
  const banda = document.querySelector(".rico-sonando"), ps = [...document.querySelectorAll("#editor .rico p")];
  if (!banda || banda.hidden) return -1;
  const y = banda.getBoundingClientRect().top;
  return ps.findIndex(x => Math.abs(x.getBoundingClientRect().top - y) < 4);
});
ok(resaltado === 1 || resaltado === 2, "Mientras suena se ilumina el renglón que escribiste en ese momento");
ok(await p.isVisible("#edSonando") && /Grabación 1/.test(await p.textContent("#edSonando")), "Mientras suena aparece abajo un reproductor, para pausar sin bajar hasta la lista");
await p.click("#edSonandoPlay");
await p.waitForTimeout(200);
ok(await p.locator("[data-audio-play]").getAttribute("aria-pressed") === "false" && await p.locator("#edSonandoPlay").getAttribute("aria-pressed") === "false", "Se puede pausar");
await p.click("#edSonandoCerrar");
ok(await p.locator("#edSonando").isHidden(), "El reproductor de abajo se cierra con «Cerrar»");
await p.click("[data-audio-vel]");
ok((await p.textContent("[data-audio-vel]")) === "1,25×", "Cambia la velocidad (1,25×)");

// ---------- 3. La tarjeta, volver a abrir y corregir ----------
await p.click("#edCerrar");
await p.waitForTimeout(400);
ok(/0:0[4-9]/.test(await p.locator(".tarjeta .audio-pie").textContent().catch(() => "")), "La tarjeta del apunte muestra cuánto dura su audio");
await p.click(`[data-abrir="${nota.id}"]`);
await p.waitForTimeout(500);
ok(await p.locator("#edMarcas .rico-marca").count() === 3, "Al volver a abrir el apunte siguen los 3 puntos");
// Corregir un renglón después no rompe el enlace
await p.locator("#editor .rico p").nth(1).click();
await p.keyboard.press("End");
await p.keyboard.type(" (repasar)");
await p.waitForTimeout(500);
ok(await p.locator("#edMarcas .rico-marca").count() === 3, "Si corriges un renglón, sigue enlazado a su momento");
await p.click(".ed-audio-momentos summary");
ok(await p.locator(".ed-audio-momentos li").count() === 3, "La lista «3 renglones enlazados» muestra cada momento");
await p.locator(".ed-audio-momentos button").first().click();
await p.waitForTimeout(400);
ok((await barra()) < t[1], "Tocar un momento de la lista lo escucha");
await p.click("[data-audio-play]");

// ---------- 4. Copia de seguridad con el audio ----------
await p.click("#edCerrar");
await p.waitForTimeout(300);
const [descarga] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }), p.evaluate(() => document.getElementById("btnExportar").click())]);
const copia = JSON.parse(await readFile(await descarga.path(), "utf8"));
ok(copia.grabaciones && /^data:audio\/webm/.test(copia.grabaciones[grab.id] || "") && copia.notas[0].audios[0].marcas.length === 3, "«Descargar copia» incluye la nota de voz y sus renglones enlazados");
await p.evaluate(() => { const d = document.getElementById("dlgAjustes"); if (d.open) d.close(); });

// Borrar para siempre el apunte también borra su audio
await p.click(`[data-abrir="${nota.id}"]`);
await p.waitForTimeout(300);
await p.click("#edBorrar");
await p.waitForTimeout(300);
await p.evaluate(() => document.querySelector('#filtros [data-vista="papelera"]').click());
await p.waitForTimeout(300);
await p.click(`[data-eliminar="${nota.id}"]`);
await p.click("#dcSi");
await p.waitForTimeout(600);
ok((await notas()).length === 0 && (await audios()).length === 0, "Al borrar el apunte para siempre se borra también su audio");

// Cargar la copia lo devuelve todo
await p.setInputFiles("#archivoImportar", await descarga.path());
await p.waitForTimeout(800);
const vueltas = await audios();
[nota] = await notas();
ok(nota && nota.audios.length === 1 && vueltas.length === 1 && vueltas[0].id === grab.id && vueltas[0].nota === nota.id && Math.abs(vueltas[0].tam - guardados[0].tam) < 2,
  "«Cargar copia» devuelve el apunte con su audio, igualito");

// ---------- 5. Quitar la grabación ----------
await p.evaluate(() => document.querySelector('#filtros [data-vista="todo"]').click());
await p.waitForTimeout(300);
await p.click(`[data-abrir="${nota.id}"]`);
await p.waitForTimeout(400);
await p.click("[data-audio-quitar]");
await p.click("#dcSi");
await p.waitForTimeout(600);
[nota] = await notas();
ok(nota.audios.length === 0 && (await audios()).length === 0 && await p.locator("#edMarcas .rico-marca").count() === 0 && !(await p.isVisible("#edAudios")),
  "«Quitar» borra el audio y los puntos; el texto se queda");
ok(nota.cuerpo.startsWith("Derivadas: regla de la cadena"), "El texto del apunte sigue igual después de quitar el audio");
await p.click("#edCerrar");
ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));

// ---------- 6. Sin permiso para el micrófono ----------
// (el navegador de prueba no muestra la pregunta: se simula que dijiste «No permitir»)
const ctx2 = await navegador.newContext();
await ctx2.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError")); });
const q = await ctx2.newPage();
await q.goto(APP);
await q.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
await q.click("#fab");
await q.click('#menuNuevo [data-nuevo="apunte"]');
await q.click("#edGrabar");
await q.waitForFunction(() => /micrófono/.test(document.querySelector("#aviso")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
ok(/permiso para usar el micrófono/.test(await q.locator("#aviso").textContent().catch(() => "")) && await q.locator("#edGrabando").isHidden() && (await q.textContent("#edGrabar")) === "Grabar voz",
  "Si no das permiso al micrófono, lo dice claro y no se queda grabando");

// ---------- 7. Una nota de voz que comparten dos versiones de un apunte ----------
// Si un apunte con nota de voz se cambió en dos aparatos, su «(otra versión)» lleva la misma grabación (el audio se queda
// en el aparato donde se grabó). Borrar una versión o quitarle el audio no debe dejar a la otra sin él, y cuando ya
// ninguna lo usa, se borra.
const ctx3 = await navegador.newContext({ viewport: { width: 1200, height: 900 } });
const s = await ctx3.newPage();
s.on("pageerror", e => errores.push(e.message));
await s.goto(APP);
await s.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
const version = (id, titulo, audio) => ({ id, tipo: "apunte", titulo, cuerpo: "Fotosíntesis: luz, agua y CO2", creada: 1, editada: 2, audios: [{ id: audio, dur: 2, tipo: "audio/webm", marcas: [] }] });
const sonido = "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKChHdlYm0=";
const copiaCompartida = await textoDeCopia({ materias: [], fecha: new Date().toISOString(),
  notas: [version("otra-1", "Biología (otra versión)", "a-uno"), version("n-uno", "Biología", "a-uno"), version("otra-2", "Química (otra versión)", "a-dos"), version("n-dos", "Química", "a-dos")],
  grabaciones: [["a-uno", sonido], ["a-dos", sonido]] });
await s.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(copiaCompartida) });
await s.waitForFunction(() => /Listo/.test(document.querySelector("#aviso")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
const duenaDe = async id => ((await audios(s)).find(a => a.id === id) || {}).nota || null;
ok(await duenaDe("a-uno") === "n-uno" && await duenaDe("a-dos") === "n-dos" && (await audios(s)).length === 2, "Cada apunte y su «(otra versión)» comparten una sola grabación");
const abrirEnS = async id => { await s.$eval(`[data-abrir="${id}"]`, b => b.click()); await s.waitForTimeout(400); };
const borrarParaSiempre = async id => {
  await abrirEnS(id);
  await s.click("#edBorrar");
  await s.waitForTimeout(300);
  await s.evaluate(() => document.querySelector('#filtros [data-vista="papelera"]').click());
  await s.waitForTimeout(300);
  await s.click(`[data-eliminar="${id}"]`);
  await s.click("#dcSi");
  await s.waitForTimeout(600);
  await s.evaluate(() => document.querySelector('#filtros [data-vista="todo"]').click());
  await s.waitForTimeout(300);
};
await borrarParaSiempre("n-uno");
ok(await duenaDe("a-uno"), "Borrar para siempre una versión no le quita la nota de voz a la otra");
await borrarParaSiempre("otra-1");
ok(!(await duenaDe("a-uno")), "Al borrar también la otra versión, la grabación se borra del aparato");
await abrirEnS("n-dos");
await s.click("[data-audio-quitar]");
await s.click("#dcSi");
await s.waitForTimeout(600);
await s.click("#edCerrar");
await s.waitForTimeout(300);
ok(await duenaDe("a-dos") === "otra-2", "Quitar la grabación de una versión no se la quita a la otra (ahora es de la otra)");
await borrarParaSiempre("otra-2");
ok(!(await duenaDe("a-dos")), "Cuando ya ningún apunte la usa, la grabación se borra del aparato");
await ctx3.close();
ok(!errores.length, "Sin errores en la página (versiones con la misma nota de voz)" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();

servidor.close();
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
