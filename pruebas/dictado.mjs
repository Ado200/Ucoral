// Prueba del dictado y de pasar notas de voz a texto, con un reconocedor de voz de mentira (el de Chromium sin
// pantalla no sirve: preguntarle si tiene el español lo tumba). Revisa que la voz se quede en el aparato cuando
// el navegador puede, que se baje el español solo si dices que sí, que se pregunte antes de usar el servicio
// del navegador, que lo dictado se vea al momento sin perder el formato y que cada párrafo de una grabación
// pasada a texto quede enlazado a su momento del audio. Al final, lo mismo en la app de Android con un teléfono de mentira.
// Uso: node pruebas/dictado.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { quienEscucha, parrafos, pulir, seguirTexto } from "../js/escucha.js";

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
// Repite la pregunta hasta que sea cierta (o se acabe el tiempo)
const hasta = async (f, ms = 4000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await f()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };

// ---------- 0. Las cuentas, sin navegador ----------
const UA = {
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36",
  appAndroid: "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/150.0.0.0 Mobile Safari/537.36",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:160.0) Gecko/20100101 Firefox/160.0"
};
ok(quienEscucha(UA.chromeAndroid) === "Google" && quienEscucha(UA.appAndroid) === "Google", "Chrome en Android y la app de Android mandan la voz a Google");
ok(quienEscucha(UA.chromeIphone, 5) === "Apple" && quienEscucha(UA.ipad, 5) === "Apple" && quienEscucha(UA.safariMac, 0) === "Apple", "En el iPhone, el iPad (aunque use Chrome) y Safari en la Mac, a Apple");
ok(quienEscucha(UA.edge) === "Microsoft" && quienEscucha(UA.samsung) === "Samsung o Google" && quienEscucha(UA.firefox) === "", "Edge a Microsoft, Samsung Internet a Samsung o Google; si no se sabe, no lo inventa");
ok(pulir("  hoy   vemos la   célula ") === "Hoy vemos la célula" && pulir("ángulos") === "Ángulos" && pulir("¿qué es?") === "¿Qué es?" && pulir("") === "",
  "Cada párrafo queda sin espacios de más y con mayúscula al principio");
ok(seguirTexto("", "hola") === "Hola" && seguirTexto("Fin del tema. ", "sigue") === "Sigue" && seguirTexto("¿Listo?", "sí") === "Sí"
  && seguirTexto("Tema: células", "la mitocondria") === "la mitocondria" && seguirTexto("y luego", "más") === "más",
  "Lo dictado empieza con mayúscula al principio del apunte o después de un punto (y si no, sigue la frase)");
{
  const j = parrafos();
  const salida = [j.agregar({ t: 0, fin: 1.2, texto: "hoy vemos" }), j.agregar({ t: 1.4, fin: 2.5, texto: "la célula" }),
    j.agregar({ t: 6, fin: 7, texto: "la membrana" }), j.agregar({ t: 7.2, fin: 8, texto: "  " })];
  ok(salida[0] === null && salida[1] === null && salida[2] && salida[2].texto === "hoy vemos la célula" && salida[2].t === 0 && salida[2].fin === 2.5 && salida[3] === null,
    "Las frases seguidas van en un párrafo y una pausa larga empieza otro (con el segundo en que empezó)");
  const ultimo = j.cerrar();
  ok(ultimo && ultimo.texto === "la membrana" && ultimo.t === 6 && j.cerrar() === null, "Al terminar sale el último párrafo, una sola vez");
  const largo = parrafos({ largo: 20 });
  largo.agregar({ t: 0, fin: 1, texto: "una frase bastante larga" });
  ok(largo.agregar({ t: 1.1, fin: 2, texto: "y otra" })?.texto === "una frase bastante larga", "Un párrafo muy largo se corta aunque no haya pausa");
}

