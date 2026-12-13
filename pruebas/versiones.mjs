// Dos aparatos cambian el mismo apunte sin internet y luego se sincronizan con Drive (de mentira): se guardan las dos
// versiones. El que sincroniza al último conserva lo suyo y lo del otro llega como «(otra versión)»; después de otra
// vuelta los dos quedan iguales y no se duplica nada. También: si solo uno cambió, gana ese aunque su reloj vaya atrasado.
// Uso: node pruebas/versiones.mjs
import { chromium } from "playwright";
import http from "node:http";
import { readFile } from "node:fs/promises";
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

// Google y Drive de mentira (como en pruebas/humo.mjs): un solo archivo en la carpeta oculta de la app
const DRIVE = new Map();
let siguienteId = 1;
// Una «carrera»: ninguna subida llega a Drive hasta que los dos aparatos leyeron el archivo. Así los dos leen lo mismo
// y la segunda subida pisa a la primera, como pasa si los dos guardan en el mismo segundo (Drive no avisa)
let carrera = null;
function nuevaCarrera() {
  let soltar;
  const c = { lecturas: 0, subidas: 0, listo: new Promise(r => { soltar = r; }) };
  c.leyo = () => { if (++c.lecturas >= 2) soltar(); };
  c.esperarSubidas = async n => { for (let i = 0; i < 300 && c.subidas < n; i++) await new Promise(r => setTimeout(r, 50)); return c.subidas >= n; };
  return c;
}
async function conectarGoogleFalso(ctx) {
  await ctx.route("**/js/config.js", r => r.fulfill({ contentType: "text/javascript", body: 'export const GOOGLE_CLIENT_ID = "prueba.apps.googleusercontent.com";\nexport const SERVIDOR_COMPARTIR = "";\nexport const APOYO_URL = "";' }));
  await ctx.route("https://accounts.google.com/gsi/client", r => r.fulfill({ contentType: "text/javascript", body: `
    window.google = { accounts: { oauth2: {
      initTokenClient(cfg) { return { requestAccessToken() { setTimeout(() => cfg.callback({ access_token: "token-prueba", expires_in: 3600 }), 20); } }; },
      hasGrantedAllScopes() { return true; }, revoke(t, cb) { cb && cb(); }
    } } };` }));
  await ctx.route("https://www.googleapis.com/**", async r => {
    const req = r.request(), url = new URL(req.url()), m = req.method();
    const json = (o, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(o) });
    if (url.pathname === "/oauth2/v3/userinfo") return json({ email: "alumna@uni.ejemplo.mx" });
    if (url.pathname === "/drive/v3/files" && m === "GET") return json({ files: [...DRIVE.keys()].reverse().map(id => ({ id })) });
    let id = (url.pathname.match(/\/files\/([^/]+)$/) || [])[1];
    if (url.pathname === "/upload/drive/v3/files" && m === "POST") {
      const partes = req.postData().split(/--ucoral[a-z0-9]+/);
      id = "archivo" + siguienteId++;
      DRIVE.set(id, partes[2].split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, ""));
      return json({ id });
    }
    if (!id || !DRIVE.has(id)) return json({ error: "no existe" }, 404);
    if (m === "GET") { const c = carrera, cuerpo = DRIVE.get(id); if (c) c.leyo(); return r.fulfill({ status: 200, contentType: "application/json", body: cuerpo }); }
    if (m === "PATCH") {
      const c = carrera, cuerpo = req.postData();
      if (c) await c.listo;
      DRIVE.set(id, cuerpo);
      if (c) c.subidas++;
      return json({ id });
    }
    return json({ error: "?" }, 400);
  });
}

