// Prueba de «Resumir» y de las tarjetas de repaso que sugiere el apunte. Las cuentas se revisan en Node; en el
// navegador se usa una IA de mentira (Summarizer) para ver que la del navegador solo se baja si tocas el botón, que
// lo que escribe se muestra y que, si no hay o falla, queda el resumen hecho en el aparato. También revisa que
// «Tarjeta de repaso» tome la frase que seleccionas en el editor con formato (antes siempre decía que no había).
// Uso: node pruebas/resumen.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oraciones, resumirLocal, sugerirTarjetas, aPuntos } from "../js/resumen.js";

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
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Repite la pregunta hasta que sea cierta (o se acabe el tiempo)
const hasta = async (f, ms = 4000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await f()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };

// ---------- 0. Las cuentas, sin navegador ----------
const CELULA = `La célula
La célula es la unidad básica de la vida. Todos los seres vivos están formados por células.
La mitocondria es el orgánulo que produce la energía de la célula. Por eso se le llama la central de energía.
El núcleo guarda el ADN, que tiene las instrucciones para fabricar proteínas.
Los ribosomas fabrican las proteínas siguiendo las instrucciones del ADN.
Robert Hooke observó las primeras células en 1665 con un microscopio sencillo.
Membrana: capa que rodea la célula y decide qué entra y qué sale.
Hoy es un día importante para el examen.
Las células vegetales tienen pared celular y cloroplastos; las animales no.`;
const DEFINICION = "La célula es la unidad básica de la vida.";
const MITOCONDRIA = "La mitocondria es el orgánulo que produce la energía de la célula.";
const NUCLEO = "El núcleo guarda el ADN, que tiene las instrucciones para fabricar proteínas.";
const RIBOSOMAS = "Los ribosomas fabrican las proteínas siguiendo las instrucciones del ADN.";

ok(igual(oraciones("- Uno dos tres.\n2) Cuatro cinco seis. ¿Siete? ¡Ocho!\n• El valor 3.5 aparece aquí."), ["Uno dos tres.", "Cuatro cinco seis.", "¿Siete?", "¡Ocho!", "El valor 3.5 aparece aquí."]),
  "Separa renglones y oraciones, quita viñetas y números de lista y no corta «3.5»");
ok(igual(resumirLocal(CELULA, { resaltados: ["mitocondria"] }), [DEFINICION, MITOCONDRIA, NUCLEO]),
  "El resumen sin IA toma las frases que más pesan, en el orden del apunte");
ok(!resumirLocal(CELULA).includes("Todos los seres vivos están formados por células."),
  "…y no repite la misma idea (la célula ya salió en la primera frase)");
ok(resumirLocal(CELULA, { resaltados: ["ribosomas"] }).includes(RIBOSOMAS), "Lo que resaltas pesa más y entra al resumen");
ok(resumirLocal(CELULA, { max: 2 }).length === 2 && igual(resumirLocal("Hola. Esto es corto."), []), "Respeta el máximo de puntos y no resume un apunte muy corto");

const sugeridas = sugerirTarjetas(CELULA, { resaltados: ["mitocondria"] });
const ocultos = sugeridas.map(t => t.oculto);
ok(igual(ocultos, ["célula", "mitocondria", "instrucciones", "1665", "Membrana"]),
  "Sugiere tarjetas de lo resaltado, las definiciones, las fechas y las palabras que más repites, en el orden del apunte");
ok(sugeridas.every(t => t.oracion.includes(t.oculto) && t.oracion.split(/\s+/).length - t.oculto.split(/\s+/).length >= 3),
  "Lo que se esconde está en su oración y queda con qué adivinar");
ok(sugeridas.find(t => t.oculto === "mitocondria").por === "resaltado" && sugeridas.find(t => t.oculto === "célula").oracion === DEFINICION
  && sugeridas.find(t => t.oculto === "1665").por === "fecha", "Cada tarjeta dice de dónde salió (resaltado, definición, fecha…)");
ok(!ocultos.some(o => /^(Hoy|células)$/.test(o)), "«Hoy es…» no es una definición y «células» cuenta como «célula» (no la repite)");
ok(!sugerirTarjetas(CELULA, { resaltados: ["mitocondria"], existentes: [{ oculto: "mitocondria" }] }).some(t => t.oculto === "mitocondria"),
  "No vuelve a sugerir una tarjeta que ya tienes");
