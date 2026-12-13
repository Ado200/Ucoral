// Materias en equipo: compartir una materia con tus compañeros, cifrada de punta a punta.
// 1. En Node: qué se comparte y qué no, cuándo dos versiones son iguales y qué hace cada vuelta (bajar, subir, borrar).
// 2. En navegadores de verdad (Chromium), con el Worker de verdad y un KV en memoria: Ana comparte «Cálculo»,
//    Beto entra con el enlace y Carla pegándolo en Ajustes. Editan, chocan, borran, salen y Ana deja de compartir.
// Uso: node pruebas/equipo.mjs   (CAPTURAS=carpeta para guardar capturas de la ventana de equipo)
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../servidor/compartir-worker.js";
import { compartidoDe, huellaNota, materiaDe, planear, deOtro, leerInvitacion, nombreFoto } from "../js/equipo.js";
import { createHash } from "node:crypto";
import { normalizar, limpiarMateria } from "../js/datos.js";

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
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const DIA = 864e5;

// ---------- 1. Sin navegador ----------
{
  const base = normalizar({ id: "n1", tipo: "entrega", titulo: "Tarea 5", cuerpo: "Ejercicios 1 al 10", materia: "cal", fecha: Date.now() + 5 * DIA,
    items: [{ id: "i1", texto: "Leer el capítulo 2", hecho: false }], etiquetas: ["parcial"], fotos: [FOTO], creada: 1, editada: 1 });
  const mia = { ...base, avance: "entregada", recordar: 123, antes: 60, fijada: true, audios: [{ id: "a1", creada: 1, dur: 3, marcas: [] }],
    tarjetas: [{ id: "t1", oculto: "límite", oracion: "Un límite…", creada: 1, ef: 2.5, n: 0, iv: 0, due: 1 }],
    subrayados: [{ id: "s1", texto: "x", pagina: 1 }], compartido: { id: "c1", token: "SECRETO", llave: "LLAVE" } };
  const c = compartidoDe(mia);
  ok(igual(Object.keys(c).sort(), ["borrada", "clase", "creada", "cuerpo", "etiquetas", "fecha", "formato", "fotos", "hojas", "items", "repetir", "tipo", "titulo"]),
    "Del apunte se comparte el contenido: título, texto, pendientes, fotos, hojas, etiquetas, fecha, tipo de entrega y si está en la papelera");
  ok(!JSON.stringify(c).includes("SECRETO") && !("avance" in c) && !("fijada" in c) && !("tarjetas" in c) && !("audios" in c) && !("recordar" in c),
    "No se comparte si ya entregaste, si la fijaste, tus tarjetas, notas de voz, recordatorios ni tus enlaces de solo lectura");
  ok(await huellaNota(base) === await huellaNota(normalizar(mia)), "Lo personal no cambia la huella: el apunte se ve igual para el equipo");
  const sinFecha = { ...base, items: [{ id: "i1", texto: "Leer el capítulo 2", hecho: false }] };
  ok(await huellaNota(sinFecha) === await huellaNota(base), "Un pendiente recién escrito y uno guardado dan la misma huella (misma forma siempre)");
  ok(await huellaNota({ ...base, titulo: "Tarea 6" }) !== await huellaNota(base), "Cambiar el título cambia la huella");
  const m = { id: "cal", nombre: "Cálculo", color: "coral", profesor: "Dra. Ruiz", clases: [{ id: "c1", dia: 1, inicio: "09:00", fin: "10:30", salon: "A-204" }], calificaciones: [{ id: "k", nombre: "Parcial", valor: 9, peso: 30 }], meta: 9 };
  ok(igual(Object.keys(materiaDe(m)), ["nombre", "profesor", "clases"]), "De la materia se comparten nombre, profesor y horario (no tus calificaciones, tu meta ni tu color)");

  const raro = deOtro({ titulo: "Hola", tipo: "diario", recordar: 5, fijada: true, avance: "entregada", equipo: { e: "otro" }, compartido: { token: "t" },
    tarjetas: [{ oculto: "a", oracion: "a b" }], fotos: ["javascript:alert(1)", FOTO] }, "id1", "cal");
  ok(raro.tipo === "apunte" && !raro.recordar && !raro.fijada && raro.avance === "pendiente" && !raro.equipo && !raro.compartido && !raro.tarjetas.length && igual(raro.fotos, [FOTO]) && raro.materia === "cal" && raro.id === "id1",
    "De lo que llega de otro aparato solo se toma lo compartido (y nada de diario, recordatorios, tarjetas ni fotos raras)");
  ok(deOtro({ tipo: "entrega", titulo: "T", fecha: Date.now() + 3 * DIA }, "e1", "cal").antes === 1440 && deOtro({ tipo: "entrega", titulo: "T", fecha: Date.now() + 3600e3 }, "e2", "cal").antes === null,
    "Una entrega que llega trae «1 día antes», si todavía falta más de un día");

  const inv = leerInvitacion(`https://ado200.github.io/Ucoral/#equipo=ABCDEFGHIJKLmnop.${"k".repeat(43)}.${"t".repeat(43)}`);
  ok(inv && inv.id === "ABCDEFGHIJKLmnop" && inv.llave === "k".repeat(43) && inv.token === "t".repeat(43), "Lee el enlace de invitación (id, llave y token)");
  ok(leerInvitacion("https://x/#equipo=corto.k.t") === null && leerInvitacion("hola") === null && leerInvitacion("") === null, "Y no confunde otra cosa con una invitación");
  const eq = { id: "ABCDEFGHIJKL", llave: "k".repeat(43), token: "t".repeat(43), v: "v1", h: "a".repeat(64), desde: 1 };
  ok(igual(limpiarMateria({ ...m, equipo: eq }).equipo, eq) && limpiarMateria({ ...m, equipo: { id: "mal" } }).equipo === undefined,
    "La materia guarda su equipo (y descarta uno mal hecho)");

  // Qué hace cada vuelta
  const nota = (id, extra = {}) => normalizar({ id, tipo: "apunte", titulo: id, cuerpo: "texto de " + id, materia: "cal", creada: 1, editada: 1, ...extra });
  const ligar = async (n, v, cambiar) => { n.equipo = { e: "EQ", v, h: await huellaNota(n) }; if (cambiar) { n.cuerpo += " (cambio)"; n.editada = 2; } return n; };
  const notas = [
    await ligar(nota("igual"), "v1"), await ligar(nota("de-otro"), "v1"), await ligar(nota("los-dos"), "v1", true),
    await ligar(nota("borrada-alla"), "v1"), await ligar(nota("borrada-y-cambiada"), "v1", true),
    await ligar(nota("sacada", { materia: "otra" }), "v1"), await ligar(nota("cambiada"), "v1", true), await ligar(nota("perdida"), "v1"),
    await ligar(nota("subida"), "v1"), await ligar(nota("abierta"), "v1", true),
    nota("nueva"), nota("vieja", { borrada: 5 }), nota("vacia", { titulo: "", cuerpo: "" }), nota("diario", { tipo: "diario" }), nota("ajena", { materia: "otra" })
  ];
  const huellas = new Map(await Promise.all(notas.map(async n => [n.id, await huellaNota(n)])));
  const cambios = {
    materia: ["m1", 10, 0], igual: ["v1", 10, 0], "de-otro": ["v2", 20, 0], "los-dos": ["v2", 20, 0], "borrada-alla": ["x1", 30, 1],
    "borrada-y-cambiada": ["x2", 30, 1], sacada: ["v1", 10, 0], cambiada: ["v1", 10, 0], abierta: ["v2", 20, 0],
    "llego": ["v1", 40, 0], "la-borre": ["v1", 40, 0], "la-borre-antes": ["v1", 40, 0], "la-borre-con-reloj": ["v1", 400, 0], "ya-no-esta": ["x3", 50, 1]
  };
  const bajas = { "la-borre": 50, "la-borre-antes": 10, "la-borre-con-reloj": 390 };   // con el reloj del servidor 20 ms adelantado
  const plan = planear({ equipo: "EQ", materia: "cal", notas, cambios, bajas, abierta: "abierta", huellas, desfase: 20, mio: { subida: ["v1", 5, 0] } });
  ok(igual(plan.bajar, [{ id: "de-otro", v: "v2", conflicto: false }, { id: "los-dos", v: "v2", conflicto: true }, { id: "llego", v: "v1", nueva: true }, { id: "la-borre-antes", v: "v1", nueva: true }]),
    "Baja lo que cambió otro (y marca choque si tú también lo cambiaste), lo nuevo, y lo que alguien editó después de que lo borraste");
  ok(igual(plan.desligar, [{ id: "borrada-alla", papelera: true }, { id: "sacada", papelera: false }]),
    "Lo que otro borró para siempre se va a tu papelera; lo que sacaste de la materia deja el equipo");
  ok(igual(plan.tumbas.sort(), ["la-borre", "la-borre-con-reloj", "sacada"]), "Avisa al equipo lo que borraste para siempre o sacaste de la materia (con la hora del servidor)");
  ok(igual(plan.subir.sort(), ["borrada-y-cambiada", "cambiada", "nueva", "perdida"]),
    "Sube lo nuevo, lo cambiado, lo que se perdió en el servidor y lo que alguien borró pero tú cambiaste (no lo viejo de la papelera, lo vacío ni el diario)");
  ok(!plan.bajar.some(b => b.id === "abierta") && !plan.subir.includes("abierta") && !plan.subir.includes("subida") && !plan.bajar.some(b => b.id === "igual"),
    "No toca el apunte que tienes abierto si otro lo cambió, ni vuelve a subir lo que ya subió este aparato");
}