const navegador = await chromium.launch();
const errores = [];
async function abrir(ancho) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: 820 }, isMobile: ancho < 700, hasTouch: ancho < 700, locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce" });
  await conectarGoogleFalso(ctx);
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return { ctx, p };
}
const esperarNube = (p, estado) => p.waitForFunction(e => document.getElementById("btnNube").dataset.estado === e, estado, { timeout: 15000 }).then(() => true, () => false);
// Toca «Sincronizar» y espera a que termine ESA vuelta, no una de antes (si ya decía «al día», esperar ese estado no basta):
// se anota cada estado de la nube desde antes de tocar
async function guardarAhora(p) {
  await p.click("#btnNube");
  await p.waitForSelector("#dlgCuenta[open]");
  await p.evaluate(() => {
    const b = document.getElementById("btnNube");
    window.estadosNube = [];
    window.observaNube = window.observaNube || new MutationObserver(() => window.estadosNube.push(b.dataset.estado));
    window.observaNube.observe(b, { attributes: true, attributeFilter: ["data-estado"] });
  });
  await p.click("#cuSincronizar");
  const listo = await p.waitForFunction(() => { const e = window.estadosNube, i = e.lastIndexOf("sincronizando"); return i >= 0 && e.indexOf("al-dia", i) > i; }, null, { timeout: 15000 }).then(() => true, () => false);
  await p.keyboard.press("Escape");
  return listo;
}
const titulos = p => p.$$eval("#lista .tarjeta h3", hs => hs.map(h => h.textContent.trim()).sort());
async function cambiarTitulo(p, de, a) {
  const id = await p.$$eval("#lista .tarjeta", (ts, de) => ts.find(t => t.querySelector("h3").textContent.trim() === de)?.querySelector("[data-abrir]").dataset.abrir, de);
  await p.click(`#lista [data-abrir="${id}"]`);
  await p.fill("#edTitulo", a);
  await p.click("#edCerrar");
  await p.waitForSelector("#editor", { state: "hidden" });
}
const avisoCon = (p, re) => p.waitForFunction(fuente => new RegExp(fuente).test(document.getElementById("aviso").textContent), re.source, { timeout: 5000 }).then(() => true, () => false);