ok(!sugerirTarjetas(CELULA, { resaltados: ["mitocondria"], existentes: [{ oculto: "orgánulo", oracion: MITOCONDRIA }] }).some(t => t.oracion === MITOCONDRIA),
  "…ni otra de una oración que ya tiene tarjeta");
ok(igual(sugerirTarjetas("Tarea: leer el capítulo 4 para el lunes.\nObjetivo: medir la densidad del agua en clase."), []),
  "Las etiquetas («Tarea:», «Objetivo:») no son respuestas de tarjeta");
{
  const historia = "Independencia\n- El 16 de septiembre de 1810 Miguel Hidalgo dio el Grito de Dolores.\n- Morelos escribió los Sentimientos de la Nación en 1813.";
  const h = sugerirTarjetas(historia, { resaltados: ["Grito de Dolores"] });
  ok(igual(h.map(t => t.oculto), ["Grito de Dolores", "1813"]) && h[0].oracion === "El 16 de septiembre de 1810 Miguel Hidalgo dio el Grito de Dolores.",
    "Lo resaltado puede ser de varias palabras; una tarjeta por oración");
}
ok(sugerirTarjetas(CELULA, { max: 2 }).length === 2, "Respeta el máximo de tarjetas");
ok(igual(aPuntos("* Uno\n\n2. Dos\n- **Tres**\n• Cuatro"), ["Uno", "Dos", "Tres", "Cuatro"]), "Lo que escribe la IA del navegador queda en puntos limpios");

// La IA de mentira del navegador. tipo: "ninguna" (el navegador no trae), "unavailable" (trae, pero no sirve en
// este aparato), "available" (ya está bajada) o "downloadable" (create() la baja; la prueba avisa el avance y cuándo termina).
function iaDeMentira({ tipo, falla = false }) {
  if (tipo === "ninguna") { delete window.Summarizer; return; }
  const ia = window.__ia = { tipo, falla, consultas: [], creadas: [], resumidos: [], destruidas: 0, avance: null, listo: null };
  class Resumidor {
    async summarize(texto) {
      ia.resumidos.push(texto);
      if (ia.falla) throw new Error("La IA falló");
      return "* La célula es la unidad de la vida.\n* La mitocondria produce la energía.\n\n* El ADN guarda las instrucciones.";
    }
    destroy() { ia.destruidas++; }
  }
  window.Summarizer = class {
    static async availability(o) { ia.consultas.push(JSON.parse(JSON.stringify(o))); return ia.tipo; }
    static async create(o) {
      const { monitor, ...resto } = o;
      ia.creadas.push({ ...JSON.parse(JSON.stringify(resto)), activo: !!navigator.userActivation?.isActive, conMonitor: typeof monitor === "function" });
      if (ia.tipo === "unavailable") throw new Error("NotSupportedError");
      if (ia.tipo === "downloadable") {
        const t = new EventTarget();
        if (monitor) monitor(t);
        ia.avance = x => { const e = new Event("downloadprogress"); e.loaded = x; t.dispatchEvent(e); };
        await new Promise(r => { ia.listo = r; });
        ia.tipo = "available";
      }
      return new Resumidor();
    }
  };
}

