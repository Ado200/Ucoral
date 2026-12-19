// Abrir el Diario con la huella, en un navegador de verdad (Chromium):
// 1. Sin lector en el aparato: todo sigue igual que con solo PIN.
// 2. En el navegador (WebAuthn) con un lector de huella de mentira (el autenticador virtual de Chromium):
//    ponerla, abrir, que no se abra si el aparato no reconoce a la persona, que el PIN siga sirviendo y quitarla.
// 3. En la app de Android, con el lector del teléfono de mentira (el plugin NativeBiometric de Capacitor):
//    se pide sola al volver a la app, cancelar no la repite, y cada error se explica.
// Uso: node pruebas/huella.mjs        (con CAPTURAS=carpeta, además guarda capturas para el PR)
// Necesita Playwright: npm install --no-save --no-package-lock playwright && npx playwright install chromium
import { chromium } from "playwright";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const RESULTADOS = join(RAIZ, "pruebas", "resultados");
const CAPTURAS = process.env.CAPTURAS || "";
const BASE = "/Ucoral/";
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".woff2": "font/woff2" };

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(BASE)) { res.writeHead(404); return res.end(); }
  let ruta = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
  if (ruta.endsWith("/")) ruta += "index.html";
  if (ruta.includes("..")) { res.writeHead(400); return res.end(); }
  try {
    const cuerpo = await readFile(join(RAIZ, ruta));
    res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream" });
    res.end(cuerpo);
  } catch { res.writeHead(404); res.end("No existe"); }
});
await new Promise(r => servidor.listen(0, "127.0.0.1", r));
// WebAuthn no acepta direcciones IP: la página se abre como «localhost»
const ORIGEN = "http://localhost:" + servidor.address().port;
const APP = ORIGEN + BASE;

let fallos = 0, total = 0;
await mkdir(RESULTADOS, { recursive: true });
async function ok(cond, mensaje, pagina) {
  total++;
  if (cond) { console.log("✓ " + mensaje); return; }
  fallos++;
  console.log("✗ " + mensaje);
  if (pagina) await pagina.screenshot({ path: join(RESULTADOS, "huella-fallo-" + total + ".png") }).catch(() => {});
}
async function captura(p, nombre, selector = null) {
  if (!CAPTURAS) return;
  await mkdir(CAPTURAS, { recursive: true });
  await pintado(p);
  if (selector) await p.locator(selector).screenshot({ path: join(CAPTURAS, nombre + ".jpg"), quality: 88 });
  else await p.screenshot({ path: join(CAPTURAS, nombre + ".jpg"), quality: 88 });
}
const pintado = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const esperar = ms => new Promise(r => setTimeout(r, ms));

const navegador = await chromium.launch();

// La app «se oculta» y «vuelve» como cuando cambias de app (Chromium sin pantalla no lo hace solo)
function visibilidadDeMentira() {
  window.__visible = true;
  Object.defineProperty(Document.prototype, "hidden", { configurable: true, get() { return !window.__visible; } });
  Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get() { return window.__visible ? "visible" : "hidden"; } });
}
const ocultar = p => p.evaluate(() => { window.__visible = false; document.dispatchEvent(new Event("visibilitychange")); });
const mostrar = p => p.evaluate(() => { window.__visible = true; document.dispatchEvent(new Event("visibilitychange")); });

// El lector del teléfono de mentira, con la misma forma que el plugin de Capacitor (los errores traen su código)
function telefonoDeMentira(lector) {
  const bio = window.__bio = { llamadas: [], respuestas: [], pendiente: null };
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => "android",
    Plugins: {
      NativeBiometric: {
        isAvailable: async op => { bio.llamadas.push({ metodo: "isAvailable", op }); return lector; },
        verifyIdentity: op => new Promise((bien, mal) => {
          bio.llamadas.push({ metodo: "verifyIdentity", op });
          const responder = r => r === "ok" ? bien() : mal(Object.assign(new Error("Error del lector"), { code: String(r) }));
          const r = bio.respuestas.length ? bio.respuestas.shift() : "ok";
          if (r === "espera") bio.pendiente = responder; else setTimeout(() => responder(r), 30);
        })
      }
    }
  };
}
const pedidas = p => p.evaluate(() => window.__bio.llamadas.filter(l => l.metodo === "verifyIdentity"));