// El reconocedor de mentira. tipo: "ninguno" (el navegador no dicta), "servicio" (dicta solo con su servicio,
// como Chrome en Android o Safari) o "aparato" (puede dentro del aparato, como Chrome en computadora).
// Igual que Chromium: la calidad «dictation» no la tiene y la normal sí.
function reconocedorDeMentira({ tipo, estado }) {
  if (tipo === "ninguno") { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; return; }
  const sr = window.__sr = { estado, instalarOk: true, consultas: [], instalaciones: [], creados: [], actual: null, terminarAlEmpezar: false };
  class Reconocedor {
    constructor() {
      this.lang = ""; this.continuous = false; this.interimResults = false; this.processLocally = false;
      this.onresult = this.onerror = this.onend = this.onstart = null;
      this.activo = false; this.arranques = []; this.resultados = [];
      sr.creados.push(this);
    }
    start(pista) {
      if (this.activo) throw new DOMException("ya está escuchando", "InvalidStateError");
      this.activo = true; this.resultados = [];
      this.arranques.push({ pista: pista ? `${pista.kind}:${pista.readyState}` : null, local: this.processLocally, lang: this.lang, parciales: this.interimResults, continuo: this.continuous });
      sr.actual = this;
      setTimeout(() => { if (this.onstart) this.onstart(new Event("start")); if (sr.terminarAlEmpezar) this.stop(); }, 0);
    }
    stop() {
      if (!this.activo) return;
      this.activo = false;
      setTimeout(() => this.onend && this.onend(new Event("end")), 0);
    }
    abort() { this.stop(); }
  }
  if (tipo === "aparato") {
    Reconocedor.available = async o => { sr.consultas.push(o); return o.processLocally && o.quality === "dictation" ? "unavailable" : sr.estado; };
    Reconocedor.install = async o => {
      sr.instalaciones.push({ o, activo: navigator.userActivation.isActive });
      sr.estado = "downloading";
      await new Promise(r => setTimeout(r, 600));
      sr.estado = sr.instalarOk ? "available" : "downloadable";
      return sr.instalarOk;
    };
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = Reconocedor;
  // Lo que «oye»: un pedazo parcial (final = false) o una frase terminada
  sr.decir = (texto, final = true) => {
    const r = sr.actual;
    if (!r || !r.activo) return false;
    if (r.resultados.length && !r.resultados[r.resultados.length - 1].isFinal) r.resultados.pop();
    r.resultados.push(Object.assign([{ transcript: texto, confidence: 0.9 }], { isFinal: final }));
    if (r.onresult) r.onresult({ resultIndex: r.resultados.length - 1, results: r.resultados });
    return true;
  };
  sr.fallar = codigo => {
    const r = sr.actual;
    if (!r) return;
    r.activo = false;
    if (r.onerror) r.onerror({ error: codigo });
    setTimeout(() => r.onend && r.onend(new Event("end")), 0);
  };
}

const navegador = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const errores = [];

async function abrir(opciones) {
  const ctx = await navegador.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(reconocedorDeMentira, opciones);
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.querySelector("#version") && document.querySelector("#version").textContent);
  return p;
}
const aviso = p => p.locator("#aviso").textContent().catch(() => "");
const esperarAviso = (p, re, tiempo = 5000) => p.waitForFunction(r => new RegExp(r).test(document.querySelector("#aviso")?.textContent || ""), re.source, { timeout: tiempo }).then(() => true).catch(() => false);
const sr = (p, f, ...a) => p.evaluate(([f, a]) => { const fn = new Function("sr", "...a", "return (" + f + ")(sr, ...a)"); return fn(window.__sr, ...a); }, [f.toString(), a]);
const dictar = p => p.textContent("#edDictar");
const texto = p => p.evaluate(() => document.querySelector("#editor .rico").innerText.replace(/\s+/g, " ").trim());
const notas = p => p.evaluate(() => new Promise(ok => { const r = indexedDB.open("ucoral"); r.onsuccess = () => { const q = r.result.transaction("notas").objectStore("notas").getAll(); q.onsuccess = () => ok(q.result); }; }));
const nuevoApunte = async p => { await p.click("#fab"); await p.click('#menuNuevo [data-nuevo="apunte"]'); await p.waitForSelector("#editor[open]"); };
const dialogo = p => p.evaluate(() => { const d = document.querySelector("#dlgConfirmar"); return d.open ? { titulo: d.querySelector("#dcTitulo").textContent, texto: d.querySelector("#dcTexto").textContent, boton: d.querySelector("#dcSi").textContent, clase: d.querySelector("#dcSi").className } : null; });
const esperarDialogo = p => p.waitForSelector("#dlgConfirmar[open]", { timeout: 3000 }).then(() => true).catch(() => false);
// Espera a que el reconocedor número k esté escuchando
const escuchando = (p, k) => p.waitForFunction(k => (window.__sr.creados[k - 1]?.arranques.length || 0) > 0 && !!window.__sr.actual?.activo, k, { timeout: 3000 }).then(() => true).catch(() => false);
const abrirAjustes = async p => { await p.click("#btnAjustes"); await p.waitForSelector("#dlgAjustes[open]"); };
const cerrarAjustes = p => p.evaluate(() => document.querySelector("#dlgAjustes").close());

// ---------- 1. Un navegador que no sabe dictar ----------
{
  const p = await abrir({ tipo: "ninguno" });
  await nuevoApunte(p);
  ok(await p.locator("#edDictar").isHidden(), "Si el navegador no sabe dictar, no aparece «Dictar»");
  await p.click("#edCerrar");
  await abrirAjustes(p);
  ok(await p.locator("#ajDictado").isHidden(), "…ni la parte de Dictado en Ajustes");
  await p.context().close();
}

