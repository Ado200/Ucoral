// Resumen y tarjetas de tu apunte, dentro de tu aparato.
// Sin IA: elige las frases que más pesan (las palabras que más repites, lo que pusiste en negritas o resaltaste,
// las definiciones) y arma tarjetas con un hueco. Si el navegador trae su propia IA (Chrome 138 o más nuevo en
// computadora), el resumen lo escribe esa IA, también dentro del aparato. La primera vez el navegador la baja
// (varios GB) solo si tocas el botón para eso.
import { escapar, nuevoId, sinAcentos } from "./datos.js";

// ---------- Puro (se prueba en Node, sin pantalla) ----------
const VACIAS = new Set(("a al algo alguna algunas alguno algunos ante antes asi aun aunque bien cada casi como con contra cual cuales "
  + "cuando de del desde donde dos el ella ellas ellos en entre era eran es esa esas ese eso esos esta estaba estan estas este esto "
  + "estos fue fueron ha habia han hasta hay la las le les lo los mas me mi mientras muy no nos o otra otras otro otros para pero "
  + "poco por porque puede pueden que quien se sea segun ser si sin sino sobre solo son su sus tal tambien tan te tiene tienen todo "
  + "todos tu un una uno unos unas y ya yo hace hacer hacen luego despues entonces ademas mismo misma tanto parte ver vez veces "
  + "hoy ayer manana aqui alli ahi ahora siempre nunca tambien primero segundo ultimo nuestro nuestra mucho mucha muchos muchas")
  .split(" "));
const palabras = t => sinAcentos(t).match(/[\p{L}\p{N}]+/gu) || [];
// La raíz para comparar palabras: «células» y «célula», «instrucciones» e «instrucción» cuentan como la misma
const raiz = w => (w.length > 4 ? w.replace(/s$/, "").replace(/([^aeiou])e$/, "$1") : w);
const contenido = t => palabras(t).filter(w => w.length > 2 && !VACIAS.has(w) && !/^\d+$/.test(w)).map(raiz);
const ARTICULO = /^(?:el|la|los|las|un|una|unos|unas|lo)\s+/i;
const clave = t => palabras(String(t || "").replace(ARTICULO, "")).map(raiz).join(" ");
// Palabras de etiqueta («Tarea: …», «Objetivo: …», «Paso 1: …»): no sirven como respuesta de una tarjeta
const ETIQUETAS = new Set(("tarea nota ojo importante pendiente examen fecha ejemplo ejercicio resumen objetivo materiales "
  + "procedimiento conclusion resultados situacion problema alternativas decision justificacion idea principal pregunta clave apoyo "
  + "recordar dato respuesta tema clase maestro maestra profesor profesora profe enlace link pagina capitulo lectura leer "
  + "observacion nombre definicion concepto significado caracteristica tipo parte paso").split(" ").map(raiz));
const DEFINICION = /^(.{2,60}?)\s+(?:es|son|era|eran|fue|fueron|se llama|se llaman|se conoce como|significa|se define como|consiste en)\s+(.{8,})$/i;

