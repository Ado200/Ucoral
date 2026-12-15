// Compartir con clave, sin servidor: la nota va cifrada dentro del enlace (o de un archivo) y solo se abre con la clave.
// Nada pasa por un servidor: lo que va después del # no sale del navegador, y la clave la pasas tú por otro lado
// (en persona, por llamada o en otro chat). Sin pantalla: lo usan js/compartir.js y js/ver.js, y se prueba en
// pruebas/con-clave-calculos.mjs (también con otra implementación del formato).
//
// El formato (versión 1), en bytes:
//   [0] versión (1) · [1] marcas (bit 0: comprimido con deflate) · [2..17] sal · [18..29] iv · [30..33] largo de lo cifrado
//   [34..] lo cifrado: AES-GCM de 256 bits con su etiqueta de 16 bytes. Los 34 bytes de arriba van autenticados.
//   La llave sale de la clave (escrita como dice normalizarClave) con PBKDF2-SHA-256 y 600 000 vueltas.
//   Adentro va el JSON de la nota (contenidoDe), comprimido con deflate (zlib).
// Enlace: …/ver.html#nota=<base64url>. Archivo (.ucoral): JSON { leeme, app: "ucoral", formato: "nota-con-clave", version: 1, nota }.
import { CLASES_ENTREGA } from "./datos.js";
import { esImagenSegura, limpiarHojas } from "./trazos.js";

export const VUELTAS = 600000;
export const LIMITE_ENLACE = 8000;        // caracteres: WhatsApp, el correo y Messenger lo aguantan
const MAXIMO = 48 * 1024 * 1024;           // lo más que puede medir una nota ya descomprimida
const ENCABEZADO = 34;
const COMPARTIBLES = ["apunte", "pendientes", "idea", "entrega"];
const codificar = new TextEncoder(), decodificar = new TextDecoder();

// Palabras para sugerir una clave fácil de dictar: ninguna se presta a escribirse de dos formas
// (sin b/v, h muda, ll/y, z, c o g suaves, ñ ni acentos). 256 = 8 bits cada una.
export const PALABRAS = [
  "gato pato mono foca puma toro loro pulpo tigre sapo tortuga perico ganso medusa nutria pantera paloma gorila",
  "coala caracol trucha sardina oruga mapache flamenco canguro iguana lagarto ostra calamar morsa orca potro poni",
  "cordero topo mariposa canario castor leopardo chita elefante panda mango pera fresa coco pasta sopa papa tomate",
  "pepino torta tamal taco salsa miel nata flan canela pimienta carne pescado marisco mole chile elote nopal",
  "aguacate dona crema pastel cacao granada almendra paleta limonada atole lima tuna fruta lechuga apio camote",
  "trigo tostada sope totopo caramelo espinaca malteada empanada luna cometa planeta marte saturno monte colina",
  "roca piedra arena lago laguna cascada isla pradera campo flor rosa lirio dalia amapola gardenia magnolia palma",
  "pino cactus musgo rama tronco trueno tormenta aurora ocaso noche tarde coral perla diamante plata metal cristal",
  "lodo fuego chispa marea olas espuma duna oasis pantano golfo puerto faro costa menta mesa pluma papel cuaderno",
  "goma mochila carpeta tinta pintura pelota dado trompo piano flauta trompeta arpa maraca campana peine cama",
  "cortina puerta techo piso pared escalera florero cuchara tenedor mantel frasco canasta maleta cartera moneda",
  "candado cadena cuerda tela seda camisa falda guante paraguas lentes arete pulsera corona trofeo mapa lupa foco",
  "linterna radio antena lancha canoa metro moto coche tren sandalia casa escuela museo teatro mercado tienda",
  "puente rancho mina estadio patio sala estudio camino sendero fuente mirador templo pintor doctor piloto mago",
  "poeta actor cantante maestro alumno panadero pirata reina remo canto salto lucha pesca tango ritmo nota",
  "mariachi morado gris dorado lila enero agosto domingo lunes"
].join(" ").split(" ");

// ---------- La clave ----------
// Se escribe como sea: sin importar mayúsculas, espacios, guiones, acentos ni signos («Mango tren» = «mango-tren»)
export const normalizarClave = texto => String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const claveValida = texto => normalizarClave(texto).length >= 6;

// 3 palabras y un número de 3 cifras (unos 34 bits): «mango-tren-luna-472»
export function sugerirClave(azar = n => crypto.getRandomValues(new Uint8Array(n))) {
  const [a, b, c] = azar(3);
  let v;
  do { const [x, y] = azar(2); v = x * 256 + y; } while (v >= 64800);   // 64 800 = 72 × 900: así ningún número sale más
  return `${PALABRAS[a]}-${PALABRAS[b]}-${PALABRAS[c]}-${100 + v % 900}`;
}