// ---------- 2. Dentro del aparato, con el español ya bajado ----------
const pa = await abrir({ tipo: "aparato", estado: "available" });
{
  const p = pa;
  await abrirAjustes(p);
  ok(await p.locator("#ajDictado").isVisible() && /aquí mismo: no sale de tu aparato/.test(await p.textContent("#ajDictadoTexto")),
    "Ajustes dice que este navegador dicta dentro del aparato");
  ok(await p.locator("#ajDictadoServicio").isHidden(), "…y no ofrece usar el servicio de voz (no hace falta)");
  ok((await sr(p, s => s.consultas.length)) === 0, "Abrir la app y Ajustes no le pregunta nada al navegador (solo al tocar un botón)");
  await cerrarAjustes(p);

  await nuevoApunte(p);
  await p.click("#editor .rico");
  await p.keyboard.type("Tema: ");
  await p.keyboard.press("Control+B");
  await p.keyboard.type("células");
  await p.keyboard.press("Control+B");
  await p.click("#edDictar");
  await escuchando(p, 1);
  const r = await sr(p, s => ({ creados: s.creados.length, ...(s.creados[0] || {}).arranques?.[0], consultas: s.consultas }));
  ok(!(await dialogo(p)) && r.creados === 1 && r.local === true && r.lang === "es-MX" && r.continuo === true,
    "Con el español ya en el aparato, «Dictar» empieza sin preguntar y escucha dentro del aparato (processLocally)");
  ok(r.consultas[0]?.quality === "dictation" && r.consultas.some(c => !c.quality && c.langs[0] === "es-MX") && r.consultas.every(c => c.processLocally === true),
    "Primero busca la calidad para dictar y, si no la hay, la normal en español de México");
  ok((await dictar(p)) === "Escuchando en tu aparato… (toca para parar)", "El botón dice que está escuchando en tu aparato");

  await sr(p, s => s.decir("la mitocondria produce energía"));
  await p.waitForTimeout(100);
  ok((await texto(p)) === "Tema: células la mitocondria produce energía", "Lo que dices aparece al momento en el editor, al final del texto");
  await sr(p, s => s.decir("eso es todo."));
  await sr(p, s => s.decir("siguiente tema"));
  ok((await texto(p)) === "Tema: células la mitocondria produce energía eso es todo. Siguiente tema", "Después de un punto, sigue con mayúscula");
  const dicho = "Tema: células la mitocondria produce energía eso es todo. Siguiente tema";
  await hasta(async () => ((await notas(p))[0] || {}).cuerpo === dicho);
  let [n] = await notas(p);
  ok(n && n.cuerpo === dicho && /<b>células<\/b>/.test(n.formato || "") && /mitocondria/.test(n.formato || ""),
    "Se guarda solo y la negrita que ya tenías se queda");

  await sr(p, s => s.actual.stop());   // el navegador corta tras un silencio
  await p.waitForFunction(() => window.__sr.creados[0].arranques.length === 2, null, { timeout: 2000 }).catch(() => {});
  ok((await sr(p, s => s.creados[0].arranques.length)) === 2 && (await dictar(p)).startsWith("Escuchando"), "Si el navegador corta por un silencio, sigue escuchando");

  await p.click("#edDictar");
  await p.waitForTimeout(100);
  ok((await dictar(p)) === "Dictar" && (await sr(p, s => !s.actual.activo)), "Tocar otra vez lo detiene");

  // Sin permiso del micrófono
  await p.click("#edDictar");
  await escuchando(p, 2);
  await sr(p, s => s.fallar("not-allowed"));
  ok(await esperarAviso(p, /necesita permiso para usar el micrófono/) && (await dictar(p)) === "Dictar", "Sin permiso del micrófono, lo dice y se detiene");

  // Si el navegador corta y corta, no se queda en un ciclo sin fin
  await sr(p, s => { s.terminarAlEmpezar = true; });
  const antes = await sr(p, s => s.creados.reduce((k, r) => k + r.arranques.length, 0));
  await p.click("#edDictar");
  ok(await esperarAviso(p, /El dictado se detuvo/), "Si el reconocedor se apaga una y otra vez, se detiene y lo dice");
  const despues = await sr(p, s => s.creados.reduce((k, r) => k + r.arranques.length, 0));
  ok(despues - antes <= 7 && (await dictar(p)) === "Dictar", `…sin quedarse encendiendo para siempre (${despues - antes} intentos)`);
  await sr(p, s => { s.terminarAlEmpezar = false; });

  // Si se borró el español del aparato
  await p.click("#edDictar");
  await p.waitForFunction(() => !!window.__sr.actual?.activo, null, { timeout: 3000 }).catch(() => {});
  await sr(p, s => s.fallar("service-not-allowed"));
  ok(await esperarAviso(p, /Falta el español en tu aparato/), "Si al aparato le falta el español, dice que hay que bajarlo otra vez");
  await p.click("#edCerrar");
}