let compu, celu;
try {
  const { ctx: c1, p: p1 } = await abrir(1280);
  const { ctx: c2, p: p2 } = await abrir(390);
  compu = p1; celu = p2;

  // En la compu: un apunte y la cuenta
  await compu.fill("#rapidaTexto", "Plan del proyecto");
  await compu.press("#rapidaTexto", "Enter");
  await compu.$eval("#lista [data-abrir]", b => b.click());   // una idea sin título se abre tocando la tarjeta
  await compu.fill("#edTitulo", "Plan del proyecto");
  await compu.click("#edCerrar");
  await compu.click("#btnNube");
  await compu.click("#cuEntrar");
  await compu.fill("#cuFrase1", "mi gato come mango");
  await compu.fill("#cuFrase2", "mi gato come mango");
  await compu.check("#cuEntiendo");
  await compu.click("#cuCrear");
  ok(await esperarNube(compu, "al-dia"), "La compu guarda en Drive");
  await compu.keyboard.press("Escape");

  // El celular entra con la misma frase y recibe el apunte
  await celu.click("#btnNube");
  await celu.click("#cuEntrar");
  await celu.fill("#cuFrase", "mi gato come mango");
  await celu.click("#cuAbrir");
  ok(await esperarNube(celu, "al-dia"), "El celular abre la nube con la misma frase");
  await celu.keyboard.press("Escape");
  ok((await titulos(celu)).includes("Plan del proyecto"), "Al celular le llega el apunte");

  // Sin internet, cada uno cambia el mismo apunte; la compu vuelve primero a tener internet y después el celular
  await c1.setOffline(true); await c2.setOffline(true);
  await cambiarTitulo(compu, "Plan del proyecto", "Plan del proyecto (lo de la compu)");
  await cambiarTitulo(celu, "Plan del proyecto", "Plan del proyecto (lo del celular)");
  await c1.setOffline(false);
  ok(await guardarAhora(compu), "La compu vuelve a tener internet y sube su versión");
  await c2.setOffline(false);
  ok(await guardarAhora(celu), "El celular sincroniza después");
  let t = await titulos(celu);
  ok(t.includes("Plan del proyecto (lo del celular)") && t.includes("Plan del proyecto (lo de la compu) (otra versión)") && t.length === 2,
    "El celular conserva lo suyo y lo de la compu llega como «(otra versión)»: " + JSON.stringify(t));
  ok(await avisoCon(celu, /dos aparatos/), "Avisa que se guardaron las dos versiones: " + await celu.textContent("#aviso"));

  ok(await guardarAhora(compu), "La compu sincroniza otra vez");
  t = await titulos(compu);
  ok(t.includes("Plan del proyecto (lo del celular)") && t.includes("Plan del proyecto (lo de la compu) (otra versión)") && t.length === 2,
    "La compu queda igual que el celular, sin perder nada: " + JSON.stringify(t));

  // Otra vuelta: nada se duplica
  await guardarAhora(celu); await guardarAhora(compu); await guardarAhora(celu);
  ok(JSON.stringify(await titulos(celu)) === JSON.stringify(await titulos(compu)) && (await titulos(celu)).length === 2, "Después de más vueltas los dos siguen iguales y no se duplica nada");

  // Si solo uno lo cambia, gana ese, aunque su reloj vaya atrasado (aquí, un día)
  await c2.clock.install({ time: Date.now() - 864e5 });
  await celu.reload();
  await celu.waitForFunction(() => document.documentElement.dataset.listo === "1");
  await cambiarTitulo(celu, "Plan del proyecto (lo del celular)", "Plan final");
  ok(await guardarAhora(celu), "El celular, con el reloj un día atrasado, sube su cambio");
  ok(await guardarAhora(compu), "La compu sincroniza");
  t = await titulos(compu);
  ok(t.includes("Plan final") && !t.includes("Plan del proyecto (lo del celular)"), "A la compu le llega el cambio aunque tenga fecha más vieja: " + JSON.stringify(t));
  ok(JSON.stringify(await titulos(celu)) === JSON.stringify(t), "Los dos quedan iguales: " + JSON.stringify(await titulos(celu)));

  // Los dos guardan al mismo tiempo, cada uno en un apunte distinto: Drive no avisa y lo que llega al último pisa lo otro.
  // Nada se pierde: el que quedó pisado lo nota (su marca no está en la nube) y vuelve a subir lo suyo
  carrera = nuevaCarrera();
  await cambiarTitulo(compu, "Plan final", "Plan final (compu)");
  await cambiarTitulo(celu, "Plan del proyecto (lo de la compu) (otra versión)", "Ideas del celular");
  ok(await carrera.esperarSubidas(2), "Los dos leen la nube y suben al mismo tiempo (lo del celular pisa lo de la compu)");
  carrera = null;
  ok(await esperarNube(compu, "al-dia") && await esperarNube(celu, "al-dia"), "Los dos terminan su vuelta");
  ok(await guardarAhora(compu), "La compu sincroniza");
  ok(await guardarAhora(celu), "El celular sincroniza");
  const tc = await titulos(compu), tt = await titulos(celu);
  ok(tc.includes("Plan final (compu)") && tt.includes("Plan final (compu)"), "Lo de la compu no se pierde aunque el celular lo pisó en Drive: " + JSON.stringify(tc));
  ok(tc.includes("Ideas del celular") && tc.length === 2 && JSON.stringify(tt) === JSON.stringify(tc), "Lo del celular tampoco, y los dos quedan iguales, sin copias de más: " + JSON.stringify(tt));
  await c1.close(); await c2.close();
} catch (e) {
  ok(false, "La prueba no terminó: " + e.message.split("\n")[0]);
  if (process.env.DEPURAR) { console.log(e.stack); await compu?.screenshot({ path: "/tmp/ver-compu.png" }); await celu?.screenshot({ path: "/tmp/ver-celu.png" }); }
}
// En la app de Android todavía no se puede entrar con Google (Google no deja iniciar sesión en una ventana dentro de una
// app): lo dice claro en lugar de ofrecer un botón que falla
{
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 820 }, isMobile: true, hasTouch: true, locale: "es-MX", serviceWorkers: "block", reducedMotion: "reduce" });
  await conectarGoogleFalso(ctx);
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; });
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  await p.click("#btnNube");
  await p.waitForSelector("#dlgCuenta[open]");
  ok(await p.$eval("#cuEntrar", b => b.disabled) && await p.isVisible("#cuSoloWeb") && await p.isHidden("#cuSinConfigurar"),
    "En la app de Android no ofrece «Entrar con Google» (aún no se puede) y dice cómo usar la nube: " + await p.textContent("#cuSoloWeb").catch(() => "(no hay aviso)"));
  await ctx.close();
}
ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
web.close();
console.log(`\n${total - fallos} de ${total} bien`);
if (fallos) process.exit(1);
