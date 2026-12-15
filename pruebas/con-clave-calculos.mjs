// Compartir con clave, sin servidor (js/con-clave.js), sin navegador: la clave (fácil de dictar y escrita como sea),
// la nota cifrada dentro del enlace o del archivo, qué se comparte y qué no, y lo que pasa con una clave equivocada,
// un enlace cortado, un archivo que no es de Ucoral o una nota que alguien armó para tumbar la página.
// El formato se revisa además con otra implementación (node:crypto y zlib), siguiendo lo que dice js/con-clave.js.
// Uso: node pruebas/con-clave-calculos.mjs
import { pbkdf2Sync, createDecipheriv, createCipheriv, randomBytes } from "node:crypto";
import { inflateSync, deflateSync } from "node:zlib";
import {
  PALABRAS, VUELTAS, LIMITE_ENLACE, normalizarClave, claveValida, sugerirClave, prepararClave, sellar, abrir,
  enlaceDe, bytesDeEnlace, archivoDe, bytesDeArchivo, contenidoDe, limpiarRecibido, enlaceParaCompartir
} from "../js/con-clave.js";
import { nuevaHoja, trazoGuardado } from "../js/trazos.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; if (c) console.log("✓ " + m); else { fallos++; console.log("✗ " + m); } };
const falla = async (promesa, motivo) => { try { await promesa; return false; } catch (e) { return e.message === motivo || e.message; } };

const PAGINA = "https://ado200.github.io/Ucoral/ver.html";
const FOTO = "data:image/jpeg;base64," + "A".repeat(400);
const HOJA = { ...nuevaHoja(45), trazos: [{ h: "pluma", c: "tinta", g: 4, p: Array.from({ length: 30 }, (_, i) => [100 + i * 10, 120 + (i % 2) * 20, 0.5]) }].map(trazoGuardado) };
const NOTA = {
  id: "n1", tipo: "apunte", titulo: "Límites laterales", materia: "m1",
  cuerpo: "Si el límite por la izquierda y por la derecha coinciden, el límite existe.\n- izquierda\n- derecha",
  formato: "<p>Si el <b>límite</b> por la izquierda y por la derecha coinciden, el límite existe.</p><ul><li>izquierda</li><li>derecha</li></ul>",
  items: [], fotos: [FOTO, "javascript:alert(1)"], hojas: [HOJA, { ...nuevaHoja(45), trazos: [] }],
  etiquetas: ["examen"], fijada: true, recordar: 1700000000000, antes: 60, avance: "proceso", tarjetas: [{ id: "t1", oculto: "límite", oracion: "El ___ existe" }],
  audios: [{ id: "a1", dur: 30, tipo: "audio/webm", marcas: [] }], subrayados: [{ texto: "algo" }], equipo: { id: "eq" }, compartido: { id: "s", token: "secreto" },
  creada: 1765000000000, editada: 1765100000000
};

// ---------- La clave ----------
ok(PALABRAS.length === 256 && new Set(PALABRAS).size === 256, "Hay 256 palabras distintas para sugerir claves (8 bits cada una)");
const raras = PALABRAS.filter(p => !/^[a-z]{4,8}$/.test(p) || /[bvjkqwxyzñ]|ll|rr|c[ei]|g[ei]|(?<!c)h/.test(p));
ok(!raras.length, "Ninguna palabra se presta a escribirse de dos formas al dictarla (sin b/v, h muda, ll/y, z, c o g suaves ni acentos)" + (raras.length ? ": " + raras.join(", ") : ""));
ok(normalizarClave(" Mango-Tren  LUNA 472 ") === "mangotrenluna472", "La clave se lee igual con mayúsculas, espacios o guiones");
ok(normalizarClave("Canción Ñandú") === "cancionnandu" && normalizarClave("¡hola!") === "hola", "…y sin importar acentos, eñes ni signos");
ok(!claveValida("ab-12 c") && claveValida("abc123") && !claveValida("!!!!!!!") && !claveValida(null), "Una clave necesita al menos 6 letras o números");
const fija = [0, 1, 255, 0, 5];
const sugerida = sugerirClave(n => Uint8Array.from(fija.splice(0, n)));
ok(sugerida === `${PALABRAS[0]}-${PALABRAS[1]}-${PALABRAS[255]}-105`, "La clave sugerida son 3 palabras y un número de 3 cifras: " + sugerida);
const muchas = Array.from({ length: 300 }, () => sugerirClave());
ok(muchas.every(c => /^[a-z]+-[a-z]+-[a-z]+-[1-9]\d\d$/.test(c) && c.split("-").slice(0, 3).every(p => PALABRAS.includes(p)) && claveValida(c)), "Cada clave sugerida tiene ese formato y sirve como clave");
ok(new Set(muchas).size === 300, "Las claves sugeridas salen al azar (300 distintas)");
const tiradas = [[7, 8, 9], [253, 32], [255, 255], [0, 0]];
const sinSesgo = sugerirClave(() => Uint8Array.from(tiradas.shift()));
ok(sinSesgo === `${PALABRAS[7]}-${PALABRAS[8]}-${PALABRAS[9]}-100` && !tiradas.length, "El número no se carga hacia ningún lado: si el azar cae en la orilla, se vuelve a sacar (" + sinSesgo + ")");
ok(VUELTAS === 600000, "La llave sale de la clave con 600 000 vueltas de PBKDF2-SHA-256 (lo que pide OWASP)");
ok(await falla(prepararClave("abc"), "clave-corta") === true, "Con una clave corta no se cifra nada");

