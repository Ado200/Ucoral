// Exportar una materia en un navegador de verdad (Chromium): el botón «Exportar» del panel de la materia, el Word,
// el Markdown (con fotos va en un .zip; sin fotos, .md), la hoja para imprimir (PDF) y, en la app de Android, guardar
// e imprimir con el plugin del teléfono (aquí, uno de mentira). Los archivos se revisan por fuera: python3 abre los
// ZIP y mammoth lee el Word.
// Uso: node pruebas/exportar.mjs   (CAPTURAS=carpeta guarda capturas, el PDF y los archivos exportados)
// (necesita: npm install --no-save --no-package-lock playwright@1.63.0 mammoth@1.13.1)
import { chromium } from "playwright";
import mammoth from "mammoth";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir, rm, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { textoDeCopia } from "../js/copia.js";
import { nuevaHoja, trazoGuardado } from "../js/trazos.js";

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
const DIR = join(tmpdir(), "ucoral-exportar-" + process.pid);
await mkdir(DIR, { recursive: true });
const navegador = await chromium.launch();
const errores = [];

// Abre un ZIP con Python (otra implementación): nombres, CRC y el texto de lo que es texto
function abrirZip(ruta) {
  return JSON.parse(execFileSync("python3", ["-I", "-c", `
import json, sys, zipfile, xml.dom.minidom
z = zipfile.ZipFile(sys.argv[1])
r = {"nombres": z.namelist(), "malo": z.testzip(), "textos": {}, "bytes": {}, "xml": True}
for n in z.namelist():
    d = z.read(n)
    r["bytes"][n] = list(d[:8]) + [len(d)]
    if n.endswith((".xml", ".rels", ".md")):
        r["textos"][n] = d.decode("utf-8")
        if not n.endswith(".md"):
            try: xml.dom.minidom.parseString(d)
            except Exception: r["xml"] = False
print(json.dumps(r))
`, ruta], { encoding: "utf8" }));
}

async function abrir({ ancho = 1200, alto = 900, movil = false, app = null } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, isMobile: movil, hasTouch: movil, deviceScaleFactor: CAPTURAS ? 2 : 1, locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce", acceptDownloads: true });
  await ctx.addInitScript(() => { window.__impresiones = 0; window.print = () => { window.__impresiones++; }; });
  if (app) await ctx.addInitScript(app);
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return { ctx, p };
}

// ---------- Una materia con de todo ----------
const DIA = 864e5, HOY = Date.UTC(2026, 11, 1, 18);
const RICO = '<h2>Definición</h2><p>El <b>límite</b> de <i>f</i> es <span style="background-color: rgb(255, 241, 168);">clave</span> y <span style="color: rgb(192, 57, 43);">rojo</span>.</p>'
  + "<ul><li>izquierda</li><li>derecha<ul><li>adentro</li></ul></li></ul><ol><li>uno</li><li>dos</li></ol><p>x<sup>2</sup> y H<sub>2</sub>O</p>"
  + '<blockquote>Una cita</blockquote><hr><p style="text-align: center;">centrado</p><blockquote style="margin: 0 0 0 40px; border: none; padding: 0px;"><p>con sangría</p></blockquote>';