async function abrir({ ancho = 1280, alto = 860, lector = false, telefono = null, oscuro = false } = {}) {
  const ctx = await navegador.newContext({
    viewport: { width: ancho, height: alto }, isMobile: ancho < 700, hasTouch: ancho < 700,
    deviceScaleFactor: CAPTURAS ? 2 : 1, colorScheme: oscuro ? "dark" : "light", locale: "es-MX",
    serviceWorkers: "block", reducedMotion: "reduce"
  });
  await ctx.addInitScript(visibilidadDeMentira);
  if (telefono) await ctx.addInitScript(telefonoDeMentira, telefono);
  const p = await ctx.newPage();
  const errores = [], fuera = [];
  p.on("pageerror", e => errores.push(e.message));
  p.on("console", m => { if (m.type() === "error") errores.push(m.text()); });
  p.on("request", r => { if (!r.url().startsWith(ORIGEN) && !r.url().startsWith("data:")) fuera.push(r.url()); });
  p.on("dialog", d => d.accept());
  let cdp = null, autenticador = null;
  if (lector) {
    // Un lector de huella del aparato: «internal» = de la plataforma, y revisa a la persona (UV)
    cdp = await ctx.newCDPSession(p);
    await cdp.send("WebAuthn.enable", { enableUI: false });
    ({ authenticatorId: autenticador } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true
    } }));
  }
  await p.goto(APP);
  await p.waitForFunction(() => document.documentElement.dataset.listo === "1");
  return { ctx, p, errores, fuera, cdp, autenticador };
}

// Al Diario como lo haría una persona: en el celular desde la barra de abajo; en la computadora, desde la barra lateral
async function irAlDiario(p) {
  if (await p.isVisible('#barraInferior [data-ir="diario"]')) await p.click('#barraInferior [data-ir="diario"]');
  else { await p.click('#filtros [data-vista="diario"]'); await p.mouse.move(p.viewportSize().width - 4, 140); }
  await p.waitForSelector("#lista .diario");
}
async function ponerPin(p, pin = "1234") {
  await p.click('[data-diario-pin="crear"]');
  await p.fill("#diario-pin1", pin);
  await p.fill("#diario-pin2", pin);
  await p.click('#diario-nuevo-pin button[type="submit"]');
  await p.waitForSelector(".diario-proteccion .diario-nota-proteccion");
}
const texto = (p, sel) => p.$eval(sel, e => e.textContent.replace(/\s+/g, " ").trim()).catch(() => "");
const abierto = p => p.isVisible("#diario-texto");
const bloqueado = p => p.isVisible("#diario-desbloquear");
const guardada = p => p.evaluate(() => JSON.parse(localStorage.getItem("ucoral.diario.huella") || "null"));
const aB64url = b64 => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