const navegador = await chromium.launch();
const errores = [];
async function abrir(opciones) {
  const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  await ctx.addInitScript(iaDeMentira, opciones);
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
  return p;
}
const esperarAviso = (p, re, tiempo = 5000) => p.waitForFunction(r => new RegExp(r).test(document.querySelector("#aviso")?.textContent || ""), re.source, { timeout: tiempo }).then(() => true).catch(() => false);
const ia = (p, f) => p.evaluate(f => new Function("ia", "return (" + f + ")(ia)")(window.__ia), f.toString());
const notas = p => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));
const nuevoApunte = async p => { await p.click("#fab"); await p.click('#menuNuevo [data-nuevo="apunte"]'); await p.waitForSelector("#editor[open]"); };
const lista = (p, sel) => p.$$eval(sel, ls => ls.map(l => l.textContent.replace(/\s+/g, " ").trim()));
// Escribe el apunte de la célula en el editor con formato, con «mitocondria» y «ribosomas» en negritas
const RENGLONES = [
  "La célula es la unidad básica de la vida. Todos los seres vivos están formados por células.",
  ["La ", "mitocondria", " es el orgánulo que produce la energía de la célula. Por eso se le llama la central de energía."],
  NUCLEO, ["Los ", "ribosomas", " fabrican las proteínas siguiendo las instrucciones del ADN."],
  "Robert Hooke observó las primeras células en 1665 con un microscopio sencillo.",
  "Membrana: capa que rodea la célula y decide qué entra y qué sale."
];
const TEXTO = RENGLONES.map(r => [].concat(r).join("")).join("\n");
const RESALTADOS = ["mitocondria", "ribosomas"];
const RESUMEN = [DEFINICION, MITOCONDRIA, RIBOSOMAS];   // lo que pusiste en negritas pesa más
async function escribirApunte(p) {
  await p.fill("#edTitulo", "La célula");
  await p.click("#editor .rico");
  for (const [i, r] of RENGLONES.entries()) {
    if (i) await p.keyboard.press("Enter");
    if (typeof r === "string") { await p.keyboard.insertText(r); continue; }
    await p.keyboard.insertText(r[0]);
    await p.keyboard.press("Control+B"); await p.keyboard.insertText(r[1]); await p.keyboard.press("Control+B");
    await p.keyboard.insertText(r[2]);
  }
  await hasta(async () => ((await notas(p)).find(n => n.titulo === "La célula") || {}).cuerpo === TEXTO);
}
// Selecciona una frase en el editor con formato (puede cruzar negritas)
const seleccionar = (p, frase) => p.evaluate(frase => {
  const rico = document.querySelector("#editor .rico"), nodos = [], w = document.createTreeWalker(rico, NodeFilter.SHOW_TEXT);
  let todo = "";
  while (w.nextNode()) { nodos.push([w.currentNode, todo.length]); todo += w.currentNode.nodeValue; }
  const i = todo.indexOf(frase);
  if (i < 0) return false;
  const donde = k => { for (let j = nodos.length - 1; j >= 0; j--) if (nodos[j][1] <= k) return [nodos[j][0], k - nodos[j][1]]; };
  const r = document.createRange();
  r.setStart(...donde(i)); r.setEnd(...donde(i + frase.length));
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  return true;
}, frase);
const sinSeleccion = p => p.evaluate(() => { const r = document.querySelector("#editor .rico"), s = getSelection(); s.removeAllRanges(); const g = document.createRange(); g.selectNodeContents(r); g.collapse(false); s.addRange(g); });
const tarjetas = async p => ((await notas(p)).find(n => n.titulo === "La célula") || {}).tarjetas || [];
const LOCAL = "Son las frases que más pesan en tu apunte: las palabras que más repites y lo que resaltaste. Se eligieron en tu aparato.";
const DE_IA = "Lo escribió la IA de tu navegador, dentro de tu aparato. Revísalo: puede equivocarse.";
const PUNTOS_IA = ["La célula es la unidad de la vida.", "La mitocondria produce la energía.", "El ADN guarda las instrucciones."];