// ---------- Qué se comparte ----------
const c = contenidoDe(NOTA, "Cálculo diferencial");
ok(c.tipo === "apunte" && c.titulo === NOTA.titulo && c.cuerpo === NOTA.cuerpo && c.formato === NOTA.formato && c.materia === "Cálculo diferencial", "Se comparte el título, el texto con su formato y el nombre de la materia");
ok(c.fotos.length === 1 && c.fotos[0] === FOTO && c.hojas.length === 1 && c.hojas[0].trazos.length === 1 && c.sinImagenes === 0, "…y las fotos y las hojas a mano (solo imágenes de verdad y hojas con algo escrito)");
const personal = ["id", "etiquetas", "fijada", "recordar", "antes", "avance", "tarjetas", "audios", "subrayados", "equipo", "compartido", "editada"].filter(k => k in c);
ok(!personal.length, "Lo tuyo no viaja: etiquetas, fijada, recordatorios, avance, tarjetas, notas de voz, subrayados, equipo ni enlaces" + (personal.length ? ": " + personal.join(", ") : ""));
const pendientes = contenidoDe({ tipo: "pendientes", titulo: "Estudiar", cuerpo: "texto escondido", items: [{ id: "i1", texto: "Repasar", hecho: true, fecha: 1766000000000 }, { id: "i2", texto: "  ", hecho: false }] }, "");
ok(pendientes.tipo === "pendientes" && pendientes.items.length === 1 && pendientes.items[0].texto === "Repasar" && pendientes.items[0].hecho && pendientes.items[0].fecha === 1766000000000 && !("id" in pendientes.items[0]), "De una lista de pendientes van los pendientes con algo escrito, marcados o no, y su fecha");
ok(pendientes.cuerpo === "", "…pero no el texto que la app esconde en una lista de pendientes");
const entrega = contenidoDe({ tipo: "entrega", titulo: "Examen", cuerpo: "Temas 1 a 3", fecha: 1767000000000, clase: "examen", avance: "entregada" }, "Historia");
ok(entrega.tipo === "entrega" && entrega.fecha === 1767000000000 && entrega.clase === "examen" && !("avance" in entrega), "De una entrega va su fecha y si es tarea o examen (si ya la entregaste es tuyo)");
ok(contenidoDe({ tipo: "diario", titulo: "Mi día", cuerpo: "secreto" }, "").tipo === "apunte", "Un tipo que no se comparte (como el Diario) llega como apunte");
const soloTexto = contenidoDe(NOTA, "Cálculo diferencial", { imagenes: false });
ok(!soloTexto.fotos.length && !soloTexto.hojas.length && soloTexto.sinImagenes === 2, "Sin imágenes, la nota dice cuántas se quedaron fuera (1 foto y 1 hoja)");