const hoja = { ...nuevaHoja(45), trazos: [{ h: "pluma", c: "tinta", g: 4, p: Array.from({ length: 30 }, (_, i) => [100 + i * 10, 120 + (i % 2) * 20, 0.5]) }].map(trazoGuardado) };
const sonido = "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKChHdlYm0=";
const materias = [
  { id: "m1", nombre: "Cálculo diferencial", color: "coral", profesor: "Dra. Pérez", clases: [{ id: "k1", dia: 1, inicio: "07:00", fin: "09:00", salon: "A-12" }], calificaciones: [{ id: "c1", nombre: "Parcial 1", valor: 8.5, peso: 30 }], escala: 10, meta: null, archivada: false, creada: HOY, editada: HOY },
  { id: "m2", nombre: "Historia", color: "mar", profesor: "", clases: [], calificaciones: [], escala: 10, meta: null, archivada: false, creada: HOY, editada: HOY }
];
async function copiaDePrueba(p) {
  // El texto del apunte con formato se calcula como lo hace el editor, y las fotos las dibuja el navegador (JPEG y WebP)
  const { cuerpo, jpeg, webp } = await p.evaluate(async html => {
    const { textoDeHtml } = await import("./js/exportar.js");
    const c = document.createElement("canvas"); c.width = 640; c.height = 480;
    const g = c.getContext("2d"); g.fillStyle = "#0a7a74"; g.fillRect(0, 0, 640, 480); g.fillStyle = "#fff2a8"; g.fillRect(80, 80, 300, 200);
    return { cuerpo: textoDeHtml(html), jpeg: c.toDataURL("image/jpeg", 0.8), webp: c.toDataURL("image/webp", 0.8) };
  }, RICO);
  const nota = (id, extra) => ({ id, tipo: "apunte", titulo: "", cuerpo: "", materia: "m1", creada: HOY, editada: HOY, etiquetas: [], items: [], fotos: [], hojas: [], audios: [], ...extra });
  const notas = [
    nota("n1", { titulo: "Límites", cuerpo, formato: RICO, creada: HOY + DIA, etiquetas: ["parcial"] }),
    nota("n2", { titulo: "Derivadas", cuerpo: "Regla de la cadena:\n- derivar afuera\n- por la de adentro", creada: HOY + 2 * DIA }),
    nota("n3", { titulo: "Cambiado después", cuerpo: "Texto nuevo", formato: "<p><b>viejo</b></p>", creada: HOY + 3 * DIA }),
    nota("n4", { tipo: "entrega", titulo: "Examen parcial", cuerpo: "Temas 1 a 3", fecha: HOY + 10 * DIA, clase: "examen", avance: "pendiente" }),
    nota("n5", { tipo: "pendientes", titulo: "Estudiar", items: [{ id: "i1", texto: "Repasar", hecho: true }, { id: "i2", texto: "Ejercicios", hecho: false }] }),
    nota("n6", { tipo: "idea", cuerpo: "Grupo de estudio el jueves" }),
    nota("n7", { tipo: "diario", titulo: "Mi día", cuerpo: "secreto del diario" }),
    nota("n8", { titulo: "Borrado", cuerpo: "en la papelera", borrada: HOY }),
    nota("n9", { titulo: "Historia apunte", materia: "m2", cuerpo: "de otra materia" }),
    nota("n10", { titulo: "Con fotos", cuerpo: "Pizarrón de hoy", creada: HOY + 4 * DIA, fotos: [jpeg, webp], hojas: [hoja], audios: [{ id: "a1", dur: 75, tipo: "audio/webm", marcas: [] }] })
  ];
  return { texto: await textoDeCopia({ materias, notas, grabaciones: [["a1", sonido]], fecha: new Date().toISOString() }), jpeg };
}
async function cargar(p) {
  const { texto, jpeg } = await copiaDePrueba(p);
  await p.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(texto) });
  await p.waitForFunction(() => window.Ucoral.estado.notas.length >= 10, null, { timeout: 10000 });
  return jpeg;
}
async function exportarMateria(p) {
  await p.waitForSelector('#filtros [data-materia="m1"]', { state: "attached" });
  await p.evaluate(() => { if (window.Ucoral.estado.materia !== "m1") document.querySelector('#filtros [data-materia="m1"]').click(); });
  await p.waitForSelector('.panel-materia [data-accion="exportar-materia"]');
  await p.click('.panel-materia [data-accion="exportar-materia"]');
  await p.waitForSelector("#dlgExportar[open]");
}
const estado = p => p.textContent("#exEstado").then(t => t.trim());
const esperarEstado = (p, re) => p.waitForFunction(f => new RegExp(f).test(document.getElementById("exEstado").textContent), re.source, { timeout: 30000 }).then(() => true, () => false);
async function bajar(p, formato) {
  const [d] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.click(`#dlgExportar [data-exportar="${formato}"]`)]);
  const ruta = join(DIR, d.suggestedFilename());
  await d.saveAs(ruta);
  if (CAPTURAS) await copyFile(ruta, join(CAPTURAS, d.suggestedFilename()));   // para abrirlos a mano (Word, LibreOffice…)
  return { nombre: d.suggestedFilename(), ruta, bytes: await readFile(ruta) };
}
const captura = async (p, nombre, opciones = {}) => { if (CAPTURAS) await p.screenshot({ path: join(CAPTURAS, nombre), ...opciones }); };
const NO_VAN = ["secreto del diario", "en la papelera", "de otra materia", "viejo"];