// ---------- 3. Dentro del aparato, pero falta bajar el español ----------
{
  const p = await abrir({ tipo: "aparato", estado: "downloadable" });
  await nuevoApunte(p);
  await p.click("#edDictar");
  ok(await esperarDialogo(p), "Si falta el español, pregunta antes de bajarlo");
  const d = await dialogo(p);
  ok(d && d.titulo === "¿Bajar el español a tu aparato?" && /no sale de tu aparato/.test(d.texto) && /60 MB/.test(d.texto) && d.boton === "Bajar español" && d.clase === "boton",
    "El aviso explica para qué es y cuánto pesa (y el botón no va en rojo)");
  await p.click('#dlgConfirmar button[value="no"]');
  await p.waitForTimeout(200);
  ok((await sr(p, s => s.instalaciones.length + s.creados.length)) === 0 && (await dictar(p)) === "Dictar", "Si dices que no, no baja nada ni escucha");

  await p.click("#edDictar");
  await esperarDialogo(p);
  await p.click("#dcSi");
  await p.waitForFunction(() => document.querySelector("#edDictar").textContent === "Bajando el español…", null, { timeout: 2000 }).catch(() => {});
  ok((await dictar(p)) === "Bajando el español…" && await p.locator("#edDictar").isDisabled(), "Mientras baja, el botón lo dice");
  ok(await esperarAviso(p, /Listo: el español ya está en tu aparato\. Toca «Dictar» para empezar/), "Al terminar avisa que ya se puede dictar");
  const inst = await sr(p, s => s.instalaciones);
  ok(inst.length === 1 && inst[0].activo === true && inst[0].o.langs[0] === "es-MX" && !inst[0].o.quality,
    "Lo baja una vez, justo después de tocar el botón (el navegador lo exige)");
  ok((await sr(p, s => s.creados.length)) === 0 && (await dictar(p)) === "Dictar", "No prende el micrófono por su cuenta: esperas a tocar «Dictar»");
  await p.click("#edDictar");
  await escuchando(p, 1);
  ok(!(await dialogo(p)) && (await sr(p, s => s.creados[0]?.arranques[0]?.local)) === true, "Después ya dicta dentro del aparato");
  await p.click("#edDictar");

  await sr(p, s => { s.estado = "downloading"; });
  await p.click("#edDictar");
  ok(await esperarAviso(p, /se está bajando/) && !(await dialogo(p)), "Si todavía se está bajando, lo dice y no vuelve a preguntar");

  await sr(p, s => { s.estado = "downloadable"; s.instalarOk = false; });
  await p.click("#edDictar");
  await esperarDialogo(p);
  await p.click("#dcSi");
  ok(await esperarAviso(p, /No se pudo bajar el español/) && (await dictar(p)) === "Dictar", "Si no se pudo bajar, lo dice");
  await p.context().close();
}