// ---------- Cifrar y abrir ----------
const clave = "mango-tren-luna-472";
const preparada = await prepararClave(clave);
ok(preparada.clave === "mangotrenluna472" && preparada.sal.length === 16, "Preparar la clave da su versión escrita sin espacios y una sal nueva de 16 bytes");
const bytes = await sellar(c, preparada);
ok(bytes[0] === 1 && bytes[1] === 1 && new DataView(bytes.buffer, bytes.byteOffset + 30, 4).getUint32(0) === bytes.length - 34, "Encabezado: versión 1, comprimido, sal, iv y el largo de lo cifrado");
let abierta = await abrir(bytes, "Mango Tren Luna 472");
ok(abierta.titulo === c.titulo && abierta.cuerpo === c.cuerpo && abierta.formato === c.formato && abierta.materia === c.materia && abierta.fotos[0] === FOTO, "Se abre con la clave aunque la escribas distinto (mayúsculas y espacios)");
ok(abierta.hojas.length === 1 && JSON.stringify(abierta.hojas[0].trazos) === JSON.stringify(c.hojas[0].trazos), "La hoja a mano llega con sus trazos");

// Otra implementación (node:crypto y zlib) abre lo mismo: el formato es el que dice el archivo
function abrirAparte(b, claveEscrita) {
  const sal = b.subarray(2, 18), iv = b.subarray(18, 30), largo = new DataView(b.buffer, b.byteOffset + 30, 4).getUint32(0);
  const cifrado = b.subarray(34, 34 + largo);
  const d = createDecipheriv("aes-256-gcm", pbkdf2Sync(Buffer.from(normalizarClave(claveEscrita)), sal, 600000, 32, "sha256"), iv);
  d.setAAD(b.subarray(0, 34));
  d.setAuthTag(cifrado.subarray(cifrado.length - 16));
  const plano = Buffer.concat([d.update(cifrado.subarray(0, cifrado.length - 16)), d.final()]);
  return JSON.parse((b[1] & 1 ? inflateSync(plano) : plano).toString("utf8"));
}
ok(abrirAparte(bytes, clave).cuerpo === NOTA.cuerpo, "Otra implementación (node:crypto y zlib) la abre igual: PBKDF2-SHA-256, AES-GCM con el encabezado autenticado y deflate");
// Y al revés: lo que arma otra implementación con el mismo formato, Ucoral lo abre
function sellarAparte(objeto, claveEscrita, { version = 1, marcas = 1, plano = null } = {}) {
  const sal = randomBytes(16), iv = randomBytes(12);
  const datos = plano || (marcas & 1 ? deflateSync(Buffer.from(JSON.stringify(objeto))) : Buffer.from(JSON.stringify(objeto)));
  const encabezado = Buffer.alloc(34);
  encabezado[0] = version; encabezado[1] = marcas; sal.copy(encabezado, 2); iv.copy(encabezado, 18); encabezado.writeUInt32BE(datos.length + 16, 30);
  const k = createCipheriv("aes-256-gcm", pbkdf2Sync(Buffer.from(normalizarClave(claveEscrita)), sal, 600000, 32, "sha256"), iv);
  k.setAAD(encabezado);
  return new Uint8Array(Buffer.concat([encabezado, k.update(datos), k.final(), k.getAuthTag()]));
}
abierta = await abrir(sellarAparte({ titulo: "Hecha aparte", cuerpo: "sin comprimir" }, clave, { marcas: 0 }), clave);
ok(abierta.titulo === "Hecha aparte" && abierta.cuerpo === "sin comprimir" && abierta.tipo === "apunte", "Una nota hecha con otra implementación (y sin comprimir) también se abre");

