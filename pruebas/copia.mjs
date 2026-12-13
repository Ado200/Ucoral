// Copia de seguridad en un navegador de verdad (Chromium): descargar una copia normal y una cifrada con contraseña (las dos
// se revisan antes de guardarse), revisar una copia sin cargarla, cargar la cifrada en otro aparato y no cargar una dañada.
// Uso: node pruebas/copia.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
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


let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };
const navegador = await chromium.launch();
const errores = [];
const DIR = join(tmpdir(), "ucoral-copias-" + process.pid);
await mkdir(DIR, { recursive: true });
async function abrir() {
  const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 }, locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce", acceptDownloads: true });
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return { ctx, p };
}
const ajustes = async p => { if (!(await p.$eval("#dlgAjustes", d => d.open))) { await p.click("#btnAjustes"); await p.waitForSelector("#dlgAjustes[open]"); } };
const estadoCopia = p => p.textContent("#copiaEstado").then(t => t.trim());
const esperarEstado = (p, re) => p.waitForFunction(f => new RegExp(f).test(document.getElementById("copiaEstado").textContent), re.source, { timeout: 20000 }).then(() => true, () => false);
async function descargar(p) {
  const [d] = await Promise.all([p.waitForEvent("download", { timeout: 20000 }), p.click("#btnExportar")]);
  const ruta = join(DIR, d.suggestedFilename());
  await d.saveAs(ruta);
  return { nombre: d.suggestedFilename(), ruta, texto: await readFile(ruta, "utf8") };
}
async function clave(p, texto) {
  await p.waitForSelector("#dlgClaveCopia[open]");
  await p.fill("#ccClave", texto);
  await p.click("#ccAbrir");
}

try {
  const { ctx, p } = await abrir();
  for (const t of ["Idea uno: repasar límites", "Idea dos: grupo de estudio"]) { await p.fill("#rapidaTexto", t); await p.press("#rapidaTexto", "Enter"); }
  await ajustes(p);
  ok(await p.isHidden("#copiaClaves"), "Sin cifrar, no pide contraseña");

  // Copia normal, revisada antes de guardarla
  const normal = await descargar(p);
  const datos = JSON.parse(normal.texto);
  ok(/^ucoral-copia-\d{4}-\d{2}-\d{2}\.json$/.test(normal.nombre) && datos.verificacion && datos.verificacion.apuntes === 2 && /^[a-f0-9]{64}$/.test(datos.verificacion.sha256),
    "La copia normal trae su verificación (2 apuntes y una huella SHA-256): " + normal.nombre);
  ok(await esperarEstado(p, /Copia lista y revisada: 2 apuntes/), "Dice que la copia quedó lista y revisada: " + await estadoCopia(p));

  // Copia cifrada
  await p.check("#copiaCifrar");
  ok(await p.isVisible("#copiaClaves"), "Al pedir cifrarla, aparecen los campos de la contraseña");
  await p.fill("#copiaClave1", "corta"); await p.fill("#copiaClave2", "corta");
  await p.click("#btnExportar");
  ok(/al menos 8/.test(await estadoCopia(p)), "Pide una contraseña de al menos 8 caracteres");
  await p.fill("#copiaClave1", "mi gato come mango"); await p.fill("#copiaClave2", "mi gato come manga");
  await p.click("#btnExportar");
  ok(/no son iguales/.test(await estadoCopia(p)), "Avisa si las dos contraseñas no son iguales");
  await p.fill("#copiaClave2", "mi gato come mango");
  const cifrada = await descargar(p);
  ok(/^ucoral-copia-cifrada-/.test(cifrada.nombre) && JSON.parse(cifrada.texto).formato === "copia-cifrada" && !/repasar|estudio/.test(cifrada.texto),
    "La copia cifrada no deja leer nada de tus apuntes: " + cifrada.nombre);
  ok(await esperarEstado(p, /Copia cifrada lista y revisada: 2 apuntes/), "Dice que la copia cifrada quedó lista y revisada");
  ok(await p.$eval("#copiaClave1", i => i.value === ""), "Después, la contraseña se borra de la pantalla");

  // Revisar sin cargar
  await p.setInputFiles("#archivoRevisar", normal.ruta);
  ok(await esperarEstado(p, /completa: 2 apuntes/), "«Revisar una copia» dice que está completa, sin cargarla: " + await estadoCopia(p));
  await p.setInputFiles("#archivoRevisar", cifrada.ruta);
  await clave(p, "mi perro come mango");
  await p.waitForFunction(() => document.getElementById("ccError").textContent.length > 0);
  ok(/no abre/.test(await p.textContent("#ccError")) && await p.$eval("#dlgClaveCopia", d => d.open), "Con otra contraseña no se abre y la vuelve a pedir");
  await p.fill("#ccClave", "mi gato come mango");
  await p.click("#ccAbrir");
  ok(await esperarEstado(p, /completa: 2 apuntes.*cifrada/), "Con la correcta, la copia cifrada está completa: " + await estadoCopia(p));
  const danada = join(DIR, "danada.json");
  await writeFile(danada, normal.texto.replace("repasar límites", "repasar derivadas"));
  await p.setInputFiles("#archivoRevisar", danada);
  ok(await esperarEstado(p, /dañada/), "Una copia que cambió después de hacerse sale como dañada: " + await estadoCopia(p));
  ok((await p.$$eval("#lista .tarjeta", ts => ts.length)) === 2, "Revisar no cargó nada");
  await ctx.close();

  // Otro aparato: carga la cifrada; la dañada no
  const { ctx: c2, p: q } = await abrir();
  await ajustes(q);
  await q.setInputFiles("#archivoImportar", danada);
  ok(await q.waitForFunction(() => /dañada/.test(document.getElementById("aviso").textContent), null, { timeout: 10000 }).then(() => true, () => false)
    && (await q.$$eval("#lista .tarjeta", ts => ts.length)) === 0, "Una copia dañada no se carga: " + await q.textContent("#aviso"));
  await ajustes(q);
  await q.setInputFiles("#archivoImportar", cifrada.ruta);
  await clave(q, "mi gato come mango");
  await q.waitForFunction(() => document.querySelectorAll("#lista .tarjeta").length === 2, null, { timeout: 10000 }).catch(() => {});
  const textos = await q.$$eval("#lista .tarjeta", ts => ts.map(t => t.textContent));
  ok(textos.length === 2 && textos.some(t => /repasar límites/.test(t)), "La copia cifrada se carga en otro aparato con su contraseña");
  await c2.close();
} catch (e) {
  ok(false, "La prueba no terminó: " + e.message.split("\n")[0]);
}
ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
web.close();
console.log(`\n${total - fallos} de ${total} bien`);
if (fallos) process.exit(1);