// ---------- 1. Sin IA en el navegador: tarjetas y resumen hechos en el aparato ----------
{
  const p = await abrir({ tipo: "unavailable" });
  await nuevoApunte(p);
  await escribirApunte(p);
  ok((await ia(p, x => x.consultas.length)) === 0, "Abrir la app y escribir no le pregunta nada a la IA del navegador");

  // Tarjeta de repaso con la frase que seleccionas (antes, en el editor con formato, siempre decía que no había frase)
  await seleccionar(p, "orgánulo");
  await p.click("#edTarjeta");
  ok(await esperarAviso(p, /^Tarjeta creada\. Aparecerá en Hoy para repasar\.$/), "«Tarjeta de repaso» toma la palabra que seleccionas en el editor");
  await hasta(async () => (await tarjetas(p)).length === 1);
  let t = await tarjetas(p);
  ok(t.length === 1 && t[0].oculto === "orgánulo" && t[0].oracion === MITOCONDRIA, "…y guarda la tarjeta con su oración completa");
  await seleccionar(p, "mitocondria es el orgánulo");
  await p.click("#edTarjeta");
  await hasta(async () => (await tarjetas(p)).length === 2);
  t = await tarjetas(p);
  ok(t[1] && t[1].oculto === "mitocondria es el orgánulo" && t[1].oracion === MITOCONDRIA, "La frase puede cruzar unas negritas");
  await seleccionar(p, "ADN");
  await p.click("#edTarjeta");
  await hasta(async () => (await tarjetas(p)).length === 3);
  t = await tarjetas(p);
  ok(t[2] && t[2].oculto === "ADN" && t[2].oracion === NUCLEO, "También en un renglón de más abajo (cuenta bien los renglones de antes)");
  await seleccionar(p, "orgánulo");
  await p.click("#edTarjeta");
  ok(await esperarAviso(p, /^Ya hay una tarjeta con esa frase\.$/) && (await tarjetas(p)).length === 3, "No repite una tarjeta que ya tienes");

  // Sin frase seleccionada, sugiere tarjetas de todo el apunte
  await sinSeleccion(p);
  await p.click("#edTarjeta");
  ok(await p.waitForSelector("#dlgTarjetas[open]", { timeout: 3000 }).then(() => true).catch(() => false), "Sin frase seleccionada, «Tarjeta de repaso» sugiere tarjetas de todo el apunte");
  const esperadas = sugerirTarjetas(TEXTO, { resaltados: RESALTADOS, existentes: t });
  const marcadas = await lista(p, "#dtLista mark");
  ok(igual(marcadas, ["célula", "ribosomas", "1665", "Membrana"]) && igual(marcadas, esperadas.map(x => x.oculto)),
    "Muestra lo que se escondería en cada una (con lo que pusiste en negritas), sin las oraciones que ya tienen tarjeta");
  ok((await p.$$eval("#dtLista input", cs => cs.every(c => c.checked))) && (await p.textContent("#dtAgregar")) === `Agregar ${esperadas.length} tarjetas`,
    "Todas vienen elegidas y el botón dice cuántas se agregan");
  await p.locator("#dtLista li", { hasText: "1665" }).locator("input").uncheck();
  ok((await p.textContent("#dtAgregar")) === `Agregar ${esperadas.length - 1} tarjetas`, "Al quitar una, el botón cuenta una menos");
  await p.click("#dtAgregar");
  ok(await esperarAviso(p, new RegExp(`^Agregué ${esperadas.length - 1} tarjetas\\. Aparecerán en Hoy para repasar\\.$`)) && !(await p.locator("#dlgTarjetas").evaluate(d => d.open)),
    "Agrega las elegidas y lo dice");
  await hasta(async () => (await tarjetas(p)).length === 3 + esperadas.length - 1);
  t = await tarjetas(p);
  const nuevas = t.slice(3);
  ok(nuevas.length === esperadas.length - 1 && !nuevas.some(x => x.oculto === "1665") && nuevas.every(x => x.ef === 2.5 && x.n === 0 && x.due <= Date.now() && x.id && x.oracion.includes(x.oculto)),
    "Se guardan como tarjetas nuevas, listas para repasar hoy (sin la que quitaste)");
  await p.click("#edTarjeta");
  await p.waitForSelector("#dlgTarjetas[open]", { timeout: 3000 }).catch(() => {});
  ok(igual(await lista(p, "#dtLista mark"), ["1665"]), "La siguiente vez solo sugiere la que no agregaste");
  await p.click("#dlgTarjetas [data-cerrar]");

  // Resumen hecho en el aparato
  await p.click("#edResumir");
  await p.waitForSelector("#dlgResumen[open]", { timeout: 3000 }).catch(() => {});
  ok(igual(await lista(p, "#dsLista li"), RESUMEN), "«Resumir» muestra las frases que más pesan del apunte (con lo que pusiste en negritas)");
  await hasta(async () => (await ia(p, x => x.consultas.length)) === 1);
  ok((await p.locator("#dsIA").isHidden()) && (await p.textContent("#dsNota")) === LOCAL && (await ia(p, x => x.creadas.length)) === 0,
    "Si la IA del navegador no sirve en este aparato, no la ofrece y dice que el resumen se hizo en tu aparato");
  const consulta = await ia(p, x => x.consultas[0]);
  ok(consulta && consulta.type === "key-points" && consulta.outputLanguage === "es" && igual(consulta.expectedInputLanguages, ["es"]),
    "Solo al tocar «Resumir» pregunta si hay IA, para resumir en puntos y en español");
  await p.click("#dsCopiar");
  ok(await esperarAviso(p, /^Copié el resumen\.$/) && (await p.evaluate(() => navigator.clipboard.readText())) === RESUMEN.map(x => "• " + x).join("\n"),
    "«Copiar» lo deja en el portapapeles con viñetas");
  await p.click("#dsAgregar");
  ok(await esperarAviso(p, /^Agregué el resumen al final del apunte\.$/), "«Agregar al apunte» lo pone al final");
  const final = await p.evaluate(() => { const r = document.querySelector("#editor .rico"), h = r.querySelector("h3:last-of-type"), ul = r.lastElementChild; return { h: h && h.textContent, siguiente: h && h.nextElementSibling === ul, items: ul && ul.nodeName === "UL" ? [...ul.children].map(li => li.textContent) : [] }; });
  ok(final.h === "Resumen" && final.siguiente && igual(final.items, RESUMEN), "…con un subtítulo «Resumen» y una lista con viñetas");
  const conResumen = TEXTO + "\nResumen\n" + RESUMEN.join("\n");
  await hasta(async () => ((await notas(p)).find(n => n.titulo === "La célula") || {}).cuerpo === conResumen);
  const n = (await notas(p)).find(x => x.titulo === "La célula");
  ok(n && n.cuerpo === conResumen && /<h3>Resumen<\/h3><ul><li>/.test(n.formato || "") && /<b>mitocondria<\/b>/.test(n.formato || "") && /<b>ribosomas<\/b>/.test(n.formato || ""), "Se guarda con su formato y sin perder las negritas");

  // Un apunte muy corto
  await p.click("#edCerrar");
  await nuevoApunte(p);
  await p.click("#editor .rico");
  await p.keyboard.insertText("Hola. Nada más.");
  await p.click("#edResumir");
  ok(await esperarAviso(p, /^Este apunte es muy corto para resumirlo: hacen falta al menos tres frases\.$/) && !(await p.locator("#dlgResumen").evaluate(d => d.open)),
    "Un apunte muy corto no se resume y lo dice");
  await p.click("#edTarjeta");
  ok(await esperarAviso(p, /^No encontré frases para tarjetas\. Selecciona una frase del texto y toca «Tarjeta de repaso»\.$/), "Si no hay frases para tarjetas, explica cómo hacer una");
  await p.click("#edCerrar");

  // Las tarjetas aparecen para repasar en Hoy, aunque no tengas horario ni entregas
  const cuantas = 3 + esperadas.length - 1;
  const repasar = p.locator("#lista [data-repasar]");
  ok(await repasar.textContent().then(x => x.trim() === `Repasar ${cuantas} tarjetas`).catch(() => false), "En Hoy aparecen todas para repasar (aunque no tengas horario ni entregas)");
  await repasar.click();
  await p.waitForSelector("#dlgRepaso[open]", { timeout: 3000 }).catch(() => {});
  ok((await p.textContent("#drProgreso")) === `1 de ${cuantas}` && /\[…\]/.test(await p.textContent("#drFrente")), "…y se repasan con el hueco en su lugar");
  await p.context().close();
}

