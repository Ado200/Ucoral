// Ucoral Plus (apoyo voluntario): el enlace para apoyar a quien hace Ucoral, en Ajustes.
// 1. En Node: qué enlaces se aceptan (solo https) y cómo se llama el sitio al que llevan.
// 2. En un navegador de verdad (Chromium): sin enlace no aparece nada; con enlace aparece «Apoyar a Ucoral», que abre esa
//    página aparte (sin decirle de dónde vienes); con un enlace raro o en la app de Android, no aparece.
// Uso: node pruebas/apoyo.mjs   (CAPTURAS=carpeta para guardar capturas)
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { enlaceApoyo, sitioDe } from "../js/apoyo.js";
import { APOYO_URL } from "../js/config.js";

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

// ---------- 1. Sin navegador ----------
ok(APOYO_URL === "", "En el repositorio el enlace viene vacío: cada quien pone el suyo");
ok(enlaceApoyo("https://ko-fi.com/ejemplo") === "https://ko-fi.com/ejemplo" && enlaceApoyo("  https://github.com/sponsors/ejemplo  ") === "https://github.com/sponsors/ejemplo",
  "Acepta un enlace https (aunque traiga espacios)");
ok(["", null, "ko-fi.com/ejemplo", "http://ko-fi.com/ejemplo", "javascript:alert(1)", "data:text/html,hola", "https://usuario:clave@ko-fi.com/x", "https://localhost/x"].every(u => enlaceApoyo(u) === ""),
  "Rechaza lo que no es un enlace https de verdad (sin https, javascript:, data:, con usuario y contraseña o sin dominio)");
ok(sitioDe("https://github.com/sponsors/ejemplo") === "GitHub Sponsors" && sitioDe("https://ko-fi.com/ejemplo") === "Ko-fi" && sitioDe("https://www.buymeacoffee.com/ejemplo") === "Buy Me a Coffee"
  && sitioDe("https://www.paypal.me/ejemplo") === "PayPal" && sitioDe("https://liberapay.com/ejemplo") === "Liberapay" && sitioDe("https://mi-sitio.example.com/apoyo") === "mi-sitio.example.com",
  "Dice a qué sitio lleva (GitHub Sponsors, Ko-fi, Buy Me a Coffee, PayPal, Liberapay… o el dominio)");

// ---------- 2. En el navegador ----------
const KOFI = "https://ko-fi.com/ejemplo";
const navegador = await chromium.launch();
const errores = [];
const CONFIG_DE_ANTES = 'export const GOOGLE_CLIENT_ID = "";\nexport const SERVIDOR_COMPARTIR = "";\n';   // sin APOYO_URL
async function abrir({ enlace = null, nativa = false, telefono = false, oscuro = false, configDeAntes = false } = {}) {
  const ctx = await navegador.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1200, height: 900 }, ...(telefono ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    locale: "es-MX", timezoneId: "America/Cancun", serviceWorkers: "block", reducedMotion: "reduce", colorScheme: oscuro ? "dark" : "light"
  });
  if (configDeAntes) await ctx.route("**/js/config.js", r => r.fulfill({ status: 200, contentType: "text/javascript", body: CONFIG_DE_ANTES }));
  if (enlace !== null) await ctx.route("**/js/config.js", async r => {
    const texto = (await readFile(join(RAIZ, "js/config.js"), "utf8")).replace(/APOYO_URL = ""/, `APOYO_URL = ${JSON.stringify(enlace)}`);
    await r.fulfill({ status: 200, contentType: "text/javascript", body: texto });
  });
  if (nativa) await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; });
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push(e.message));
  await p.goto(APP);
  // Si la app no arranca (por ejemplo, un js/config.js que rompe los módulos), se cuenta como falla y no detiene todo
  const listo = await p.waitForFunction(() => document.documentElement.dataset.listo === "1", null, { timeout: 15000 }).then(() => true, () => false);
  if (listo) {
    await p.click("#btnAjustes");
    await p.waitForSelector("#dlgAjustes[open]");
  }
  return { ctx, p, listo };
}
const visible = p => p.$eval("#ajApoyo", s => !s.hidden && s.getBoundingClientRect().height > 0);