async function derivar(normalizada, sal) {
  const base = await crypto.subtle.importKey("raw", codificar.encode(normalizada), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sal, iterations: VUELTAS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

// Lo lento (derivar la llave) se hace una vez por clave; después cada enlace sale al momento
export async function prepararClave(clave, sal = crypto.getRandomValues(new Uint8Array(16))) {
  const normalizada = normalizarClave(clave);
  if (normalizada.length < 6) throw new Error("clave-corta");
  return { clave: normalizada, sal, llave: await derivar(normalizada, sal) };
}

// ---------- Comprimir sin pasarse ----------
async function pasar(bytes, transformacion, maximo = Infinity) {
  const lector = new Blob([bytes]).stream().pipeThrough(transformacion).getReader();
  const partes = [];
  let largo = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    largo += value.length;
    if (largo > maximo) { lector.cancel().catch(() => {}); throw new Error("grande"); }
    partes.push(value);
  }
  const r = new Uint8Array(largo);
  let i = 0;
  for (const p of partes) { r.set(p, i); i += p.length; }
  return r;
}

// ---------- Cifrar y abrir ----------
export async function sellar(contenido, { sal, llave }) {
  const plano = codificar.encode(JSON.stringify(contenido));
  if (plano.length > MAXIMO) throw new Error("grande");
  const comprimir = typeof CompressionStream === "function";
  const datos = comprimir ? await pasar(plano, new CompressionStream("deflate")) : plano;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encabezado = new Uint8Array(ENCABEZADO);
  encabezado[0] = 1;
  encabezado[1] = comprimir ? 1 : 0;
  encabezado.set(sal, 2);
  encabezado.set(iv, 18);
  new DataView(encabezado.buffer).setUint32(30, datos.length + 16);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encabezado }, llave, datos));
  const r = new Uint8Array(ENCABEZADO + cifrado.length);
  r.set(encabezado);
  r.set(cifrado, ENCABEZADO);
  return r;
}

// Devuelve la nota ya limpia, o falla con: «clave» (no es la clave), «incompleto» (llegó cortada), «version» (de un
// Ucoral más nuevo), «grande» (pasa de 48 MB) o «danado» (no es una nota con clave)
export async function abrir(bytes, clave) {
  if (!bytes || !bytes.length || bytes[0] === 0) throw new Error("danado");
  if (bytes[0] !== 1) throw new Error("version");
  if (bytes.length < ENCABEZADO) throw new Error("incompleto");
  if (bytes[1] & ~1) throw new Error("version");
  const largo = new DataView(bytes.buffer, bytes.byteOffset + 30, 4).getUint32(0);
  if (largo < 16) throw new Error("danado");
  if (bytes.length < ENCABEZADO + largo) throw new Error("incompleto");
  const normalizada = normalizarClave(clave);
  if (!normalizada) throw new Error("clave");
  const encabezado = bytes.slice(0, ENCABEZADO);
  let datos;
  try {
    const llave = await derivar(normalizada, encabezado.slice(2, 18));
    datos = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: encabezado.slice(18, 30), additionalData: encabezado }, llave, bytes.slice(ENCABEZADO, ENCABEZADO + largo)));
  } catch (e) { throw new Error("clave"); }
  let plano = datos;
  if (bytes[1] & 1) {
    if (typeof DecompressionStream !== "function") throw new Error("navegador");
    try { plano = await pasar(datos, new DecompressionStream("deflate"), MAXIMO); }
    catch (e) { throw new Error(e.message === "grande" ? "grande" : "danado"); }
  } else if (plano.length > MAXIMO) throw new Error("grande");
  try { return limpiarRecibido(JSON.parse(decodificar.decode(plano))); }
  catch (e) { throw new Error("danado"); }
}

// ---------- Qué se comparte ----------
// De la nota: lo que se lee. Lo tuyo (etiquetas, recordatorios, avance, tarjetas, notas de voz, equipo…) no viaja.
export function contenidoDe(n, materia = "", { imagenes = true } = {}) {
  const tipo = COMPARTIBLES.includes(n.tipo) ? n.tipo : "apunte";
  const fotos = (n.fotos || []).filter(esImagenSegura);
  const hojas = (n.hojas || []).filter(h => h && Array.isArray(h.trazos) && h.trazos.length);
  return {
    tipo,
    titulo: String(n.titulo || ""),
    cuerpo: tipo === "pendientes" ? "" : String(n.cuerpo || ""),        // en una lista, ese texto la app no lo muestra
    formato: tipo !== "pendientes" && typeof n.formato === "string" && n.formato ? n.formato : null,
    items: (n.items || []).filter(i => i && String(i.texto || "").trim()).map(i => ({ texto: String(i.texto), hecho: !!i.hecho, ...(i.fecha ? { fecha: i.fecha } : {}) })),
    fecha: n.fecha || null,
    ...(tipo === "entrega" ? { clase: n.clase || "tarea" } : {}),
    creada: n.creada || 0,
    materia: String(materia || ""),
    fotos: imagenes ? fotos : [],
    hojas: imagenes ? hojas : [],
    sinImagenes: imagenes ? 0 : fotos.length + hojas.length
  };
}