// ---------- 2. Con la IA del navegador ya bajada ----------
{
  const p = await abrir({ tipo: "available" });
  await nuevoApunte(p);
  await escribirApunte(p);
  ok((await ia(p, x => x.consultas.length + x.creadas.length)) === 0, "Con IA en el navegador, tampoco se usa hasta que tocas «Resumir»");
  await p.click("#edResumir");
  ok(await hasta(async () => igual(await lista(p, "#dsLista li"), PUNTOS_IA)), "Si el navegador ya tiene su IA, el resumen lo escribe ella");
  ok((await p.textContent("#dsNota")) === DE_IA && (await p.locator("#dsIA").isHidden()), "…y dice que fue la IA de tu navegador, dentro de tu aparato, y que lo revises");
  const c = await ia(p, x => ({ creada: x.creadas[0], resumido: x.resumidos[0], destruidas: x.destruidas }));
  ok(c.creada && c.creada.type === "key-points" && c.creada.format === "plain-text" && c.creada.length === "short" && c.creada.outputLanguage === "es"
    && /Apuntes de clase/.test(c.creada.sharedContext || "") && c.resumido === TEXTO && c.destruidas === 1,
    "Le pide puntos clave en español sobre el texto del apunte y luego la cierra");
  await p.click("#dsAgregar");
  await hasta(async () => ((await notas(p)).find(n => n.titulo === "La célula") || {}).cuerpo === TEXTO + "\nResumen\n" + PUNTOS_IA.join("\n"));
  ok(((await notas(p)).find(n => n.titulo === "La célula") || {}).cuerpo === TEXTO + "\nResumen\n" + PUNTOS_IA.join("\n"), "Lo que escribió la IA también se puede agregar al apunte");
  await p.context().close();
}