{
  const { ctx, p } = await abrir();
  ok(!(await visible(p)), "Sin enlace en js/config.js, Ajustes no muestra nada de Ucoral Plus");
  await ctx.close();
}
{
  const { ctx, p, listo } = await abrir({ configDeAntes: true });
  ok(listo && !(await visible(p)), "Con un js/config.js de antes (sin APOYO_URL), Ucoral abre igual y no muestra nada de Plus");
  await ctx.close();
}
{
  const { ctx, p } = await abrir({ enlace: KOFI });
  ok(await visible(p), "Con enlace, Ajustes muestra «Ucoral Plus»");
  const a = await p.$eval("#ajApoyoEnlace", a => ({ href: a.href, target: a.target, rel: a.rel, texto: a.textContent.trim() }));
  ok(a.href === KOFI && a.target === "_blank" && a.texto === "Apoyar a Ucoral", "El botón «Apoyar a Ucoral» lleva al enlace, en otra pestaña");
  ok(/noopener/.test(a.rel) && /noreferrer/.test(a.rel), "Y se abre aparte: la página de apoyo no puede tocar Ucoral ni sabe desde dónde vienes");
  const texto = await p.$eval("#ajApoyo", s => s.textContent);
  ok(/gratis/.test(texto) && /voluntario/.test(texto) && /Se abre Ko-fi en tu navegador/.test(texto) && /no sabe si apoyaste/.test(texto),
    "Explica que todo sigue gratis, que es voluntario, a qué sitio lleva y que Ucoral no sabe si apoyaste");
  // Tocarlo abre la página de apoyo en otra pestaña, sin decirle de dónde vienes
  let referer = "sin pedir";
  await ctx.route(KOFI, async r => { referer = r.request().headers().referer || ""; await r.fulfill({ status: 200, contentType: "text/html", body: "<title>Ko-fi</title>Gracias" }); });
  const [nueva] = await Promise.all([ctx.waitForEvent("page"), p.click("#ajApoyoEnlace")]);
  await nueva.waitForLoadState();
  ok(nueva.url() === KOFI && referer === "" && await nueva.evaluate(() => window.opener === null), "Al tocarlo se abre la página de apoyo en otra pestaña, sin opener ni referer");
  ok(await p.$("#dlgAjustes[open]") && await p.evaluate(() => location.href).then(u => u.startsWith(APP)), "Ucoral se queda donde estaba");
  await ctx.close();
}
{
  const { ctx, p } = await abrir({ enlace: "https://github.com/sponsors/ejemplo" });
  ok(await visible(p) && await p.$eval("#ajApoyoSitio", e => e.textContent) === "GitHub Sponsors", "Con GitHub Sponsors dice «Se abre GitHub Sponsors»");
  await ctx.close();
}
for (const raro of ["javascript:alert(1)", "http://ko-fi.com/ejemplo"]) {
  const { ctx, p } = await abrir({ enlace: raro });
  ok(!(await visible(p)) && await p.$eval("#ajApoyoEnlace", a => a.getAttribute("href")) === "#", `Con un enlace que no es https (${raro.split(":")[0]}:) no aparece`);
  await ctx.close();
}
{
  const { ctx, p } = await abrir({ enlace: KOFI, nativa: true });
  ok(!(await visible(p)), "En la app de Android no aparece (Google Play no deja llevar a pagos fuera de su sistema)");
  await ctx.close();
}
// Cómo se ve en el teléfono, claro y oscuro
for (const oscuro of [false, true]) {
  const { ctx, p } = await abrir({ enlace: KOFI, telefono: true, oscuro });
  ok(await visible(p), `En el teléfono (${oscuro ? "oscuro" : "claro"}) también aparece`);
  const caja = await p.$eval("#ajApoyoEnlace", a => { const r = a.getBoundingClientRect(); return { alto: r.height, ancho: r.width, subrayado: getComputedStyle(a).textDecorationLine }; });
  ok(caja.alto >= 44 && caja.subrayado === "none", "El botón se ve como los demás de Ajustes: de buen tamaño para el dedo y sin subrayado de enlace");
  if (CAPTURAS) {
    // La pantalla entera (un recorte de la sección pierde el desenfoque del fondo de Ajustes)
    await p.$eval("#ajApoyo", e => e.scrollIntoView({ block: "end" }));
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await p.screenshot({ path: join(CAPTURAS, `plus-ajustes${oscuro ? "-oscuro" : ""}.png`) });
  }
  await ctx.close();
}
ok(!errores.length, "Sin errores en la página" + (errores.length ? ": " + errores.join(" | ") : ""));

await navegador.close();
web.close();
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