try {
  // ---------- En el navegador de la compu ----------
  const { ctx, p } = await abrir();
  const jpeg = await cargar(p);
  // El texto calculado da el mismo que calcula el editor: el apunte abre con su formato
  await p.waitForSelector('[data-abrir="n1"]', { state: "attached" });   // la lista se pinta un momento después de cargar la copia
  await p.$eval('[data-abrir="n1"]', b => b.click());
  await p.waitForSelector("#editor[open]");
  ok(await p.$eval(".rico", r => !!r.querySelector("b") && r.querySelector("b").textContent === "límite"), "El apunte con formato abre con su formato (el texto que calcula Exportar es el mismo que el del editor)");
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => !document.getElementById("editor").open);

  await exportarMateria(p);
  const resumen = (await p.textContent("#exResumen")).trim();
  ok(/^7 apuntes y tus calificaciones, con 3 fotos y hojas a mano\. La nota de voz se queda en Ucoral/.test(resumen), "La ventana dice qué va: " + resumen);
  ok(await p.isVisible("#exConImagenes") && await p.isChecked("#exImagenes"), "«Con fotos y hojas a mano» viene marcado");
  await captura(p, "exportar-ventana.png");

  // Word
  const word = await bajar(p, "docx");
  ok(word.nombre === "Cálculo diferencial.docx", "El Word se llama como la materia: " + word.nombre);
  ok(await esperarEstado(p, /^Listo: «Cálculo diferencial\.docx» \(\d+ KB\), en tus descargas\.$/), "Dice que quedó en tus descargas: " + await estado(p));
  const zw = abrirZip(word.ruta), d = zw.textos["word/document.xml"];
  const medios = zw.nombres.filter(n => n.startsWith("word/media/"));
  ok(zw.malo === null && zw.xml && medios.join() === "word/media/imagen1.jpeg,word/media/imagen2.jpeg,word/media/imagen3.png", "Word sano, con la foto JPEG, la WebP (pasada a JPEG) y la hoja a mano (pasada a PNG): " + medios.join(", "));
  const original = Buffer.from(jpeg.split(",")[1], "base64");
  ok(zw.bytes["word/media/imagen1.jpeg"].at(-1) === original.length, "La foto JPEG va tal cual, sin perder calidad");
  ok(/<w:b\/><\/w:rPr><w:t xml:space="preserve">límite</.test(d) && d.includes('w:fill="FFF1A8"') && d.includes('<w:color w:val="C0392B"/>') && d.includes('<w:vertAlign w:val="superscript"/>') && d.includes('<w:vertAlign w:val="subscript"/>'),
    "Negritas, resaltado, color, superíndice y subíndice del editor llegan al Word");
  ok(d.includes('<w:pStyle w:val="Heading4"/></w:pPr><w:r><w:t xml:space="preserve">Definición') && d.includes('<w:pStyle w:val="Quote"/></w:pPr><w:r><w:t xml:space="preserve">Una cita') && /<w:jc w:val="center"\/><\/w:pPr><w:r><w:t xml:space="preserve">centrado/.test(d) && /<w:ind w:left="720"\/><\/w:pPr><w:r><w:t xml:space="preserve">con sangría/.test(d),
    "Los títulos, la cita, el centrado y la sangría también");
  ok(/<w:ilvl w:val="1"\/>.{0,120}adentro/.test(d) && d.includes("derivar afuera") && NO_VAN.every(t => !d.includes(t)) && d.includes("Texto nuevo"),
    "Listas anidadas y escritas a mano; nada del Diario, la papelera u otra materia; y si el formato es viejo, va el texto");
  const lectura = await mammoth.convertToHtml({ buffer: word.bytes });
  ok(!lectura.messages.some(m => m.type === "error") && /<h1>Apuntes<\/h1>/.test(lectura.value) && /<h2>Límites<\/h2>/.test(lectura.value) && /<strong>límite<\/strong>/.test(lectura.value)
    && /<ul><li>izquierda<\/li><li>derecha<ul><li>adentro<\/li><\/ul><\/li><\/ul>/.test(lectura.value) && (lectura.value.match(/<img /g) || []).length === 3,
    "Otro lector de Word (mammoth) lo abre: títulos, negritas, listas anidadas y las 3 imágenes");

  // Markdown con fotos: un .zip con el .md y la carpeta imagenes/
  const mdZip = await bajar(p, "md");
  const zm = abrirZip(mdZip.ruta), md = zm.textos["Cálculo diferencial.md"] || "";
  ok(mdZip.nombre === "Cálculo diferencial.zip" && zm.malo === null && zm.nombres.join() === "Cálculo diferencial.md,imagenes/con-fotos-1.jpg,imagenes/con-fotos-2.jpg,imagenes/con-fotos-3.png",
    "Markdown con fotos: un .zip con el .md y sus imágenes: " + zm.nombres.join(", "));
  const faltan = ["# Cálculo diferencial", "##### Definición", "El **límite** de *f* es <mark>clave</mark> y rojo.", "- izquierda\n- derecha\n    - adentro", "1. uno\n2. dos", "x<sup>2</sup> y H<sub>2</sub>O", "> Una cita", "---", "- derivar afuera", "- [x] Repasar", "![Foto 1](imagenes/con-fotos-1.jpg)", "![Hoja a mano 1](imagenes/con-fotos-3.png)"].filter(t => !md.includes(t));
  ok(!faltan.length && NO_VAN.every(t => !md.includes(t)), "El Markdown trae el formato, las listas, las tareas y las imágenes (y nada de lo que no va)" + (faltan.length ? ". Faltan: " + faltan.join(" | ") + "\n" + md : ""));
  await p.uncheck("#exImagenes");
  const mdSolo = await bajar(p, "md");
  const textoMd = mdSolo.bytes.toString("utf8");
  ok(mdSolo.nombre === "Cálculo diferencial.md" && textoMd.startsWith("# Cálculo diferencial") && !textoMd.includes("!["), "Sin fotos, el Markdown es un solo .md");
  await p.check("#exImagenes");

  // PDF: la hoja para imprimir con toda la materia
  await p.click('#dlgExportar [data-exportar="pdf"]');
  await p.waitForFunction(() => window.__impresiones === 1, null, { timeout: 15000 });
  const hojaImp = await p.$eval("#imprimible", c => ({ h1: c.querySelector(".ex-materia h1")?.textContent, h2: [...c.querySelectorAll("h2")].map(h => h.textContent), imgs: c.querySelectorAll("img").length, texto: c.textContent }));
  ok(hojaImp.h1 === "Cálculo diferencial" && hojaImp.h2.join() === "Apuntes,Entregas,Pendientes,Ideas,Calificaciones" && hojaImp.imgs === 3 && NO_VAN.every(t => !hojaImp.texto.includes(t)), "PDF: se abre «Imprimir» con toda la materia en la hoja (secciones e imágenes)");
  ok(/Guardar como PDF/.test(await estado(p)), "Y dice que elijas «Guardar como PDF»");
  await p.emulateMedia({ media: "print" });
  const pdf = await p.pdf({ format: "Letter", printBackground: true });
  ok(pdf.subarray(0, 5).toString() === "%PDF-" && pdf.length > 20000, `El PDF sale (${Math.round(pdf.length / 1024)} KB)`);
  if (CAPTURAS) { await writeFile(join(CAPTURAS, "exportar-materia.pdf"), pdf); await captura(p, "exportar-hoja-pdf.png", { fullPage: true }); }
  await p.emulateMedia({ media: "screen" });
  await ctx.close();

  // ---------- En la app de Android (plugin UcoralArchivos de mentira) ----------
  const app = () => {
    window.__guardados = []; window.__imprimir = []; window.__responder = true;
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { UcoralArchivos: {
      guardar: async o => { window.__guardados.push(o); return { guardado: window.__responder }; },
      imprimir: async o => { window.__imprimir.push(o); }
    } } };
  };
  const a = await abrir({ app });
  await cargar(a.p);
  await exportarMateria(a.p);
  await a.p.click('#dlgExportar [data-exportar="docx"]');
  ok(await esperarEstado(a.p, /^Listo: «Cálculo diferencial\.docx» \(\d+ KB\)\.$/), "En la app, el Word se guarda con «Guardar como» de Android: " + await estado(a.p));
  const guardado = await a.p.evaluate(() => window.__guardados[0]);
  const rutaApp = join(DIR, "desde-la-app.docx");
  await writeFile(rutaApp, Buffer.from(guardado.datos, "base64"));
  ok(guardado.nombre === "Cálculo diferencial.docx" && guardado.tipo === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" && abrirZip(rutaApp).malo === null,
    "Al teléfono le llega el nombre, el tipo y el Word completo");
  await a.p.evaluate(() => { window.__responder = false; });
  await a.p.click('#dlgExportar [data-exportar="md"]');
  ok(await esperarEstado(a.p, /^No se guardó el archivo\.$/), "Si cancelas «Guardar como», lo dice");
  await a.p.click('#dlgExportar [data-exportar="pdf"]');
  await a.p.waitForFunction(() => window.__imprimir.length === 1, null, { timeout: 15000 });
  ok(await a.p.evaluate(() => window.__imprimir[0].nombre === "Cálculo diferencial" && window.__impresiones === 0 && !!document.querySelector("#imprimible .ex-materia h1")),
    "En la app, el PDF usa la ventana de imprimir de Android (no window.print, que ahí no hace nada)");
  // La copia de seguridad también se guarda con el plugin (antes, en la app no se descargaba)
  await a.p.evaluate(() => { window.__responder = true; document.getElementById("dlgExportar").close(); });
  await a.p.click("#btnAjustes");
  await a.p.waitForSelector("#dlgAjustes[open]");
  await a.p.click("#btnExportar");
  await a.p.waitForFunction(() => /Copia lista y revisada/.test(document.getElementById("copiaEstado").textContent), null, { timeout: 20000 });
  const copia = await a.p.evaluate(() => window.__guardados.at(-1));
  const datosCopia = JSON.parse(Buffer.from(copia.datos, "base64").toString("utf8"));
  ok(/^ucoral-copia-\d{4}-\d{2}-\d{2}\.json$/.test(copia.nombre) && datosCopia.verificacion && datosCopia.verificacion.apuntes === 10, "En la app, «Descargar copia» también se guarda con el plugin: " + copia.nombre);
  // Lo demás que se descarga o se imprime también pasa por el plugin: el PDF de un apunte, una nota de voz y una hoja a mano
  await a.p.evaluate(() => document.getElementById("dlgAjustes").close());
  await a.p.waitForSelector('[data-abrir="n10"]', { state: "attached" });
  await a.p.$eval('[data-abrir="n10"]', b => b.click());
  await a.p.waitForSelector('#edAudios [data-audio-bajar="a1"]', { state: "attached" });
  await a.p.evaluate(() => document.getElementById("edPdf").click());
  await a.p.waitForFunction(() => window.__imprimir.length === 2, null, { timeout: 10000 }).catch(() => {});
  ok(await a.p.evaluate(() => window.__imprimir.length === 2 && window.__imprimir[1].nombre === "Con fotos" && window.__impresiones === 0
    && document.querySelector("#imprimible h1")?.textContent === "Con fotos"), "En la app, «Exportar PDF» de un apunte también usa la ventana de imprimir de Android");
  const antes = await a.p.evaluate(() => window.__guardados.length);
  await a.p.evaluate(() => document.querySelector('#edAudios [data-audio-bajar="a1"]').click());
  await a.p.waitForFunction(n => window.__guardados.length > n, antes, { timeout: 10000 }).catch(() => {});
  const audio = await a.p.evaluate(n => window.__guardados[n] || null, antes);
  ok(audio && audio.nombre === "Con fotos - grabación 1.webm" && audio.tipo === "audio/webm"
    && Buffer.from(audio.datos, "base64").equals(Buffer.from(sonido.split(",")[1], "base64")), "En la app, «Descargar» una nota de voz la guarda con el plugin, completa: " + (audio && audio.nombre));
  await a.p.click("#edHojas .ed-hoja-abrir");
  await a.p.waitForSelector("#dlgMano[open]");
  await a.p.evaluate(() => document.getElementById("maSvg").click());
  await a.p.waitForFunction(n => window.__guardados.length > n + 1, antes, { timeout: 10000 }).catch(() => {});
  const svg = await a.p.evaluate(n => window.__guardados[n + 1] || null, antes);
  ok(svg && svg.nombre === "Con fotos.svg" && svg.tipo === "image/svg+xml" && /<svg[\s>]/.test(Buffer.from(svg.datos, "base64").toString("utf8")),
    "En la app, «Descargar SVG» de una hoja a mano la guarda con el plugin: " + (svg && svg.nombre));
  await a.ctx.close();

  // Una app vieja, sin el plugin: avisa en vez de no hacer nada
  const vieja = await abrir({ app: () => { window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; } });
  await cargar(vieja.p);
  await exportarMateria(vieja.p);
  await vieja.p.click('#dlgExportar [data-exportar="docx"]');
  ok(await esperarEstado(vieja.p, /todavía no se pueden guardar archivos/), "En una app sin el plugin, avisa: " + await estado(vieja.p));
  await vieja.ctx.close();

  // ---------- En el celular ----------
  const cel = await abrir({ ancho: 390, alto: 844, movil: true });
  await cargar(cel.p);
  await cel.p.waitForSelector('#filtros [data-materia="m1"]', { state: "attached" });
  await cel.p.evaluate(() => document.querySelector('#filtros [data-materia="m1"]').click());
  await cel.p.waitForSelector('.panel-materia [data-accion="exportar-materia"]');
  const boton = await cel.p.$eval('.panel-materia [data-accion="exportar-materia"]', b => { const r = b.getBoundingClientRect(); return { derecha: r.right, alto: r.height }; });
  ok(boton.derecha <= 390 && boton.alto >= 32, "En el celular, «Exportar» cabe en el panel de la materia");
  await cel.p.click('.panel-materia [data-accion="exportar-materia"]');
  await cel.p.waitForSelector("#dlgExportar[open]");
  const caja = await cel.p.$eval("#dlgExportar", c => ({ ancho: c.getBoundingClientRect().width, sobra: c.scrollWidth - c.clientWidth, botones: [...c.querySelectorAll("[data-exportar]")].map(b => b.getBoundingClientRect().height) }));
  ok(caja.ancho <= 390 && caja.sobra <= 0 && caja.botones.every(h => h >= 44), "La ventana cabe en el celular y los botones son fáciles de tocar");
  await captura(cel.p, "exportar-celular.png");
  await cel.ctx.close();

  ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
} finally {
  await navegador.close();
  web.close();
  await rm(DIR, { recursive: true, force: true });
}
console.log(`\n${total - fallos} de ${total} bien`);
process.exit(fallos ? 1 : 0);