// ---------- 3. La IA del navegador se baja solo si tocas el botón ----------
{
  const p = await abrir({ tipo: "downloadable" });
  await nuevoApunte(p);
  await escribirApunte(p);
  await p.click("#edResumir");
  await p.waitForSelector("#dlgResumen[open]", { timeout: 3000 }).catch(() => {});
  await hasta(async () => p.locator("#dsIA").isVisible());
  ok(igual(await lista(p, "#dsLista li"), RESUMEN) && (await ia(p, x => x.creadas.length)) === 0,
    "Si la IA se puede bajar, primero muestra el resumen hecho en tu aparato y no baja nada");
  ok((await p.locator("#dsConIA").isVisible()) && /varios GB/.test(await p.textContent("#dsNota")), "…y ofrece «Resumir con la IA de tu navegador», avisando que la primera vez se baja (varios GB)");
  await p.click("#dsConIA");
  await hasta(async () => (await ia(p, x => !!x.avance)));
  const creada = await ia(p, x => x.creadas[0]);
  ok(creada && creada.activo && creada.conMonitor && (await p.locator("#dsConIA").isDisabled()), "Al tocarlo la empieza a bajar (justo después de tu toque) y el botón espera");
  await ia(p, x => x.avance(0.42));
  ok(await hasta(async () => (await p.textContent("#dsNota")) === "Bajando la IA de tu navegador… 42 %"), "Muestra cuánto lleva");
  await ia(p, x => x.listo());
  ok(await hasta(async () => igual(await lista(p, "#dsLista li"), PUNTOS_IA)) && (await p.textContent("#dsNota")) === DE_IA && (await p.locator("#dsIA").isHidden()),
    "Cuando termina, el resumen lo escribe la IA");
  await p.context().close();
}

// ---------- 4. Si la IA falla, queda el resumen hecho en el aparato ----------
{
  const p = await abrir({ tipo: "available", falla: true });
  await nuevoApunte(p);
  await escribirApunte(p);
  await p.click("#edResumir");
  ok(await hasta(async () => /^La IA de tu navegador no pudo resumirlo esta vez\./.test(await p.textContent("#dsNota"))), "Si la IA del navegador falla, lo dice");
  ok(igual(await lista(p, "#dsLista li"), RESUMEN), "…y deja el resumen hecho en tu aparato");
  await p.context().close();
}

// ---------- 5. Un navegador sin IA ----------
{
  const p = await abrir({ tipo: "ninguna" });
  await nuevoApunte(p);
  await escribirApunte(p);
  await p.click("#edResumir");
  await p.waitForSelector("#dlgResumen[open]", { timeout: 3000 }).catch(() => {});
  ok(igual(await lista(p, "#dsLista li"), RESUMEN) && (await p.locator("#dsIA").isHidden()) && (await p.textContent("#dsNota")) === LOCAL,
    "Sin IA en el navegador, «Resumir» funciona igual, hecho en tu aparato");
  await p.context().close();
}

ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
servidor.close();
console.log(`\n${total - fallos} de ${total} bien`);
process.exit(fallos ? 1 : 0);
