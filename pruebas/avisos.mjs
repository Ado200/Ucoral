// Prueba de los recordatorios en un navegador de verdad: que suenen a su hora con Ucoral abierta y que, con los
// avisos push activados, lleguen con Ucoral cerrada (servidor de mentira con el Worker real y un KV en memoria).
// Usa Chromium completo («npx playwright install chromium»): el modo «shell» no muestra avisos del sistema.
// Uso: node pruebas/avisos.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import worker, { mandarAvisos } from "../servidor/compartir-worker.js";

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
const navegador = await chromium.launch({ channel: "chromium" });

// Tu servidor de Cloudflare, de mentira: el Worker de verdad con un KV en memoria
const KV = new Map();
const env = { NOTAS: {
  get: async (k, tipo) => KV.has(k) ? (tipo === "json" ? JSON.parse(KV.get(k)) : KV.get(k)) : null,
  put: async (k, v) => { KV.set(k, v); },
  delete: async k => { KV.delete(k); }
} };
const SERVIDOR = "https://servidor.prueba";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/aparato-de-prueba";
const agenda = () => Object.values(JSON.parse(KV.get("avisos:agenda") || "{}"));

async function abrir({ hora = null, conServidor = false } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["notifications"],
    locale: "es-MX", timezoneId: "America/Cancun", reducedMotion: "reduce" });
  if (hora) await ctx.clock.install({ time: hora });
  if (conServidor) {
    // La app apunta a tu servidor…
    await ctx.route("**/js/config.js", async r => {
      const texto = (await readFile(join(RAIZ, "js/config.js"), "utf8")).replace(/SERVIDOR_COMPARTIR = ""/, `SERVIDOR_COMPARTIR = "${SERVIDOR}"`);
      await r.fulfill({ status: 200, contentType: "text/javascript", body: texto });
    });
    await ctx.route(SERVIDOR + "/**", async r => {
      const p = r.request();
      const resp = await worker.fetch(new Request(p.url(), { method: p.method(), headers: p.headers(), body: ["GET", "HEAD"].includes(p.method()) ? undefined : p.postData() }), env);
      await r.fulfill({ status: resp.status, headers: Object.fromEntries(resp.headers), body: resp.status === 204 ? undefined : await resp.text() });
    });
    // …y el navegador se suscribe (el Chromium de las pruebas no habla con el servicio de push de Google)
    // (la suscripción dura entre pestañas, como en un navegador de verdad)
    await ctx.addInitScript(endpoint => {
      const sub = () => ({ endpoint, options: {}, unsubscribe: async () => { localStorage.removeItem("prueba.sub"); return true; } });
      PushManager.prototype.subscribe = async function () { localStorage.setItem("prueba.sub", "1"); return sub(); };
      PushManager.prototype.getSubscription = async function () { return localStorage.getItem("prueba.sub") ? sub() : null; };
    }, ENDPOINT);
  }
  // Anota cuándo termina cada showNotification de la página, sin cambiar lo que hace (ver esperarAviso)
  await ctx.addInitScript(() => {
    if (!self.ServiceWorkerRegistration) return;
    const mostrar = ServiceWorkerRegistration.prototype.showNotification;
    window.__avisos = [];
    ServiceWorkerRegistration.prototype.showNotification = function (titulo, op) {
      return mostrar.call(this, titulo, op).then(
        r => { window.__avisos.push({ titulo }); return r; },
        e => { window.__avisos.push({ titulo, error: String(e && e.message || e) }); throw e; });
    };
  });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", e => errores.push(e.message));
  p.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  await p.evaluate(() => navigator.serviceWorker.ready);
  return { ctx, p, errores };
}
const avisosDelSistema = p => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => ({ titulo: n.title, cuerpo: n.body, fijo: n.requireInteraction, tag: n.tag })));
async function esperarAviso(p, titulo) {
  // Si getNotifications() pregunta mientras el aviso apenas se está mostrando, Chromium lo da por cerrado y lo borra
  // (platform_notification_context_impl.cc): primero se espera a que el showNotification de la app termine
  let mostrado = null;
  for (let i = 0; i < 50 && !mostrado; i++) {
    mostrado = await p.evaluate(t => (window.__avisos || []).find(a => a.titulo === t) || null, titulo);
    if (!mostrado) await new Promise(r => setTimeout(r, 100));
  }
  if (!mostrado || mostrado.error) return { error: mostrado ? mostrado.error : "la app no terminó de mostrarlo" };
  for (let i = 0; i < 40; i++) {
    const a = (await avisosDelSistema(p)).find(x => x.titulo === titulo);
    if (a) return a;
    await new Promise(r => setTimeout(r, 100));
  }
  return null;
}
const leerBase = (p, almacen) => p.evaluate(a => new Promise(r => {
  const q = indexedDB.open("ucoral-avisos");
  q.onsuccess = () => { const t = q.result.transaction(a), s = t.objectStore(a), k = s.getAllKeys(), v = s.getAll(); t.oncomplete = () => { q.result.close(); r(k.result.map((x, i) => [x, v.result[i]])); }; };
}), almacen);
async function nuevaIdea(p, texto, campo) {
  await p.click("#fab");
  await p.click('#menuNuevo [data-nuevo="idea"]');
  await p.fill("#edTexto", texto);
  await p.selectOption("#edRecordar", "fijo");
  await p.fill("#edRecordarFecha", campo);
}