// ---------- 2. En el navegador ----------
// Tu servidor de Cloudflare, de mentira: el Worker de verdad con un KV en memoria
const KV = new Map();
const env = { NOTAS: {
  get: async (k, tipo) => KV.has(k) ? (tipo === "json" ? JSON.parse(KV.get(k)) : KV.get(k)) : null,
  put: async (k, v) => { KV.set(k, v); },
  delete: async k => { KV.delete(k); },
  list: async ({ prefix = "", limit = 1000 } = {}) => { const todas = [...KV.keys()].filter(k => k.startsWith(prefix)).sort(); return { keys: todas.slice(0, limit).map(name => ({ name })), list_complete: todas.length <= limit }; }
} };
const SERVIDOR = "https://servidor.prueba";
const registro = [];            // lo que pidió cada quien al servidor
const sinInternet = new Set();  // quién está sin conexión
let servidorViejo = false;      // un Worker que todavía no tiene la parte de equipos

const navegador = await chromium.launch();
async function abrir(quien, { hash = "", copia = null, telefono = false, oscuro = false, conServidor = true } = {}) {
  const ctx = await navegador.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1200, height: 900 }, ...(telefono ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce", colorScheme: oscuro ? "dark" : "light"
  });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(APP).origin });
  await ctx.route("**/js/config.js", async r => {
    const texto = (await readFile(join(RAIZ, "js/config.js"), "utf8")).replace(/SERVIDOR_COMPARTIR = ""/, `SERVIDOR_COMPARTIR = "${conServidor ? SERVIDOR : ""}"`);
    await r.fulfill({ status: 200, contentType: "text/javascript", body: texto });
  });
  await ctx.route(SERVIDOR + "/**", async r => {
    const q = r.request(), url = new URL(q.url());
    if (sinInternet.has(quien)) return r.abort("internetdisconnected");
    if (servidorViejo && url.pathname.startsWith("/e") && q.method() !== "OPTIONS")
      return r.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: '{"error":"no existe"}' });
    const resp = await worker.fetch(new Request(q.url(), { method: q.method(), headers: q.headers(), body: ["GET", "HEAD"].includes(q.method()) ? undefined : q.postData() }), env);
    if (q.method() !== "OPTIONS") registro.push({ quien, metodo: q.method(), ruta: url.pathname, status: resp.status });
    await r.fulfill({ status: resp.status, headers: Object.fromEntries(resp.headers), body: resp.status === 204 ? undefined : await resp.text() });
  });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP + hash);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  if (copia) await importar(p, copia);
  return { quien, ctx, p, errores };
}
async function importar(p, copia) {
  await p.evaluate(() => { document.getElementById("avisoTexto").textContent = ""; });
  await p.setInputFiles("#archivoImportar", { name: "copia.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "ucoral", version: 1, ...copia })) });
  await p.waitForFunction(() => (document.getElementById("avisoTexto").textContent || "").startsWith("Listo"));
}
// Una vuelta completa que empezó después de este momento (como al volver a tener internet)
async function sincronizar(u) {
  const desde = await u.p.evaluate(() => { const t = Date.now(); window.dispatchEvent(new Event("online")); return t; });
  await u.p.waitForFunction(t => Number(document.documentElement.dataset.equipoRevisado || 0) >= t, desde, { timeout: 20000 });
}
const notasDe = u => u.p.evaluate(() => window.Ucoral.estado.notas.map(n => JSON.parse(JSON.stringify(n))));
const materiasDe = u => u.p.evaluate(() => [...window.Ucoral.estado.materias.values()].map(m => JSON.parse(JSON.stringify(m))));
const porTitulo = (ns, t) => ns.find(n => n.titulo === t);
const textoAviso = u => u.p.$eval("#avisoTexto", e => e.textContent || "");
const esperar = ms => new Promise(r => setTimeout(r, ms));
const esperarAviso = (u, re, ms = 8000) => u.p.waitForFunction(r => new RegExp(r).test(document.getElementById("avisoTexto")?.textContent || ""), re.source, { timeout: ms }).then(() => true).catch(() => false);
// Elige la materia (si ya estaba elegida, tocarla otra vez la quitaría)
const elegirMateria = (u, id) => u.p.evaluate(id => { if (window.Ucoral.estado.materia !== id) document.querySelector(`#filtros [data-materia="${id}"]`).click(); }, id);
async function abrirEquipo(u) {
  await u.p.click('.panel-materia [data-accion="equipo-materia"]');
  await u.p.waitForSelector("#dlgEquipo[open]");
}
const cerrarDialogo = u => u.p.$eval("#dlgEquipo", d => d.close());
const textoDialogo = u => u.p.$eval("#deqCuerpo", e => e.innerText);
async function editar(u, id, titulo) {
  await u.p.$eval(`[data-abrir="${id}"]`, b => b.click());
  await u.p.waitForSelector("#editor[open]");
  await u.p.fill("#edTitulo", titulo);
  await u.p.click("#edCerrar");
  await u.p.waitForFunction(() => !document.getElementById("editor").open);
}
const confirmarSi = async u => { await u.p.waitForSelector("#dlgConfirmar[open]"); await u.p.click("#dcSi"); };
const captura = async (u, nombre) => { if (CAPTURAS) await u.p.screenshot({ path: join(CAPTURAS, nombre) }); };
const delEquipo = id => [...KV.entries()].filter(([k]) => k === "equipo:" + id || k.startsWith(`equipo:${id}:`));

const copiaAna = {
  materias: [
    { id: "cal", nombre: "Cálculo", color: "coral", profesor: "Dra. Ruiz", clases: [{ id: "c1", dia: 1, inicio: "09:00", fin: "10:30", salon: "A-204" }],
      calificaciones: [{ id: "k1", nombre: "Parcial 1", valor: 9, peso: 30 }], meta: 9, creada: 1, editada: 1 },
    { id: "per", nombre: "Personal", color: "lila", creada: 1, editada: 1 }
  ],
  notas: [
    { id: "clase1", tipo: "apunte", titulo: "Clase 1: límites", cuerpo: "Un límite describe a qué se acerca una función.", materia: "cal", fotos: [FOTO], fijada: true, creada: 10, editada: 10 },
    { id: "tarea5", tipo: "entrega", titulo: "Tarea 5", cuerpo: "Ejercicios 1 al 10", materia: "cal", fecha: Date.now() + 5 * DIA, antes: 60, items: [{ id: "i1", texto: "Leer el capítulo 2", hecho: false }],
      tarjetas: [{ id: "t1", oculto: "límite", oracion: "Un límite describe…", creada: 1, ef: 2.5, n: 0, iv: 0, due: 1 }], creada: 11, editada: 11 },
    { id: "idea", tipo: "idea", titulo: "Mi idea", cuerpo: "Solo para mí", materia: "per", creada: 12, editada: 12 },
    { id: "vieja", tipo: "apunte", titulo: "Borrador viejo", cuerpo: "ya no", materia: "cal", borrada: Date.now() - DIA, creada: 13, editada: 13 }
  ]
};

const ana = await abrir("ana", { copia: copiaAna, telefono: true });
await elegirMateria(ana, "cal");
ok(await ana.p.$eval('.panel-materia [data-accion="equipo-materia"]', b => b.textContent.trim()) === "Compartir", "En el panel de la materia está «Compartir»");
await abrirEquipo(ana);
let texto = await textoDialogo(ana);
ok(/Se comparte/.test(texto) && /Sigue siendo solo tuyo/.test(texto) && await ana.p.$('[data-equipo="crear"]'), "La ventana explica qué se comparte y qué sigue siendo tuyo antes de compartir");
await captura(ana, "equipo-compartir.png");
await ana.p.click('[data-equipo="crear"]');
await ana.p.waitForSelector("#dlgEquipo .eq-enlace", { timeout: 15000 });
const enlace = await ana.p.$eval("#dlgEquipo .eq-enlace", i => i.value);
const inv = leerInvitacion(enlace);
ok(inv && enlace.startsWith(APP + "#equipo="), "Compartir da un enlace de invitación de la app, con la llave después del #");
await captura(ana, "equipo-enlace.png");
const guardado = delEquipo(inv.id).map(([k, v]) => k + " " + v).join("\n");
ok(!/Cálculo|límite|Tarea 5|Ejercicios|Ruiz|A-204|Mi idea|Borrador/.test(guardado), "En el servidor no hay nada legible: ni la materia, ni los títulos, ni el texto");
ok(!guardado.includes(inv.llave) && !guardado.includes(inv.token), "Ni la llave ni el token del enlace llegan al servidor");
const versiones = delEquipo(inv.id).filter(([k]) => k.includes(":n:"));
ok(versiones.length === 3, "Se subieron la materia y sus 2 apuntes: no lo de otra materia ni lo viejo de la papelera");
ok(delEquipo(inv.id).filter(([k]) => k.includes(":f:")).length === 1 && versiones.every(([, v]) => v.length < 3000), "La foto se sube aparte, una vez (los apuntes no la llevan dentro)");
const llaveFoto = delEquipo(inv.id).find(([k]) => k.includes(":f:"))[0];
ok(llaveFoto.endsWith(":f:" + await nombreFoto(inv.llave, FOTO)) && !llaveFoto.includes(createHash("sha256").update(FOTO).digest("hex")),
  "El nombre de la foto en el servidor depende de la llave del equipo: quien tenga la misma foto no puede saber que está ahí");
await ana.p.click('#deqCuerpo [data-equipo="copiar"]');
ok(await ana.p.evaluate(() => navigator.clipboard.readText()) === enlace, "«Copiar enlace» lo copia");
await cerrarDialogo(ana);
ok(await ana.p.$eval(".panel-materia", e => /En equipo/.test(e.textContent) && /Equipo/.test(e.querySelector('[data-accion="equipo-materia"]').textContent)),
  "La materia dice «En equipo»");
await captura(ana, "equipo-materia.png");

// Beto abre el enlace
const beto = await abrir("beto", { hash: "#" + enlace.split("#")[1], telefono: true, oscuro: true });
await beto.p.waitForSelector('#dlgEquipo[open] [data-equipo="unirme"]', { timeout: 15000 });
texto = await textoDialogo(beto);
ok(/Cálculo/.test(texto) && /Dra\. Ruiz/.test(texto) && /2 apuntes/.test(texto), "Al abrir el enlace ve qué materia es, su profesora y cuántos apuntes tiene");
ok(await beto.p.evaluate(() => location.hash === ""), "El enlace se quita de la barra de direcciones");
await captura(beto, "equipo-invitacion-oscuro.png");
await beto.p.click('[data-equipo="unirme"]');
await beto.p.waitForFunction(() => window.Ucoral.estado.notas.some(n => n.titulo === "Tarea 5"), null, { timeout: 15000 });
let bn = await notasDe(beto), bm = (await materiasDe(beto)).find(m => m.equipo);
let b1 = bn.find(n => n.id === "clase1"), b5 = bn.find(n => n.id === "tarea5");
ok(bm && bm.nombre === "Cálculo" && bm.profesor === "Dra. Ruiz" && bm.clases[0].salon === "A-204" && bm.color === "coral" && !bm.calificaciones.length && bm.meta === null,
  "A Beto le llega la materia con su horario y profesora, sin las calificaciones ni la meta de Ana");
ok(b1 && b1.materia === bm.id && igual(b1.fotos, [FOTO]) && b1.fijada === false && b1.equipo, "Y el apunte con su foto (sin lo fijado de Ana)");
ok(b5 && b5.fecha === copiaAna.notas[1].fecha && b5.avance === "pendiente" && b5.antes === 1440 && !b5.tarjetas.length && b5.items[0].texto === "Leer el capítulo 2",
  "Y la entrega con su fecha y pendientes, con su propio recordatorio y sin las tarjetas de Ana");
ok(!bn.some(n => n.titulo === "Mi idea" || n.titulo === "Borrador viejo"), "No le llega nada de otras materias ni de la papelera de Ana");
await beto.p.waitForFunction(() => window.Ucoral.estado.materia && /En equipo/.test(document.querySelector(".panel-materia")?.textContent || ""));
ok(true, "Beto queda en la materia, que dice «En equipo»");

// Beto cambia el texto del apunte con foto
let fotosSubidas = registro.filter(x => x.metodo === "PUT" && x.ruta.includes("/f/")).length;
let antes = registro.length;
await editar(beto, "clase1", "Clase 1: límites (con el ejemplo de Beto)");
await sincronizar(beto);
const pedidosBeto = registro.slice(antes).filter(x => x.quien === "beto" && x.metodo === "PUT").map(x => x.ruta.split("/")[3]);
ok(igual(pedidosBeto.sort(), ["a", "n"]), "Un cambio sube una versión y la lista de cambios de Beto: nada más");
ok(registro.filter(x => x.metodo === "PUT" && x.ruta.includes("/f/")).length === fotosSubidas, "Cambiar el texto no vuelve a subir la foto");
let fotosBajadasAna = registro.filter(x => x.quien === "ana" && x.ruta.includes("/f/")).length;
await sincronizar(ana);
let an = await notasDe(ana);
ok(/ejemplo de Beto/.test(an.find(n => n.id === "clase1").titulo) && an.find(n => n.id === "clase1").fijada === true && igual(an.find(n => n.id === "clase1").fotos, [FOTO]),
  "A Ana le llega el cambio de Beto, y su apunte sigue fijado y con su foto");
ok(registro.filter(x => x.quien === "ana" && x.ruta.includes("/f/")).length === fotosBajadasAna, "Ana no vuelve a bajar la foto que ya tenía");

// Lo personal no viaja
await beto.p.$eval('[data-entregar="tarea5"]', b => b.click());
await sincronizar(beto);
await sincronizar(ana);
an = await notasDe(ana);
ok(an.find(n => n.id === "tarea5").avance === "pendiente" && (await notasDe(beto)).find(n => n.id === "tarea5").avance === "entregada", "Si Beto ya entregó, para Ana sigue pendiente");
antes = registro.length;
await sincronizar(ana);
ok(igual(registro.slice(antes).map(x => x.metodo + " " + x.ruta.split("/").length), ["GET 3"]), "Sin cambios, una vuelta es una sola consulta (no escribe nada)");

// Sin internet, los dos cambian la misma entrega
sinInternet.add("ana"); sinInternet.add("beto");
await editar(ana, "tarea5", "Tarea 5 · versión de Ana");
await editar(beto, "tarea5", "Tarea 5 · versión de Beto");
await esperar(2500);   // lo que cada quien intentó mandar al cerrar el apunte falla sin internet
await sincronizar(ana);
await elegirMateria(ana, "cal");
await abrirEquipo(ana);
ok(/Sin conexión/.test(await textoDialogo(ana)), "Sin internet, la ventana de equipo lo dice (y lo tuyo espera)");
await cerrarDialogo(ana);
sinInternet.clear();
await sincronizar(ana);
await sincronizar(beto);
ok(await esperarAviso(beto, /otra versión/), "Beto ve un aviso: lo de la otra persona quedó en «(otra versión)»");
await sincronizar(ana);
an = await notasDe(ana); bn = await notasDe(beto);
const finalA = an.find(n => n.id === "tarea5"), finalB = bn.find(n => n.id === "tarea5");
const copiaA = porTitulo(an, "Tarea 5 · versión de Ana (otra versión)"), copiaB = porTitulo(bn, "Tarea 5 · versión de Ana (otra versión)");
ok(finalA.titulo === finalB.titulo && finalA.titulo === "Tarea 5 · versión de Beto" && finalA.avance === "pendiente" && finalB.avance === "entregada",
  "Los dos terminan con la misma entrega (la del último en mandar), cada quien con su avance");
ok(copiaA && copiaB && copiaA.id === copiaB.id && copiaA.tipo === "entrega" && copiaA.fecha === finalA.fecha, "Y nadie pierde lo suyo: lo de Ana está en «(otra versión)» para los dos");

// Papelera y borrar para siempre
await ana.p.$eval('[data-abrir="clase1"]', b => b.click());
await ana.p.waitForSelector("#editor[open]");
await ana.p.click("#edBorrar");
await sincronizar(ana);
await sincronizar(beto);
b1 = (await notasDe(beto)).find(n => n.id === "clase1");
ok(b1.borrada && b1.equipo, "Si Ana lo manda a la papelera, a Beto también se le va a la papelera");
const vaciar = async u => {
  await u.p.$eval('#filtros [data-vista="papelera"]', b => b.click());
  await u.p.waitForSelector('#lista [data-accion="vaciar"]');
  await u.p.$eval('#lista [data-accion="vaciar"]', b => b.click());
  await confirmarSi(u);
};
await vaciar(ana);
await ana.p.waitForFunction(() => !window.Ucoral.estado.notas.some(n => n.id === "clase1"));
await sincronizar(ana);
await sincronizar(beto);
b1 = (await notasDe(beto)).find(n => n.id === "clase1");
ok(b1 && b1.borrada && !b1.equipo, "Si Ana la borra para siempre, Beto la conserva en su papelera, ya fuera del equipo");
ok(!delEquipo(inv.id).some(([k]) => k.includes(":n:clase1:")), "Y en el servidor ya no queda ninguna versión de ese apunte");

// Carla se une pegando el enlace en Ajustes, escribe un apunte y sale
const carla = await abrir("carla");
await carla.p.click("#btnAjustes");
await carla.p.waitForSelector("#dlgAjustes[open]");
await carla.p.fill("#ajEquipoEnlace", "Únete: " + enlace);
if (CAPTURAS) await carla.p.$eval("#ajEquipo", e => e.scrollIntoView({ block: "center" })).then(() => carla.p.locator("#ajEquipo").screenshot({ path: join(CAPTURAS, "equipo-ajustes.png") }));
await carla.p.click("#ajEquipoUnirme");
await carla.p.waitForSelector('#dlgEquipo[open] [data-equipo="unirme"]', { timeout: 15000 });
await carla.p.click('[data-equipo="unirme"]');
await carla.p.waitForFunction(() => window.Ucoral.estado.notas.some(n => n.id === "tarea5"), null, { timeout: 15000 });
const mc = (await materiasDe(carla)).find(m => m.equipo);
await carla.p.waitForSelector(".panel-materia .pm-equipo");
await captura(carla, "equipo-materia-compu.png");
ok(mc && (await notasDe(carla)).some(n => n.titulo === "Tarea 5 · versión de Ana (otra versión)"), "Carla entra pegando el enlace en Ajustes y le llega todo lo de la materia");
await importar(carla.p, { materias: [], notas: [{ id: "resumen-carla", tipo: "apunte", titulo: "Resumen de Carla", cuerpo: "Límites laterales", materia: mc.id, creada: 20, editada: 20 }] });
await sincronizar(carla);
await sincronizar(ana);
ok(porTitulo(await notasDe(ana), "Resumen de Carla"), "Lo que escribe Carla le llega a Ana");
const raiz = () => JSON.parse(KV.get("equipo:" + inv.id));
const aparatosAntes = Object.keys(raiz().aparatos).length;
await elegirMateria(carla, mc.id);
await abrirEquipo(carla);
ok(await carla.p.$('[data-equipo="salir"]') && !(await carla.p.$('[data-equipo="terminar"]')), "Quien se unió puede salir, pero no borrar el equipo");
await carla.p.click('[data-equipo="salir"]');
await confirmarSi(carla);
await carla.p.waitForFunction(() => ![...window.Ucoral.estado.materias.values()].some(m => m.equipo));
ok((await notasDe(carla)).some(n => n.titulo === "Resumen de Carla" && !n.equipo), "Al salir, Carla se queda con sus apuntes (ya sin equipo)");
ok(Object.keys(raiz().aparatos).length === aparatosAntes - 1 && raiz().archivo && KV.get(`equipo:${inv.id}:a:_`).includes("resumen-carla"),
  "Y lo que escribió se queda en el equipo (pasa a su archivo)");
await sincronizar(ana);
const rc = porTitulo(await notasDe(ana), "Resumen de Carla");
ok(rc && !rc.borrada && rc.equipo, "Ana sigue teniendo el apunte de Carla");

// Un servidor con el código de antes: se avisa y no se pierde nada
servidorViejo = true;
await sincronizar(ana);
await elegirMateria(ana, "cal");
await abrirEquipo(ana);
ok(/código de antes/.test(await textoDialogo(ana)) && (await materiasDe(ana)).find(m => m.id === "cal").equipo, "Si el servidor no tiene el código nuevo, lo dice y la materia sigue en equipo");
servidorViejo = false;
await sincronizar(ana);
ok(/Al día/.test(await textoDialogo(ana)), "Con el servidor bien, dice «Al día»");
await captura(ana, "equipo-al-dia.png");

// Ana deja de compartir
ok(await ana.p.$('[data-equipo="terminar"]'), "Quien compartió la materia puede dejar de compartirla");
await ana.p.click('[data-equipo="terminar"]');
await confirmarSi(ana);
await ana.p.waitForFunction(() => !document.getElementById("dlgEquipo").open);
ok(delEquipo(inv.id).length === 0 && !(await materiasDe(ana)).find(m => m.id === "cal").equipo, "Al dejar de compartir se borra todo del servidor");
await sincronizar(beto);
ok(await esperarAviso(beto, /dejó de compartirla/), "Beto ve que su equipo dejó de compartir la materia");
bm = (await materiasDe(beto)).find(m => m.nombre === "Cálculo");
bn = await notasDe(beto);
ok(bm && !bm.equipo && bn.some(n => n.id === "tarea5") && bn.every(n => !n.equipo), "Y se queda con la materia y sus apuntes");
ok((await ana.p.$eval(".panel-materia", e => e.textContent)).includes("Compartir"), "La materia de Ana vuelve a decir «Compartir»");

// El enlace viejo ya no sirve
const dana = await abrir("dana", { hash: "#" + enlace.split("#")[1] });
await dana.p.waitForFunction(() => /ya no sirve/.test(document.getElementById("deqCuerpo")?.textContent || ""), null, { timeout: 15000 });
ok(true, "Un enlace de un equipo que ya no existe lo dice claramente");

// Sin servidor configurado
const eli = await abrir("eli", { copia: { materias: [copiaAna.materias[0]], notas: [copiaAna.notas[0]] }, conServidor: false });
await elegirMateria(eli, "cal");
await abrirEquipo(eli);
ok(/hace falta conectar tu servidor/.test(await textoDialogo(eli)) && !(await eli.p.$('[data-equipo="crear"]')), "Sin servidor, explica qué falta en vez de fallar");

for (const u of [ana, beto, carla, dana, eli]) ok(!u.errores.length, `Sin errores en la página de ${u.quien}` + (u.errores.length ? ": " + u.errores.join(" | ") : ""));

await navegador.close();
web.close();
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