try {
  // ===== 1. Sin lector: como antes, solo PIN =====
  {
    const { ctx, p, errores } = await abrir();
    await irAlDiario(p);
    await ok(!/huella/.test(await texto(p, ".diario-proteccion")), "Sin lector, «Protección» no habla de huella", p);
    await ponerPin(p);
    await ok(await abierto(p), "Al poner el PIN, el diario sigue abierto (antes se cerraba en ese momento)", p);
    await ok(/pedirá tu PIN/.test(await texto(p, ".diario-nota-proteccion")), "…y dice cuándo se pedirá: " + await texto(p, ".diario-nota-proteccion"), p);
    await ok(!(await p.$('[data-diario-huella="poner"]')), "Sin lector no ofrece «Abrir también con tu huella»", p);
    await p.click("[data-diario-bloquear]");
    await ok(await bloqueado(p) && !(await p.$("[data-diario-huella-abrir]")), "Bloqueado: solo PIN, sin botón de huella", p);
    await p.fill("#diario-pin", "1234");
    await p.click('#diario-desbloquear button[type="submit"]');
    await p.waitForSelector("#diario-texto");
    await ok(await abierto(p), "El PIN abre el diario", p);
    await ok(!errores.length, "Sin errores sin lector" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }

  // ===== 2. En el navegador, con el lector del aparato (WebAuthn) =====
  {
    const { ctx, p, errores, fuera, cdp, autenticador } = await abrir({ lector: true });
    const llaves = async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId: autenticador })).credentials;
    await irAlDiario(p);
    await ok(/Después podrás abrirlo también con tu huella/.test(await texto(p, ".diario-proteccion")), "Con lector, sin PIN: avisa que después se podrá usar la huella", p);
    await ponerPin(p);
    await ok(await p.isVisible('[data-diario-huella="poner"]'), "Con PIN ofrece «Abrir también con tu huella»", p);
    await p.click('[data-diario-huella="poner"]');
    await p.waitForFunction(() => /próxima vez/.test(document.querySelector(".diario-nota-proteccion")?.textContent || ""));
    const [llave] = await llaves();
    await ok((await llaves()).length === 1 && llave.rpId === "localhost" && !llave.isResidentCredential,
      "Crea una llave solo para Ucoral en este aparato (no queda guardada como llave de acceso): " + JSON.stringify({ rpId: llave?.rpId, residente: llave?.isResidentCredential }));
    const g = await guardada(p);
    await ok(g && g.tipo === "web" && g.id === aB64url(llave.credentialId) && Object.keys(g).sort().join() === "desde,id,tipo",
      "En el aparato solo queda el número de la llave: " + JSON.stringify(Object.keys(g || {})));
    await ok(/se abre con tu huella/.test(await texto(p, ".diario-proteccion .diario-resumen")) && await p.isVisible('[data-diario-huella="quitar"]'),
      "«Protección» dice que se abre con tu huella y deja dejar de usarla", p);
    await captura(p, "huella-proteccion-computadora", ".diario-proteccion");

    await p.click("[data-diario-bloquear]");
    await p.waitForSelector("[data-diario-huella-abrir]");
    await ok(/Abrir con tu huella/.test(await texto(p, "[data-diario-huella-abrir]")) && /O escribe tu PIN/.test(await texto(p, "#diario-desbloquear")),
      "Bloqueado: botón «Abrir con tu huella» y, abajo, el PIN", p);
    // Cada vez que el aparato usa la llave, sube su contador: así se sabe si la pidió
    const usos = async () => (await llaves())[0].signCount;
    const usosAlBloquear = await usos();
    await esperar(600);
    await ok(await usos() === usosAlBloquear && await bloqueado(p), "En el navegador no la pide sola al bloquear (espera tu toque)", p);
    await p.click("[data-diario-huella-abrir]");
    await p.waitForSelector("#diario-texto");
    await ok(await abierto(p) && await usos() === usosAlBloquear + 1, "Con la huella se abre el diario", p);

    await ocultar(p);
    await ok(await bloqueado(p), "Al cambiar de app se vuelve a bloquear", p);
    await mostrar(p);
    await esperar(600);
    await ok(await bloqueado(p) && await usos() === usosAlBloquear + 1, "Al volver, en el navegador tampoco la pide sola", p);

    // El aparato no reconoce a la persona
    await cdp.send("WebAuthn.setUserVerified", { authenticatorId: autenticador, isUserVerified: false });
    await p.click("[data-diario-huella-abrir]");
    await p.waitForFunction(() => /No se abrió/.test(document.querySelector("#diario-desbloquear [role=alert]")?.textContent || ""));
    await ok(await bloqueado(p) && /usa tu PIN/.test(await texto(p, "#diario-desbloquear [role=alert]")), "Si el aparato no reconoce tu huella, sigue bloqueado y lo dice: " + await texto(p, "#diario-desbloquear [role=alert]"), p);
    await ok(await p.isEnabled("[data-diario-huella-abrir]"), "…y se puede volver a intentar", p);
    await p.fill("#diario-pin", "1234");
    await p.click('#diario-desbloquear button[type="submit"]');
    await p.waitForSelector("#diario-texto");
    await ok(await abierto(p), "El PIN sigue abriendo el diario con la huella puesta", p);
    await cdp.send("WebAuthn.setUserVerified", { authenticatorId: autenticador, isUserVerified: true });
    // Otra llave que no es la de Ucoral no sirve (el aparato solo ofrece la que se guardó)
    await cdp.send("WebAuthn.clearCredentials", { authenticatorId: autenticador });
    await p.click("[data-diario-bloquear]");
    await p.click("[data-diario-huella-abrir]");
    await p.waitForFunction(() => /No se abrió/.test(document.querySelector("#diario-desbloquear [role=alert]")?.textContent || ""));
    await ok(await bloqueado(p), "Si la llave ya no está en el aparato, no abre (y queda el PIN)", p);
    await p.fill("#diario-pin", "1234");
    await p.click('#diario-desbloquear button[type="submit"]');
    await p.waitForSelector("#diario-texto");

    // Dejar de usarla
    await p.click('[data-diario-huella="quitar"]');
    await ok(!(await guardada(p)) && /solo se abre con tu PIN/.test(await texto(p, ".diario-nota-proteccion")), "«Dejar de usar tu huella» la borra del aparato", p);
    await p.click("[data-diario-bloquear]");
    await ok(await bloqueado(p) && !(await p.$("[data-diario-huella-abrir]")), "…y el bloqueo vuelve a ser solo con PIN", p);
    await p.fill("#diario-pin", "1234");
    await p.click('#diario-desbloquear button[type="submit"]');
    await p.waitForSelector("#diario-texto");

    // Quitar el PIN también quita la huella (y «Olvidé mi PIN» igual)
    await p.click('[data-diario-huella="poner"]');
    await p.waitForFunction(() => /próxima vez/.test(document.querySelector(".diario-nota-proteccion")?.textContent || ""));
    await p.click('[data-diario-pin="quitar"]');
    await p.fill("#diario-pin-actual", "1234");
    await p.click('#diario-quitar-pin button[type="submit"]');
    await p.waitForSelector('[data-diario-pin="crear"]');
    await ok(!(await guardada(p)) && !(await p.evaluate(() => localStorage.getItem("ucoral.diario.pin"))), "Quitar el PIN también quita la huella", p);
    await ponerPin(p);
    await p.click('[data-diario-huella="poner"]');
    await p.waitForFunction(() => /próxima vez/.test(document.querySelector(".diario-nota-proteccion")?.textContent || ""));
    await p.click("[data-diario-bloquear]");
    await p.click("[data-diario-olvide]");
    await p.waitForSelector("#diario-texto");
    await ok(!(await guardada(p)) && !(await p.evaluate(() => localStorage.getItem("ucoral.diario.pin"))), "«Olvidé mi PIN» también quita la huella", p);
    await ok(!fuera.length, "Nada sale del aparato" + (fuera.length ? ": " + fuera.join(" ") : ""));
    await ok(!errores.length, "Sin errores en el navegador" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }

  // Captura: el diario bloqueado en el celular, con huella
  if (CAPTURAS) {
    const { ctx, p } = await abrir({ ancho: 390, alto: 844, lector: true });
    await irAlDiario(p);
    await ponerPin(p);
    await p.click('[data-diario-huella="poner"]');
    await p.waitForFunction(() => /próxima vez/.test(document.querySelector(".diario-nota-proteccion")?.textContent || ""));
    await p.click("[data-diario-bloquear]");
    await p.waitForSelector("[data-diario-huella-abrir]");
    await p.evaluate(() => window.scrollTo(0, 0));
    await captura(p, "huella-bloqueo-celular");
    await ctx.close();
  }

  // ===== 3. En la app de Android, con el lector del teléfono =====
  {
    const { ctx, p, errores, fuera } = await abrir({ ancho: 390, alto: 844, oscuro: true,
      telefono: { isAvailable: true, strongBiometryIsAvailable: true, biometryType: 3, deviceIsSecure: true, authenticationStrength: 1 } });
    await irAlDiario(p);
    await ponerPin(p);
    await ok(await p.isVisible('[data-diario-huella="poner"]'), "En la app, con lector de huella, se ofrece «Abrir también con tu huella»", p);
    await p.click('[data-diario-huella="poner"]');
    await p.waitForFunction(() => /próxima vez/.test(document.querySelector(".diario-nota-proteccion")?.textContent || ""));
    let llamadas = await pedidas(p);
    await ok(llamadas.length === 1 && llamadas[0].op.title === "Usar tu huella en el Diario" && llamadas[0].op.useFallback === false && llamadas[0].op.negativeButtonText === "Cancelar",
      "Para ponerla, la pide una vez (solo huella, sin el PIN del teléfono): " + JSON.stringify(llamadas[0]?.op));
    await ok(JSON.stringify(await guardada(p)).includes('"tipo":"nativa"'), "Queda puesta en el teléfono", p);
    await ok(/su PIN o patrón no lo abren/.test(await texto(p, ".diario-proteccion .diario-resumen")), "«Protección» aclara que el PIN o patrón del teléfono no abren el diario", p);

    await p.click("[data-diario-bloquear]");
    await esperar(400);
    await ok((await pedidas(p)).length === 1 && await bloqueado(p), "Al tocar «Bloquear ahora» no la pide en ese momento", p);
    await ocultar(p);
    await mostrar(p);
    await p.waitForSelector("#diario-texto");
    llamadas = await pedidas(p);
    await ok(llamadas.length === 2 && llamadas[1].op.title === "Abrir tu diario" && llamadas[1].op.negativeButtonText === "Usar PIN",
      "Al volver a la app la pide sola, con «Usar PIN» como salida: " + JSON.stringify(llamadas[1]?.op));
    await ok(await abierto(p), "…y con tu huella se abre", p);

    // Cancelar no la vuelve a pedir
    await p.evaluate(() => window.__bio.respuestas.push(16));
    await ocultar(p);
    await mostrar(p);
    await p.waitForFunction(() => window.__bio.llamadas.filter(l => l.metodo === "verifyIdentity").length === 3);
    await esperar(500);
    await ok(await bloqueado(p) && (await pedidas(p)).length === 3 && !(await texto(p, "#diario-desbloquear [role=alert]")),
      "Si cancelas, queda el PIN, sin mensaje de error y sin volver a pedirla", p);
    await p.evaluate(() => window.scrollTo(0, 0));
    await captura(p, "huella-app-bloqueo");

    // Lo que puede pasar, en palabras
    for (const [codigo, esperado, que] of [[10, /No reconocí tu huella/, "no reconoce la huella"], [4, /Demasiados intentos/, "hay demasiados intentos"], [2, /bloqueó la huella/, "el teléfono bloqueó la huella"]]) {
      const antes = (await pedidas(p)).length;
      await p.evaluate(c => window.__bio.respuestas.push(c), codigo);
      await p.click("[data-diario-huella-abrir]");
      // Termina cuando el teléfono contestó y la pantalla se volvió a pintar (el botón vuelve a estar activo)
      await p.waitForFunction(n => window.__bio.llamadas.filter(l => l.metodo === "verifyIdentity").length === n + 1 &&
        !document.querySelector("[data-diario-huella-abrir]")?.disabled, antes);
      await pintado(p);
      const t = await texto(p, "#diario-desbloquear [role=alert]");
      await ok(esperado.test(t) && await bloqueado(p), `Si ${que}, lo dice y sigue bloqueado: ${t}`, p);
    }

    // Mientras el teléfono la pide, que la app se oculte un momento no hace que la pida dos veces
    const antes = (await pedidas(p)).length;
    await p.evaluate(() => window.__bio.respuestas.push("espera"));
    await p.click("[data-diario-huella-abrir]");
    await p.waitForFunction(() => !!window.__bio.pendiente);
    await ok(await p.isDisabled("[data-diario-huella-abrir]"), "Mientras la pide, el botón espera", p);
    await ocultar(p);
    await mostrar(p);
    await p.evaluate(() => { window.__bio.pendiente(16); window.__bio.pendiente = null; });
    await esperar(500);
    await ok((await pedidas(p)).length === antes + 1 && await bloqueado(p), "Si la app se oculta mientras la pide, no se repite sola", p);

    await p.fill("#diario-pin", "1234");
    await p.click('#diario-desbloquear button[type="submit"]');
    await p.waitForSelector("#diario-texto");
    await ok(await abierto(p), "En la app, el PIN también sigue abriendo el diario", p);
    await ok(!fuera.length, "Nada sale del teléfono" + (fuera.length ? ": " + fuera.join(" ") : ""));
    await ok(!errores.length, "Sin errores en la app" + (errores.length ? ": " + errores.join(" | ") : ""));
    await ctx.close();
  }

  // Teléfono con cara en vez de huella, y teléfono sin lector «fuerte»
  {
    const { ctx, p } = await abrir({ ancho: 390, alto: 844, telefono: { isAvailable: true, strongBiometryIsAvailable: true, biometryType: 4 } });
    await irAlDiario(p);
    await ponerPin(p);
    await ok(/Abrir también con tu cara/.test(await texto(p, '[data-diario-huella="poner"]')), "Con desbloqueo con la cara, dice «tu cara»", p);
    // Al ponerla, la ventana del teléfono puede ocultar la app un momento: eso no cierra el diario…
    const ponerConVentana = async respuesta => {
      await p.evaluate(() => window.__bio.respuestas.push("espera"));
      await p.click('[data-diario-huella="poner"]');
      await p.waitForFunction(() => !!window.__bio.pendiente);
      await ocultar(p);
      await mostrar(p);
      await p.evaluate(r => { window.__bio.pendiente(r); window.__bio.pendiente = null; }, respuesta);
      await p.waitForFunction(() => !document.querySelector('[data-diario-huella="poner"][disabled]'));
      await pintado(p);
    };
    await ponerConVentana("ok");
    await ok(await abierto(p) && !!(await guardada(p)), "Si la app se oculta un momento mientras la pones, el diario sigue abierto", p);
    await p.click('[data-diario-huella="quitar"]');
    // …pero si saliste de la app y no se puso, se cierra como siempre que cambias de app
    await ponerConVentana(16);
    await ok(await bloqueado(p) && !(await guardada(p)), "Si saliste de la app mientras la pedía y no se puso, el diario se cierra", p);
    await ctx.close();
  }
  {
    const { ctx, p } = await abrir({ ancho: 390, alto: 844, telefono: { isAvailable: true, strongBiometryIsAvailable: false, biometryType: 4, authenticationStrength: 2 } });
    await irAlDiario(p);
    await ponerPin(p);
    await ok(!(await p.$('[data-diario-huella="poner"]')), "Si el teléfono solo tiene un desbloqueo débil, no se ofrece (Android no lo deja usar para esto)", p);
    await ctx.close();
  }
} catch (e) {
  fallos++;
  console.log("✗ La prueba se detuvo: " + (e && e.message ? e.message.split("\n").slice(0, process.env.DETALLE ? 30 : 3).join("\n") : e));
} finally {
  await navegador.close();
  servidor.close();
}
console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