try {
  // ===== 1. Con Ucoral abierta: suena a la hora exacta =====
  {
    const { ctx, p, errores } = await abrir({ hora: new Date("2026-12-08T10:15:00-05:00") });
    await nuevaIdea(p, "Llevar calculadora", "2026-12-08T10:17");
    ok(/Te aviso hoy, 10:17/.test(await p.textContent("#edRecordarTexto")), "El editor dice cuándo va a avisar: " + await p.textContent("#edRecordarTexto"));
    await p.waitForTimeout(800);   // se guarda (el editor sigue abierto)
    await ctx.clock.runFor(60000 + 57000);
    ok(await p.$eval("#aviso", a => a.hidden || !/calculadora/.test(a.textContent)), "Un segundo antes, todavía no suena");
    await ctx.clock.runFor(3000);
    await p.waitForFunction(() => /Recordatorio: Llevar calculadora/.test(document.getElementById("avisoTexto").textContent) && !document.getElementById("aviso").hidden, null, { timeout: 3000 }).catch(() => {});
    ok(/Recordatorio: Llevar calculadora/.test(await p.textContent("#avisoTexto")) && await p.isVisible("#aviso"), "A su hora suena dentro de la app (antes revisaba cada 20 s)");
    const aviso = await esperarAviso(p, "Llevar calculadora");
    ok(aviso && aviso.fijo, "…y como aviso del sistema, que se queda hasta que lo cierres " + JSON.stringify(aviso));
    await ctx.clock.runFor(15000);
    ok(await p.isVisible("#aviso"), "El aviso dentro de la app sigue a la vista 15 s después");
    const avisados = await leerBase(p, "avisados");
    ok(avisados.length === 1 && avisados[0][1] === new Date("2026-12-08T10:17:00-05:00").getTime(), "Queda anotado que ya avisó (para no repetirlo)");
    await p.keyboard.press("Escape");

    // Lo programado se guarda ya con su texto, para que sw.js lo pueda mostrar con la app cerrada
    await p.click("#fab");
    await p.click('#menuNuevo [data-nuevo="entrega"]');
    await p.fill("#edTitulo", "Ensayo de inglés");
    await p.fill("#edFechaLimite", "2026-12-09T11:00");
    await p.selectOption("#edRecordar", "a60");
    await p.waitForTimeout(800);
    await ctx.clock.runFor(1000);
    const programados = (await leerBase(p, "programados")).map(([, v]) => v);
    const ensayo = programados.find(x => /Ensayo/.test(x.titulo));
    ok(ensayo && ensayo.titulo === "Tarea: Ensayo de inglés" && /Se entrega hoy, 11:00/.test(ensayo.cuerpo) && ensayo.t === new Date("2026-12-09T10:00:00-05:00").getTime(),
      "Lo que falta por sonar queda listo con su texto, contado desde la hora en que suena: " + JSON.stringify(ensayo));
    await p.keyboard.press("Escape");

    // Sin servidor configurado, Ajustes no ofrece push y explica las opciones
    await p.click("#btnAjustes");
    ok(await p.$eval("#ajPush", e => e.hidden) && /app de Android/.test(await p.textContent("#ajAvisosNota")), "Sin servidor, Ajustes explica cómo recibir avisos con la app cerrada");
    ok(!errores.length, "Sin errores con la app abierta" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }

  // ===== 2. Con Ucoral cerrada: avisos push =====
  {
    const { ctx, p, errores } = await abrir({ conServidor: true });
    // Un recordatorio para el minuto que sigue (hora real: el service worker no usa el reloj de mentira).
    // Tiene que quedar entre 25 s y 1 min adelante: más cerca, suena dentro de la app antes de activar los avisos push;
    // más lejos, sw.js todavía no lo muestra. Si falta poco para que cambie el minuto, se espera a que cambie.
    const reloj = new Date(), seg = reloj.getSeconds() + reloj.getMilliseconds() / 1000;
    if (seg > 35) await new Promise(r => setTimeout(r, (60 - seg) * 1000 + 300));
    const campo = await p.evaluate(() => { const d = new Date(Date.now() + 60000); d.setSeconds(0, 0); const z = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; });
    const cuando = await p.evaluate(c => new Date(c).getTime(), campo);
    await nuevaIdea(p, "Mandar la tarea de cálculo", campo);
    await p.keyboard.press("Escape");
    await p.click("#btnAjustes");
    ok(await p.isVisible("#ajPush") && /con la app cerrada/.test(await p.textContent("#ajAvisosNota")), "Con servidor, Ajustes ofrece «Avisarme aunque Ucoral esté cerrada»");
    await p.check("#ajPushActivo");
    await p.waitForFunction(() => /te aviso aunque Ucoral esté cerrada/.test(document.getElementById("avisoTexto").textContent));
    let a = agenda();
    ok(a.length === 1 && a[0].e === ENDPOINT && a[0].h.includes(cuando), "Al activarlo, el servidor recibe la hora del aviso");
    ok(!KV.get("avisos:agenda").includes("cálculo") && !KV.get("avisos:agenda").includes("Mandar"), "…y nada del texto del recordatorio");
    await p.keyboard.press("Escape");

    // Otro recordatorio: la hora nueva llega sola al servidor
    await nuevaIdea(p, "Comprar cuaderno", "2030-01-15T09:00");
    await p.keyboard.press("Escape");
    for (let i = 0; i < 40 && (agenda()[0]?.h.length || 0) < 2; i++) await new Promise(r => setTimeout(r, 100));
    ok(agenda()[0]?.h.length === 2, "Al agregar otro recordatorio, su hora se manda sola");

    // A la hora, el servidor despierta al aparato…
    const llegadas = [];
    const res = await mandarAvisos(env, cuando, async (url, op) => { llegadas.push({ url, op }); return new Response(null, { status: 201 }); });
    ok(res.mandados === 1 && llegadas[0].url === ENDPOINT && llegadas[0].op.body === "", "A la hora, el servidor manda un push vacío a ese aparato");

    // …y con Ucoral cerrada, sw.js arma el aviso con lo guardado en el aparato
    const cdp = await ctx.newCDPSession(p);
    const registro = new Promise(r => cdp.on("ServiceWorker.workerRegistrationUpdated", e => { if (e.registrations.length) r(e.registrations[0]); }));
    await cdp.send("ServiceWorker.enable");
    const { registrationId } = await registro;
    const otra = await ctx.newPage();
    await otra.goto("about:blank");
    await p.close();
    const cdp2 = await ctx.newCDPSession(otra);
    await cdp2.send("ServiceWorker.enable");
    const origen = new URL(APP).origin;
    await cdp2.send("ServiceWorker.deliverPushMessage", { origin: origen, registrationId, data: "" });
    await otra.waitForTimeout(1000);
    await cdp2.send("ServiceWorker.deliverPushMessage", { origin: origen, registrationId, data: "" });
    await otra.waitForTimeout(1000);
    const vista = await ctx.newPage();
    await vista.goto(APP + "ver.html");
    const sistema = await avisosDelSistema(vista);
    ok(sistema.filter(x => x.titulo === "Mandar la tarea de cálculo").length === 1 && sistema[0].fijo, "Con Ucoral cerrada, el aviso llega con su texto, una sola vez: " + JSON.stringify(sistema));

    // Desactivar borra el aparato del servidor
    const de = await ctx.newPage();
    await de.goto(APP);
    await de.waitForFunction(() => document.documentElement.dataset.listo === "1");
    await de.click("#btnAjustes");
    ok(await de.isChecked("#ajPushActivo"), "La casilla recuerda que está activado");
    await de.uncheck("#ajPushActivo");
    await de.waitForFunction(() => /Ya no te aviso con Ucoral cerrada/.test(document.getElementById("avisoTexto").textContent));
    ok(agenda().length === 0, "Al desactivarlo, el servidor olvida ese aparato");
    ok(!errores.length, "Sin errores con los avisos push" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }
} catch (e) {
  fallos++;
  console.log("✗ La prueba se detuvo: " + (e && e.message ? e.message.split("\n").slice(0, process.env.DETALLE ? 30 : 1).join("\n") : e));
} finally {
  await navegador.close();
  servidor.close();
}

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