ok(await falla(abrir(bytes, "mango-tren-luna-473"), "clave") === true, "Con otra clave no se abre (dice que la clave no es)");
ok(await falla(abrir(bytes.subarray(0, bytes.length - 40), clave), "incompleto") === true, "Si le falta un pedazo, dice que llegó incompleta (no que la clave está mal)");
ok(await falla(abrir(bytes.subarray(0, 20), clave), "incompleto") === true, "…aunque le falte casi todo");
const otraVersion = Uint8Array.from(bytes); otraVersion[0] = 2;
ok(await falla(abrir(otraVersion, clave), "version") === true, "Una nota de una versión más nueva de Ucoral pide actualizar");
const tocada = Uint8Array.from(bytes); tocada[40] ^= 1;
ok(await falla(abrir(tocada, clave), "clave") === true, "Si alguien cambió algo de lo cifrado, no se abre");
const otroLargo = Uint8Array.from(bytes); new DataView(otroLargo.buffer).setUint32(30, bytes.length - 35);
ok(await falla(abrir(otroLargo, clave), "clave") === true, "El encabezado también va autenticado (cambiar el largo no engaña a nadie)");
ok(await falla(abrir(new Uint8Array(0), clave), "danado") === true && await falla(abrir(Uint8Array.of(0, 1, 2), clave), "danado") === true, "Algo que no es una nota con clave se reconoce como dañado");
const grande = sellarAparte(null, clave, { plano: deflateSync(Buffer.from('{"titulo":"bomba","cuerpo":"' + "a".repeat(50 * 1024 * 1024) + '"}')) });
ok(grande.length < 120000, "(una nota de 50 MB comprimida cabe en " + Math.round(grande.length / 1024) + " KB)");
ok(await falla(abrir(grande, clave), "grande") === true, "Una nota armada para tumbar la página (50 MB comprimidos en un enlace) no se abre: pasa de 48 MB");
ok(await falla(sellar({ ...c, cuerpo: "a".repeat(49 * 1024 * 1024) }, preparada), "grande") === true, "Tampoco se puede compartir una nota de más de 48 MB");
abierta = await abrir(sellarAparte({ tipo: "diario", titulo: 5, cuerpo: ["x"], formato: { a: 1 }, materia: "M".repeat(500), items: "no", fotos: ["javascript:alert(1)", FOTO], hojas: [{ trazos: [{ p: ["<script>"] }] }], fecha: "mañana", clase: "nada", sinImagenes: -4, extra: "<b>" }, clave), clave);
ok(abierta.tipo === "apunte" && abierta.titulo === "5" && abierta.cuerpo === "" && abierta.formato === null && abierta.materia.length === 80 && Array.isArray(abierta.items) && !abierta.items.length, "Lo que llega se limpia: tipos que no se comparten, textos de verdad y largos con tope");
ok(abierta.fotos.length === 1 && abierta.fotos[0] === FOTO && !abierta.hojas.length && abierta.fecha === null && abierta.clase === "tarea" && abierta.sinImagenes === 0 && !("extra" in abierta), "…solo imágenes de verdad, hojas con trazos de verdad, fechas que son fechas y nada de campos extra");
ok(limpiarRecibido({ titulo: "x", items: [{ texto: "a" }, { texto: "" }, null, { texto: "b", hecho: 1 }] }).items.map(i => i.texto + i.hecho).join() === "afalse,btrue", "Los pendientes que llegan vacíos o rotos se quitan");