// Lo que llega se limpia: viene de afuera y nadie sabe quién lo armó
const texto = (v, max) => (typeof v === "string" ? v : typeof v === "number" && isFinite(v) ? String(v) : "").slice(0, max);
const fecha = v => Number(v) > 0 && isFinite(Number(v)) ? Number(v) : null;
export function limpiarRecibido(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw new Error("danado");
  const tipo = COMPARTIBLES.includes(x.tipo) ? x.tipo : "apunte";
  return {
    tipo,
    titulo: texto(x.titulo, 300),
    cuerpo: texto(x.cuerpo, 1000000),
    formato: typeof x.formato === "string" && x.formato ? x.formato.slice(0, 2000000) : null,
    items: (Array.isArray(x.items) ? x.items : []).filter(i => i && typeof i === "object" && texto(i.texto, 2000).trim()).slice(0, 500)
      .map(i => ({ texto: texto(i.texto, 2000), hecho: !!i.hecho, fecha: fecha(i.fecha) })),
    fecha: fecha(x.fecha),
    clase: tipo === "entrega" && CLASES_ENTREGA[x.clase] ? x.clase : "tarea",
    creada: fecha(x.creada) || 0,
    materia: texto(x.materia, 80).trim(),
    fotos: (Array.isArray(x.fotos) ? x.fotos : []).filter(esImagenSegura).slice(0, 100),
    hojas: limpiarHojas(x.hojas).filter(h => h.trazos.length),
    sinImagenes: Math.max(0, Math.min(999, Math.floor(Number(x.sinImagenes)) || 0))
  };
}

// ---------- El enlace y el archivo ----------
export function aBase64Url(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Un enlace cortado puede quedar con un largo que no es base64: se le quita lo que sobra (y después se nota que está incompleto)
export function deBase64Url(t) {
  const s = t.replace(/-/g, "+").replace(/_/g, "/");
  const bien = s.slice(0, s.length - (s.length % 4 === 1 ? 1 : 0));
  const b = atob(bien + "=".repeat((4 - bien.length % 4) % 4));
  const r = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) r[i] = b.charCodeAt(i);
  return r;
}

export const enlaceDe = (bytes, pagina) => `${pagina}#nota=${aBase64Url(bytes)}`;
// Sirve con el enlace, con lo que va después del # o con un mensaje que trae el enlace en medio
export function bytesDeEnlace(t) {
  const m = String(t ?? "").match(/(?:^|[#&])nota=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try { return deBase64Url(m[1]); } catch (e) { return null; }
}

// El enlace con toda la nota; si no cabe, solo con el texto (y dice cuántas imágenes se quedaron fuera); si ni así
// cabe, { enlace: null }: hay que mandar el archivo
export async function enlaceParaCompartir(contenido, preparada, pagina) {
  const enlace = enlaceDe(await sellar(contenido, preparada), pagina);
  if (enlace.length <= LIMITE_ENLACE) return { enlace, sinImagenes: contenido.sinImagenes || 0 };
  const fuera = (contenido.fotos || []).length + (contenido.hojas || []).length;
  if (!fuera) return { enlace: null, sinImagenes: 0 };
  const soloTexto = enlaceDe(await sellar({ ...contenido, fotos: [], hojas: [], sinImagenes: fuera }, preparada), pagina);
  return soloTexto.length <= LIMITE_ENLACE ? { enlace: soloTexto, sinImagenes: fuera } : { enlace: null, sinImagenes: 0 };
}

export const archivoDe = (bytes, pagina) => JSON.stringify({
  leeme: `Nota de Ucoral cifrada con una clave. Para leerla, entra a ${pagina}, toca «Abrir un archivo», elige este archivo y escribe la clave que te dieron.`,
  app: "ucoral", formato: "nota-con-clave", version: 1, nota: aBase64Url(bytes)
}, null, 2) + "\n";
export function bytesDeArchivo(t) {
  let x;
  try { x = JSON.parse(t); } catch (e) { return null; }
  if (!x || x.app !== "ucoral" || x.formato !== "nota-con-clave" || typeof x.nota !== "string" || !/^[A-Za-z0-9_-]+$/.test(x.nota)) return null;
  try { return deBase64Url(x.nota); } catch (e) { return null; }
}