// Las frases del texto: cada renglón y, dentro de él, cada oración (sin viñetas ni números de lista)
export function oraciones(texto) {
  const salida = [];
  for (const renglon of String(texto || "").split("\n")) {
    const limpio = renglon.replace(/^\s*(?:[-•*·–]|\d+[.)])\s+/, "").replace(/\s+/g, " ").trim();
    if (!limpio) continue;
    for (const f of limpio.split(/(?<=[.!?…]["»”)]?)\s+/)) if (f.trim()) salida.push(f.trim());
  }
  return salida;
}

// Cuánto pesa cada palabra: en cuántas frases aparece
function pesos(frases) {
  const frec = new Map();
  for (const f of frases) for (const w of new Set(contenido(f))) frec.set(w, (frec.get(w) || 0) + 1);
  return frec;
}

// Resumen sin IA: las frases que más pesan, en el orden del apunte. [] si el apunte es muy corto.
// Pesan las palabras que repites y lo que resaltaste; cada frase nueva cuenta solo lo que las anteriores
// no dijeron, para que el resumen no repita la misma idea.
export function resumirLocal(texto, { resaltados = [], max = 5 } = {}) {
  const frases = oraciones(texto).filter(f => contenido(f).length >= 3);   // títulos y frases sueltas no
  if (frases.length < 3) return [];
  const frec = pesos(frases), claves = new Set(resaltados.flatMap(contenido));
  const peso = w => Math.log(frec.get(w) || 1) + (claves.has(w) ? 2 : 0);
  const candidatas = frases.map((f, i) => {
    const d = f.match(DEFINICION);
    return { f, i, ws: [...new Set(contenido(f))], extra: (d && esTermino(d[1]) ? 1 : 0) + (i === 0 ? 0.5 : 0) };
  });
  const k = Math.max(2, Math.min(max, Math.round(frases.length / 3)));   // cerca de un tercio, de 2 a 5
  const elegidas = [], dichas = new Set();
  while (elegidas.length < k) {
    let mejor = null;
    for (const c of candidatas) {
      if (elegidas.includes(c)) continue;
      const p = c.ws.reduce((s, w) => s + (dichas.has(w) ? 0 : peso(w)), 0) / Math.sqrt(c.ws.length) + c.extra;
      if (!mejor || p > mejor.p) mejor = { c, p };
    }
    elegidas.push(mejor.c);
    mejor.c.ws.forEach(w => dichas.add(w));
  }
  return elegidas.sort((a, b) => a.i - b.i).map(c => c.f);
}

// La palabra tal como está escrita en la frase (con mayúsculas y acentos), a partir de su raíz
function enFrase(frase, r) {
  for (const m of frase.matchAll(/[\p{L}\p{N}]+/gu)) if (raiz(sinAcentos(m[0])) === r) return m[0];
  return "";
}

// ¿Sirve como lo que se esconde? Hasta 5 palabras, con alguna que diga algo («Hoy» o «Esto» no; «ADN» sí)
function esTermino(t) {
  const sin = String(t || "").replace(ARTICULO, "").trim(), ws = contenido(sin).filter(w => !ETIQUETAS.has(w));
  return palabras(sin).length <= 5 && ws.length >= 1 && (sin.length >= 4 || /^[A-ZÁÉÍÓÚÑ]{2,}$/.test(sin));
}

// Tarjetas sugeridas: { oculto, oracion, por } con lo oculto tal cual aparece en la oración.
// Primero lo que resaltaste, luego definiciones, fechas y las palabras que más repites. existentes: las que ya hay
// (no se repite lo que esconden ni se sugiere otra de una oración que ya tiene tarjeta).
export function sugerirTarjetas(texto, { resaltados = [], existentes = [], max = 10 } = {}) {
  const frases = oraciones(texto).filter(f => palabras(f).length >= 4);
  const ya = new Set(existentes.map(t => clave(t.oculto)));
  const conTarjeta = new Set(existentes.map(t => String(t.oracion || "").replace(/\s+/g, " ").trim()));   // esas frases ya se repasan
  const usadas = new Set(), candidatas = [];
  const proponer = (oculto, oracion, por, puntos, orden) => {
    oculto = String(oculto || "").trim();
    if (!oculto || oculto.length < 2 || !oracion.includes(oculto) || oculto === oracion || ya.has(clave(oculto)) || conTarjeta.has(oracion)) return;
    if (palabras(oracion).length - palabras(oculto).length < 3) return;   // tiene que quedar con qué adivinar
    candidatas.push({ oculto, oracion, por, puntos, orden });
  };
  frases.forEach((f, i) => {
    for (const r of resaltados) if (f.includes(r)) proponer(r, f, "resaltado", 3, i);
    const d = f.match(DEFINICION);
    if (d && esTermino(d[1])) proponer(d[1].replace(ARTICULO, "").replace(/[,;:]$/, ""), f, "definición", 2, i);
    const dos = f.match(/^([^:]{2,50}):\s+(.{8,})$/);
    if (dos && esTermino(dos[1])) proponer(dos[1].replace(ARTICULO, ""), f, "definición", 2, i);
    const fecha = f.match(/\b(?:1[0-9]{3}|20[0-9]{2})\b/);
    if (fecha) proponer(fecha[0], f, "fecha", 1.5, i);
  });
  // Las palabras que más repites, en la frase donde aparecen primero
  const frec = pesos(frases);
  [...frec].filter(([w, k]) => k >= 2 && w.length >= 5 && !ETIQUETAS.has(w)).sort((a, b) => b[1] - a[1]).slice(0, max).forEach(([w, k]) => {
    const i = frases.findIndex(f => contenido(f).includes(w));
    if (i >= 0) proponer(enFrase(frases[i], w), frases[i], "palabra clave", 1 + k / 10, i);
  });
  // Una tarjeta por frase y por palabra: la que más pesa. Se devuelven en el orden del apunte.
  const salida = [];
  for (const c of candidatas.sort((a, b) => b.puntos - a.puntos || a.orden - b.orden)) {
    const k = "§" + clave(c.oculto);
    if (usadas.has(c.oracion) || usadas.has(k)) continue;
    usadas.add(c.oracion); usadas.add(k);
    salida.push(c);
    if (salida.length >= max) break;
  }
  return salida.sort((a, b) => a.orden - b.orden).map(({ oculto, oracion, por }) => ({ oculto, oracion, por }));
}

// Lo que devuelve la IA del navegador, en puntos sueltos
export const aPuntos = t => String(t || "").split("\n").map(l => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean);

// ---------- La IA del navegador (Summarizer) ----------
const IA = globalThis.Summarizer;
const opcionesIA = texto => ({ type: "key-points", format: "plain-text", length: texto.length > 1500 ? "medium" : "short",
  expectedInputLanguages: ["es"], outputLanguage: "es", sharedContext: "Apuntes de clase de un estudiante." });
export const hayIA = () => typeof IA === "function" && typeof IA.availability === "function" && typeof IA.create === "function";
// "available", "downloadable", "downloading" o "unavailable". Solo se pregunta al tocar «Resumir».
export async function estadoIA(texto = "") {
  if (!hayIA()) return "unavailable";
  try { return await IA.availability(opcionesIA(texto)); } catch (e) { return "unavailable"; }
}
// Si el navegador todavía no tiene su IA, create() la baja: por eso solo se llama justo después de tocar un botón
export async function resumirConIA(texto, alBajar) {
  const ia = await IA.create({ ...opcionesIA(texto), monitor(m) { m.addEventListener("downloadprogress", e => alBajar && alBajar(e.loaded)); } });
  try { return aPuntos(await ia.summarize(texto.slice(0, 12000))); }
  finally { try { ia.destroy(); } catch (e) { /* ya no estaba */ } }
}

// ---------- En la página ----------
let deps = null, puntos = [], notaResumen = null, notaTarjetas = null, sugeridas = [];
const $ = id => document.getElementById(id);
const textoDe = n => String((n && n.cuerpo) || "");
const resaltadosDe = () => (window.ucoralRico && window.ucoralRico.resaltados ? window.ucoralRico.resaltados() : []);

function pintarResumen(nuevos, aviso) {
  if (nuevos) puntos = nuevos;
  $("dsLista").innerHTML = puntos.map(p => `<li>${escapar(p)}</li>`).join("");
  if (aviso !== undefined) $("dsNota").textContent = aviso;
}

const LOCAL = "Son las frases que más pesan en tu apunte: las palabras que más repites y lo que resaltaste. Se eligieron en tu aparato.";
const DE_IA = "Lo escribió la IA de tu navegador, dentro de tu aparato. Revísalo: puede equivocarse.";

async function conIA(n, texto) {
  const b = $("dsConIA");
  b.disabled = true;
  $("dsNota").textContent = "Resumiendo con la IA de tu navegador…";
  try {
    const r = await resumirConIA(texto, avance => { $("dsNota").textContent = `Bajando la IA de tu navegador… ${Math.round((avance || 0) * 100)} %`; });
    if (notaResumen !== n || !$("dlgResumen").open) return;
    if (!r.length) throw new Error("sin resumen");
    $("dsIA").hidden = true;
    pintarResumen(r, DE_IA);
  } catch (e) {
    if (notaResumen !== n) return;
    b.disabled = false;
    $("dsNota").textContent = "La IA de tu navegador no pudo resumirlo esta vez. " + LOCAL;
  }
}

async function abrirResumen() {
  const n = deps.actualizar();
  if (!n) return;
  const texto = textoDe(n), local = resumirLocal(texto, { resaltados: resaltadosDe() });
  if (!local.length) return deps.avisar("Este apunte es muy corto para resumirlo: hacen falta al menos tres frases.");
  notaResumen = n;
  $("dsIA").hidden = true;
  $("dsConIA").disabled = false;
  pintarResumen(local, LOCAL);
  $("dlgResumen").showModal();
  const estado = await estadoIA(texto);
  if (notaResumen !== n || !$("dlgResumen").open) return;
  if (estado === "available") return conIA(n, texto);
  if (estado === "downloadable" || estado === "downloading") {
    $("dsIA").hidden = false;
    $("dsNota").textContent = LOCAL + " Tu navegador también puede resumir con su propia IA, dentro de tu aparato; la primera vez la baja (varios GB).";
  }
}

function pintarSugeridas() {
  $("dtLista").innerHTML = sugeridas.map((t, i) => `<li><label class="dt-tarjeta"><input type="checkbox" data-k="${i}" checked>
    <span>${escapar(t.oracion).replace(escapar(t.oculto), () => `<mark>${escapar(t.oculto)}</mark>`)}</span></label></li>`).join("");
  contarSugeridas();
}
function contarSugeridas() {
  const k = $("dtLista").querySelectorAll("input:checked").length;
  $("dtAgregar").disabled = !k;
  $("dtAgregar").textContent = k === 1 ? "Agregar 1 tarjeta" : `Agregar ${k} tarjetas`;
}

// Sin una frase elegida, «Tarjeta de repaso» sugiere tarjetas de todo el apunte
export function abrirTarjetas() {
  const n = deps.actualizar();
  if (!n) return;
  sugeridas = sugerirTarjetas(textoDe(n), { resaltados: resaltadosDe(), existentes: n.tarjetas || [] });
  if (!sugeridas.length) return deps.avisar((n.tarjetas || []).length
    ? "Ya hiciste las tarjetas que encontré. Para otra, selecciona una frase y toca «Tarjeta de repaso»."
    : "No encontré frases para tarjetas. Selecciona una frase del texto y toca «Tarjeta de repaso».");
  notaTarjetas = n;
  pintarSugeridas();
  $("dlgTarjetas").showModal();
}

function agregarSugeridas() {
  const n = notaTarjetas;
  if (!n || deps.actualizar() !== n) return $("dlgTarjetas").close();
  const elegidas = [...$("dtLista").querySelectorAll("input:checked")].map(c => sugeridas[Number(c.dataset.k)]).filter(Boolean);
  const ahora = Date.now();
  n.tarjetas = [...(n.tarjetas || []), ...elegidas.map(t => ({ id: nuevoId(), oculto: t.oculto, oracion: t.oracion, creada: ahora, ef: 2.5, n: 0, iv: 0, due: ahora }))];
  $("dlgTarjetas").close();
  deps.cambiar();
  deps.avisar(`${elegidas.length === 1 ? "Agregué 1 tarjeta" : `Agregué ${elegidas.length} tarjetas`}. Aparecerán en Hoy para repasar.`);
}

// deps: { actualizar (la nota abierta), cambiar (guarda la nota abierta), avisar (muestra un aviso) }
export function iniciarResumen(d) {
  deps = d;
  $("edResumir").addEventListener("click", abrirResumen);
  $("dsConIA").addEventListener("click", () => { if (notaResumen) conIA(notaResumen, textoDe(notaResumen)); });
  $("dsAgregar").addEventListener("click", () => {
    const n = notaResumen;
    $("dlgResumen").close();
    if (!n || deps.actualizar() !== n || !puntos.length || !window.ucoralRico) return;
    window.ucoralRico.agregar(puntos.join("\n"), { titulo: "Resumen", lista: true });
    deps.avisar("Agregué el resumen al final del apunte.");
  });
  $("dsCopiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(puntos.map(p => "• " + p).join("\n")); deps.avisar("Copié el resumen."); }
    catch (e) { deps.avisar("No pude copiar en este navegador."); }
  });
  $("dlgResumen").querySelector("[data-cerrar]").addEventListener("click", () => $("dlgResumen").close());
  $("dlgResumen").addEventListener("close", () => { notaResumen = null; });
  $("dlgTarjetas").addEventListener("close", () => { notaTarjetas = null; });
  $("dtLista").addEventListener("change", contarSugeridas);
  $("dtAgregar").addEventListener("click", agregarSugeridas);
  $("dlgTarjetas").querySelector("[data-cerrar]").addEventListener("click", () => $("dlgTarjetas").close());
}