// ---------- El enlace ----------
const enlace = enlaceDe(bytes, PAGINA);
ok(enlace.startsWith(PAGINA + "#nota=") && /^[A-Za-z0-9_-]+$/.test(enlace.split("#nota=")[1]), "El enlace es la página de Ucoral con la nota después de #nota= (lo de después del # no sale del navegador)");
ok(!enlace.includes("mango") && !enlace.includes("Límites"), "El enlace no lleva la clave ni el texto");
const deEnlace = bytesDeEnlace(enlace);
ok(deEnlace && deEnlace.length === bytes.length && deEnlace.every((b, i) => b === bytes[i]), "Del enlace se sacan los mismos bytes");
ok(bytesDeEnlace(`Te paso mi apunte: ${enlace}. La clave te la digo en clase`)?.length === bytes.length, "…también de un mensaje con el enlace en medio (sin tomar el punto de después)");
ok(bytesDeEnlace("#nota=") === null && bytesDeEnlace("abc123.llave") === null && bytesDeEnlace("") === null && bytesDeEnlace(null) === null, "Un enlace sin nota, o uno del servidor, no se confunde");
let cortados = 0;
for (let quitar = 1; quitar <= 5; quitar++) if (await falla(abrir(bytesDeEnlace(enlace.slice(0, -quitar)), clave), "incompleto") === true) cortados++;
ok(cortados === 5, "Un enlace cortado (por una app que corta mensajes largos) dice que llegó incompleto, le falte lo que le falte");
const CLASE = "La derivada de una función mide qué tan rápido cambia su valor cuando cambia la variable. Geométricamente, es la pendiente de la recta tangente a la curva en un punto. Para calcularla usamos el límite del cociente incremental: cuando h tiende a cero, (f(x + h) − f(x)) / h se acerca a la derivada.\nReglas básicas:\n- la derivada de una constante es cero\n- la de x elevada a la n es n por x a la n menos uno\n- la derivada de una suma es la suma de las derivadas\nRegla del producto: (f·g)' = f'·g + f·g'. Regla del cociente: (f/g)' = (f'·g − f·g') / g². Regla de la cadena: si y = f(g(x)), entonces y' = f'(g(x))·g'(x).\nEjemplos de clase: derivar 3x² + 2x − 5 da 6x + 2; derivar sen(x²) da 2x·cos(x²). Tarea para el jueves: ejercicios 4 a 12 de la página 87, y repasar los límites laterales para el examen parcial del próximo martes.";
const tipica = contenidoDe({ tipo: "apunte", titulo: "Clase 3: derivadas", cuerpo: CLASE }, "Cálculo diferencial");
const r1 = await enlaceParaCompartir(tipica, preparada, PAGINA);
ok(r1.enlace && r1.sinImagenes === 0 && r1.enlace.length < 1600, `Un apunte de ${tipica.cuerpo.length} letras cabe en un enlace de ${r1.enlace?.length} caracteres`);
ok((await abrir(bytesDeEnlace(r1.enlace), clave)).cuerpo === tipica.cuerpo, "…y se abre con la clave");
const conFoto = contenidoDe({ ...NOTA, fotos: ["data:image/jpeg;base64," + randomBytes(150000).toString("base64")], hojas: [] }, "Cálculo");
const r2 = await enlaceParaCompartir(conFoto, preparada, PAGINA);
ok(r2.enlace && r2.sinImagenes === 1 && r2.enlace.length <= LIMITE_ENLACE, `Con una foto que no cabe, el enlace lleva solo el texto (${r2.enlace?.length} caracteres) y avisa que falta 1 imagen`);
const sinFoto = await abrir(bytesDeEnlace(r2.enlace), clave);
ok(sinFoto.cuerpo === NOTA.cuerpo && !sinFoto.fotos.length && sinFoto.sinImagenes === 1, "…quien la abre lee el texto y sabe que falta 1 imagen");
const conHoja = contenidoDe({ ...NOTA, fotos: [] }, "Cálculo");
const r3 = await enlaceParaCompartir(conHoja, preparada, PAGINA);
ok(r3.enlace && r3.sinImagenes === 0 && (await abrir(bytesDeEnlace(r3.enlace), clave)).hojas.length === 1, "Una hoja a mano chica sí cabe en el enlace");
const r4 = await enlaceParaCompartir(contenidoDe({ tipo: "apunte", titulo: "Larguísimo", cuerpo: randomBytes(20000).toString("base64") }, ""), preparada, PAGINA);
ok(r4.enlace === null && r4.sinImagenes === 0, "Una nota muy larga no cabe en un enlace (hay que mandar el archivo)");
ok(LIMITE_ENLACE === 8000, "El enlace se queda en 8 000 caracteres como máximo (WhatsApp, correo y Messenger lo aguantan)");

// ---------- El archivo ----------
const texto = archivoDe(bytes, PAGINA);
const json = JSON.parse(texto);
ok(json.app === "ucoral" && json.formato === "nota-con-clave" && json.version === 1 && typeof json.nota === "string", "El archivo dice qué es (app, formato y versión)");
ok(json.leeme.includes(PAGINA) && /clave/.test(json.leeme) && !texto.includes("Límites") && !texto.includes("mango"), "…trae cómo abrirlo, y no lleva ni el texto ni la clave");
const deArchivo = bytesDeArchivo(texto);
ok(deArchivo && deArchivo.length === bytes.length && (await abrir(deArchivo, clave)).fotos[0] === FOTO, "Del archivo se abre la nota completa, con sus fotos");
ok(bytesDeArchivo("no es json") === null && bytesDeArchivo("{}") === null && bytesDeArchivo(JSON.stringify({ app: "ucoral", version: 1, notas: [] })) === null && bytesDeArchivo(JSON.stringify({ app: "ucoral", formato: "nota-con-clave", nota: 5 })) === null, "Un archivo que no es una nota con clave (ni una copia de seguridad) no se confunde");

console.log(`\n${total - fallos} de ${total} bien`);
if (fallos) process.exit(1);