// ---------- 4. Un navegador que solo dicta con su servicio (Chrome en Android, Safari) ----------
{
  const p = await abrir({ tipo: "servicio" });
  await abrirAjustes(p);
  ok(/no puede pasar tu voz a texto dentro de tu aparato.*\(de Google\)/.test(await p.textContent("#ajDictadoTexto")) && await p.locator("#ajDictadoServicio").isVisible()
    && !(await p.isChecked("#ajDictadoServicio")), "Ajustes dice a quién manda la voz este navegador, sin permiso dado");
  await cerrarAjustes(p);
  await nuevoApunte(p);
  await p.click("#edDictar");
  ok(await esperarDialogo(p), "Antes de mandar tu voz fuera del aparato, pregunta");
  const d = await dialogo(p);
  ok(d && d.titulo === "Tu voz saldría de tu aparato" && /\(de Google\)/.test(d.texto) && /Ucoral no guarda el audio/.test(d.texto) && d.boton === "Dictar así",
    "Dice a quién se manda (Google en Chrome) y que Ucoral no guarda el audio");
  await p.click('#dlgConfirmar button[value="no"]');
  await p.waitForTimeout(200);
  ok((await sr(p, s => s.creados.length)) === 0 && !(await p.evaluate(() => localStorage.getItem("ucoral.dictado.servicio"))), "Si dices que no, no escucha ni lo recuerda");
  await p.click("#edDictar");
  await esperarDialogo(p);
  await p.click("#dcSi");
  await escuchando(p, 1);
  const r = await sr(p, s => s.creados[0]?.arranques[0]);
  ok(r && r.local === false && (await dictar(p)) === "Escuchando… (toca para parar)", "Si dices que sí, dicta con el servicio del navegador");
  ok((await p.evaluate(() => localStorage.getItem("ucoral.dictado.servicio"))) === "si", "…y lo recuerda");
  await sr(p, s => s.decir("hola"));
  await p.waitForTimeout(100);
  ok((await texto(p)) === "Hola", "En un apunte vacío, lo dictado empieza el texto (con mayúscula)");
  await p.click("#edDictar");
  await p.click("#edDictar");
  await escuchando(p, 2);
  ok(!(await dialogo(p)) && (await sr(p, s => s.creados.length)) === 2, "La siguiente vez ya no pregunta");
  await p.click("#edDictar");
  await p.click("#edCerrar");
  await abrirAjustes(p);
  ok(await p.isChecked("#ajDictadoServicio"), "En Ajustes aparece el permiso que diste");
  await p.click("#ajDictadoServicio");
  ok(!(await p.evaluate(() => localStorage.getItem("ucoral.dictado.servicio"))), "Y ahí mismo lo puedes quitar");
  await cerrarAjustes(p);
  await nuevoApunte(p);
  await p.click("#edDictar");
  ok(await esperarDialogo(p), "Sin el permiso, vuelve a preguntar");
  await p.click('#dlgConfirmar button[value="no"]');

  // Grabar una nota de voz: este navegador no puede pasarla a texto dentro del aparato, así que no lo ofrece
  await p.click("#edGrabar");
  await p.waitForSelector("#edGrabando:not([hidden])", { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(1500);
  await p.click("#edGrabandoParar");
  await p.waitForSelector("[data-audio-play]:not([disabled])", { timeout: 8000 }).catch(() => {});
  ok(await p.locator("[data-audio-play]").count() === 1 && await p.locator("[data-audio-texto]").count() === 0,
    "Si el navegador no puede pasar grabaciones a texto dentro del aparato, no lo ofrece (nunca se manda una clase a otro lado)");
  await p.context().close();
}

// ---------- 5. Pasar una nota de voz a texto (dentro del aparato) ----------
{
  const p = pa;
  const grabar = async seg => {
    await p.click("#edGrabar");
    await p.waitForSelector("#edGrabando:not([hidden])", { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(seg * 1000);
    await p.click("#edGrabandoParar");
    await p.waitForFunction(() => document.querySelector("#edGrabando").hidden && /Grabación guardada/.test(document.querySelector("#aviso")?.textContent || ""), null, { timeout: 8000 }).catch(() => {});
  };
  const empezo = k => p.waitForFunction(k => { const r = window.__sr.actual; return r && r.activo && r.arranques.length && r.arranques[0].pista && window.__sr.creados.filter(x => x.arranques[0]?.pista).length >= k; }, k, { timeout: 5000 }).then(() => true).catch(() => false);
  await nuevoApunte(p);
  await p.click("#editor .rico");
  await p.keyboard.type("Clase de biología");
  await grabar(8);
  ok(await p.locator("[data-audio-texto]").count() === 1 && (await p.textContent("[data-audio-texto]")) === "Pasar a texto", "Cada grabación ofrece «Pasar a texto»");

  await p.click("[data-audio-texto]");
  ok(await empezo(1), "Al tocarlo, el reconocedor escucha el audio de la grabación (no el micrófono)");
  const r = await sr(p, s => s.actual.arranques[0]);
  ok(r.pista === "audio:live" && r.local === true && r.parciales === true, "…dentro del aparato");
  ok(await p.locator("[data-audio-transcribe]").isVisible() && /^Pasando a texto… 0:0\d de 0:0[78]/.test(await p.textContent("[data-audio-transcribe]")),
    "Muestra cuánto va");
  await p.click("#edDictar");
  ok(await esperarAviso(p, /Espera a que termine de pasar la grabación a texto/), "Mientras pasa una grabación a texto, no se puede dictar al mismo tiempo");

  await p.waitForTimeout(800);
  await sr(p, s => s.decir("hoy vemos", false));
  await p.waitForTimeout(300);
  await sr(p, s => s.decir("hoy vemos la célula"));
  await p.waitForTimeout(4400);
  await sr(p, s => s.decir("la membrana", false));
  await sr(p, s => s.decir("la membrana la rodea"));
  ok(/«la membrana la rodea»/.test(await p.textContent("[data-audio-transcribe]")), "Mientras escucha, muestra la última frase que entendió");
  ok(await esperarAviso(p, /Listo: la grabación 1 ya está en texto \(2 párrafos\)/, 9000), "Al terminar el audio avisa cuántos párrafos salieron");
  const html = await p.evaluate(() => document.querySelector("#editor .rico").innerHTML);
  ok(/<h3>Grabación 1 en texto<\/h3><p>Hoy vemos la célula<\/p><p>La membrana la rodea<\/p>$/.test(html),
    "El texto va al final del apunte: un subtítulo y un párrafo por cada pausa larga, con mayúscula al principio");
  await hasta(async () => (await notas(p)).some(x => x.audios && x.audios.length && x.audios[0].transcrito === x.audios[0].dur && /rodea$/.test(x.cuerpo)));
  let [n] = (await notas(p)).filter(x => x.audios && x.audios.length);
  const a = n.audios[0], m = a.marcas.filter(x => /célula|membrana/.test(x.texto));
  ok(m.length === 2 && m[0].t < 1.5 && m[1].t > 3 && m[1].t < 6.5, `Cada párrafo guarda el segundo en que se dijo (${m.map(x => x.t).join(" s y ")} s)`);
  ok(a.transcrito === a.dur && /Hoy vemos la célula\nLa membrana la rodea$/.test(n.cuerpo), "La nota guarda el texto y que la grabación ya está completa");
  ok(await p.locator("[data-audio-texto]").count() === 0, "Una grabación ya pasada a texto no lo vuelve a ofrecer");
  const puntos = await p.evaluate(() => [...document.querySelectorAll("#edMarcas .rico-marca[data-audio-ir]")].map(b => b.getAttribute("aria-label")));
  ok(puntos.some(x => /Hoy vemos la célula/.test(x)) && puntos.some(x => /La membrana la rodea/.test(x)), "Cada párrafo tiene su punto ▶ para oír ese momento");

  // Parar a la mitad y seguir después
  await grabar(6);
  await p.locator("[data-audio-texto]").click();
  ok(await empezo(2), "La segunda grabación también se puede pasar a texto");
  await p.waitForTimeout(1200);
  await sr(p, s => s.decir("primera parte"));
  await p.waitForTimeout(400);
  await p.click("[data-audio-texto-parar]");
  ok(await esperarAviso(p, /Se pasó a texto hasta 0:0\d\. Toca «Seguir pasando a texto»/), "«Parar» lo detiene y dice hasta dónde llegó");
  ok((await p.textContent("[data-audio-texto]")) === "Seguir pasando a texto", "La grabación ofrece seguir desde ahí");
  await p.click("[data-audio-texto]");
  ok(await empezo(3), "Al seguir, vuelve a escuchar la grabación");
  await p.waitForTimeout(600);
  await sr(p, s => s.decir("segunda parte"));
  ok(await esperarAviso(p, /Listo: la grabación 2 ya está en texto \(1 párrafo\)/, 9000), "Termina lo que faltaba");
  const final = await p.evaluate(() => document.querySelector("#editor .rico").innerText);
  ok((final.match(/Grabación 2 en texto/g) || []).length === 1 && /Grabación 2 en texto\s+Primera parte\s+Segunda parte\s*$/.test(final),
    "Al seguir no repite el subtítulo y agrega lo que faltaba");

  // Cerrar el apunte a la mitad no rompe nada: lo que faltaba se pasa la próxima vez
  await grabar(5);
  await p.locator("[data-audio-texto]").click();
  await empezo(4);
  await p.click("#edCerrar");
  ok(await esperarAviso(p, /Se pasó a texto hasta 0:00/), "Si cierras el apunte, se detiene y avisa hasta dónde llegó");
  await hasta(async () => (await notas(p)).some(x => x.audios && x.audios.length === 3));
  [n] = (await notas(p)).filter(x => x.audios && x.audios.length === 3);
  ok(n && !n.audios[2].transcrito, "…y esa grabación queda lista para pasarla a texto después");
}

// ---------- 6. La app de Android: reconoce el teléfono (js/dictado-app.js y el plugin UcoralDictado) ----------
// El plugin de mentira tiene la misma forma que el de verdad: contesta promesas y avisa con «texto» y «fin».
function telefonoDeMentira({ capacidades, estado, bajar }) {
  delete window.SpeechRecognition; delete window.webkitSpeechRecognition;
  const t = window.__tel = { estado, bajar, permiso: true, consultas: [], bajadas: [], arranques: [], paradas: [], activa: 0, oyentes: {} };
  t.avisar = (evento, datos) => (t.oyentes[evento] || []).forEach(f => f(datos));
  t.decir = (texto, sesion = t.activa) => t.avisar("texto", { sesion, texto });
  t.fin = (error, sesion = t.activa) => { t.activa = 0; t.avisar("fin", { sesion, ...(error ? { error } : {}) }); };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: capacidades ? { UcoralDictado: {
    addListener: (evento, f) => { (t.oyentes[evento] ||= []).push(f); return { remove: async () => {} }; },
    capacidades: async () => capacidades,
    consultar: async o => { t.consultas.push(o); return { estado: t.estado, ...(t.estado === "unavailable" ? {} : { idioma: "es-US" }) }; },
    bajar: async o => {
      t.bajadas.push(o);
      await new Promise(r => setTimeout(r, 300));
      if (t.bajar === "error") throw new Error("El teléfono no pudo bajar el idioma");
      if (t.bajar === "listo") t.estado = "available";
      if (t.bajar === "programado") t.estado = "downloading";
      if (t.bajar === "ventana") setTimeout(() => { t.estado = "available"; }, 2500);
      return { estado: t.bajar };
    },
    empezar: async o => {
      if (!t.permiso) throw Object.assign(new Error("Sin permiso para usar el micrófono"), { code: "not-allowed" });
      t.arranques.push(o); t.activa = o.sesion;
    },
    parar: async o => { t.paradas.push(o); }
  } } : {} };
}
const tel = (p, f, ...a) => p.evaluate(([f, a]) => new Function("t", "...a", "return (" + f + ")(t, ...a)")(window.__tel, ...a), [f.toString(), a]);
async function abrirApp(opciones) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "es-MX", serviceWorkers: "block" });
  await ctx.addInitScript(telefonoDeMentira, opciones);
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push("app: " + e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return p;
}
const oyendo = (p, k) => p.waitForFunction(k => window.__tel.arranques.length === k, k, { timeout: 3000 }).then(() => true).catch(() => false);
const TODO = { dicta: true, enAparato: true, conServicio: true, servicio: "Google" };
const esperarTexto = (p, t) => hasta(async () => (await texto(p)) === t, 2000);

{
  const p = await abrirApp({ capacidades: null });
  await nuevoApunte(p);
  ok(await p.locator("#edDictar").isHidden(), "App: si es una versión sin el plugin, no aparece «Dictar»");
  await p.context().close();
}

{   // Con el español ya en el teléfono
  const p = await abrirApp({ capacidades: TODO, estado: "available" });
  await abrirAjustes(p);
  ok(/^Tu teléfono pasa tu voz a texto aquí mismo: no sale de tu aparato/.test(await p.textContent("#ajDictadoTexto")) && await p.locator("#ajDictadoServicio").isHidden(),
    "App: Ajustes dice que el teléfono dicta aquí mismo");
  ok((await tel(p, t => t.consultas.length + t.bajadas.length + t.arranques.length)) === 0, "App: abrirla no prende el micrófono ni baja nada");
  await cerrarAjustes(p);
  await nuevoApunte(p);
  await p.click("#edDictar");
  ok(await oyendo(p, 1) && !(await dialogo(p)), "App: «Dictar» empieza sin preguntar");
  const a = await tel(p, t => ({ ...t.arranques[0], pide: t.consultas[0].idiomas }));
  ok(a.enAparato === true && a.idioma === "es-US" && a.pide[0] === "es-MX", "App: escucha dentro del teléfono, con el español que tiene (pide primero el de México)");
  ok((await dictar(p)) === "Escuchando en tu aparato… (toca para parar)", "App: el botón dice que escucha en tu aparato");
  ok(await p.evaluate(() => { const b = document.querySelector("#edDictar").getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }), "App: en el celular se ve el botón completo («toca para parar»)");
  await tel(p, t => t.decir("La mitocondria produce energía."));
  await tel(p, t => t.decir("siguiente tema"));
  ok(await esperarTexto(p, "La mitocondria produce energía. Siguiente tema"), "App: cada frase aparece en el apunte");
  await tel(p, t => t.decir("de otra vez", 99));
  await p.waitForTimeout(100);
  ok(!/de otra vez/.test(await texto(p)), "App: lo que llega de otra sesión no se escribe");

  await p.click("#edDictar");
  ok((await dictar(p)) === "Dictar" && (await tel(p, t => t.paradas.length)) === 1, "App: tocar otra vez lo detiene");
  await tel(p, t => t.decir("es la célula"));
  await tel(p, t => t.fin());
  ok(await esperarTexto(p, "La mitocondria produce energía. Siguiente tema es la célula"), "App: la frase que ibas diciendo al parar no se pierde");
  await p.waitForTimeout(200);
  ok((await tel(p, t => t.arranques.length)) === 1 && (await dictar(p)) === "Dictar", "App: y no se vuelve a encender solo");

  const fallos = [["pausa", /al salir de Ucoral/], ["silencio", /no oí nada/], ["audio-capture", /Quizá lo está usando otra app/], ["se-detuvo", /El dictado se detuvo/], ["service-not-allowed", /Falta el español en tu aparato/]];
  for (const [error, re] of fallos) {
    const k = await tel(p, t => t.arranques.length);
    await p.click("#edDictar");
    await oyendo(p, k + 1);
    await tel(p, (t, e) => t.fin(e), error);
    ok(await esperarAviso(p, re) && (await dictar(p)) === "Dictar" && (await tel(p, t => t.arranques.length)) === k + 1, `App: si el teléfono deja de escuchar («${error}»), lo dice y no insiste`);
  }
  await tel(p, t => { t.permiso = false; });
  await p.click("#edDictar");
  ok(await esperarAviso(p, /necesita permiso para usar el micrófono/) && (await dictar(p)) === "Dictar", "App: sin permiso del micrófono, lo dice");
  await tel(p, t => { t.permiso = true; });

  // El micrófono es para una cosa a la vez: grabar con el dictado encendido guardaría silencio
  const k = await tel(p, t => t.arranques.length);
  await p.click("#edDictar");
  await oyendo(p, k + 1);
  await p.click("#edGrabar");
  ok(await esperarAviso(p, /Primero detén el dictado/) && await p.locator("#edGrabando").isHidden(), "App: mientras dictas no se puede grabar (la grabación saldría en silencio)");
  await p.click("#edDictar");
  await tel(p, t => t.fin());
  await p.click("#edGrabar");
  await p.waitForSelector("#edGrabando:not([hidden])", { timeout: 5000 }).catch(() => {});
  await p.click("#edDictar");
  ok(await esperarAviso(p, /Primero detén la grabación/) && (await tel(p, t => t.arranques.length)) === k + 1, "App: y mientras grabas no se puede dictar");
  await p.waitForTimeout(1200);
  await p.click("#edGrabandoParar");
  await p.waitForSelector("[data-audio-play]:not([disabled])", { timeout: 8000 }).catch(() => {});
  ok(await p.locator("[data-audio-texto]").count() === 0, "App: no ofrece pasar grabaciones a texto (el teléfono todavía no lo hace)");
  await p.click("#edDictar");
  ok(await oyendo(p, k + 2), "App: al terminar la grabación, se puede dictar otra vez");
  await p.context().close();
}

{   // Falta bajar el español
  const p = await abrirApp({ capacidades: TODO, estado: "downloadable", bajar: "listo" });
  await nuevoApunte(p);
  await p.click("#edDictar");
  await esperarDialogo(p);
  const d = await dialogo(p);
  ok(d && d.titulo === "¿Bajar el español a tu aparato?" && /Wi‑Fi/.test(d.texto) && !/60 MB/.test(d.texto), "App: pregunta antes de bajar el español (sin inventar cuánto pesa en tu teléfono)");
  await p.click("#dcSi");
  ok(await esperarAviso(p, /Listo: el español ya está en tu aparato/) && (await tel(p, t => t.bajadas[0].idioma)) === "es-US", "App: lo baja y avisa cuando está listo");
  await p.click("#edDictar");
  ok(await oyendo(p, 1) && (await tel(p, t => t.arranques[0].enAparato)) === true, "App: después ya dicta dentro del teléfono");
  await p.context().close();
}
{   // Android 13: su propia ventana, sin avisar cómo terminó
  const p = await abrirApp({ capacidades: TODO, estado: "downloadable", bajar: "ventana" });
  await nuevoApunte(p);
  await p.click("#edDictar");
  await esperarDialogo(p);
  await p.click("#dcSi");
  ok(await esperarAviso(p, /Listo: el español ya está en tu aparato/, 9000), "App: si Android baja el español por su cuenta, Ucoral le pregunta hasta que esté listo");
  await p.context().close();
}
{   // Lo deja para después: mientras, el servicio de voz con tu permiso
  const p = await abrirApp({ capacidades: TODO, estado: "downloadable", bajar: "programado" });
  await nuevoApunte(p);
  await p.click("#edDictar");
  await esperarDialogo(p);
  await p.click("#dcSi");
  ok(await esperarAviso(p, /Tu teléfono bajará el español en cuanto pueda.*servicio de voz/), "App: si el teléfono deja la descarga para después, lo dice");
  await p.click("#edDictar");
  await esperarDialogo(p);
  const d = await dialogo(p);
  ok(d && d.titulo === "Tu voz saldría de tu aparato" && /El español todavía no está en tu teléfono/.test(d.texto) && /\(de Google\)/.test(d.texto) && (await tel(p, t => t.arranques.length)) === 0,
    "App: mientras, ofrece el servicio de voz y antes dice a quién le llega tu voz");
  await p.click("#dcSi");
  ok(await oyendo(p, 1) && (await tel(p, t => t.arranques[0].enAparato)) === false && (await dictar(p)) === "Escuchando… (toca para parar)", "App: si dices que sí, dicta con el servicio (y el botón no dice «en tu aparato»)");
  await p.click("#edDictar");
  await tel(p, t => { t.fin(); t.estado = "available"; });
  await p.click("#edDictar");
  ok(await oyendo(p, 2) && (await tel(p, t => t.arranques[1].enAparato)) === true, "App: en cuanto el español está en el teléfono, tu voz ya no sale");
  await p.context().close();
}
{   // No se pudo bajar
  const p = await abrirApp({ capacidades: { ...TODO, conServicio: false }, estado: "downloadable", bajar: "error" });
  await nuevoApunte(p);
  for (const vez of [1, 2]) {
    await p.click("#edDictar");
    await esperarDialogo(p);
    await p.click("#dcSi");
    ok(await esperarAviso(p, /No se pudo bajar el español/) && (await tel(p, t => t.bajadas.length)) === vez, vez === 1 ? "App: si no se pudo bajar, lo dice" : "App: sin servicio de voz, vuelve a ofrecer bajarlo");
    await p.evaluate(() => { document.querySelector("#avisoTexto").textContent = ""; });
  }
  await p.context().close();
}
{   // Android 12 o más viejo: solo el servicio
  const p = await abrirApp({ capacidades: { ...TODO, enAparato: false, servicio: "Samsung" }, estado: "unavailable" });
  await abrirAjustes(p);
  ok(/hace falta Android 13.*\(de Samsung\)/.test(await p.textContent("#ajDictadoTexto")) && (await p.textContent("#ajDictadoQuien")) === "Dejar que mi teléfono pase mi voz a texto en su servicio",
    "App: en un Android más viejo, Ajustes dice de quién es el servicio de voz");
  await cerrarAjustes(p);
  await nuevoApunte(p);
  await p.click("#edDictar");
  await esperarDialogo(p);
  ok(/^Tu teléfono no puede pasar tu voz a texto aquí mismo: la manda a su servicio de voz \(de Samsung\)/.test((await dialogo(p))?.texto || ""), "App: y pregunta antes de usarlo");
  await p.click("#dcSi");
  await oyendo(p, 1);
  await tel(p, t => t.fin("network"));
  ok(await esperarAviso(p, /Sin internet, el servicio de voz de tu teléfono/), "App: sin internet, el servicio no puede y lo dice");
  await p.context().close();
}

ok(errores.length === 0, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
servidor.close();
console.log(`\n${fallos ? fallos + " de " + total + " comprobaciones fallaron" : "Todo en orden (" + total + " comprobaciones)."}`);
process.exit(fallos ? 1 : 0);
