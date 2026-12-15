// Exportar una materia (js/exportar.js), sin navegador: el documento de la materia (apuntes en orden, entregas,
// pendientes, ideas y calificaciones), el Markdown, el Word (.docx), la hoja para imprimir (PDF) y el ZIP que los empaca.
// Los archivos se revisan por fuera: python3 abre los ZIP y el XML, markdown-it lee el Markdown y mammoth lee el Word.
// Uso: node pruebas/exportar-calculos.mjs
// (necesita: npm install --no-save --no-package-lock markdown-it@15.0.3 mammoth@1.13.1)
import { crc32 as crcDeNode } from "node:zlib";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import MarkdownIt from "markdown-it";
import mammoth from "mammoth";
import { crc32, zip, bloquesDeTexto, notasParaExportar, documentoDeMateria, aMarkdown, aDocx, aHtmlImprimible, nombreDeArchivo } from "../js/exportar.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; if (c) console.log("✓ " + m); else { fallos++; console.log("✗ " + m); } };
const utf8 = s => new TextEncoder().encode(s);
const md = new MarkdownIt({ html: true });   // como GitHub u Obsidian: entiende <u>, <sup>, <mark>…
const carpeta = mkdtempSync(join(tmpdir(), "ucoral-exportar-"));

// Abre un ZIP con Python (otra implementación, no la nuestra): nombres, CRC, nombres en UTF-8 y si cada XML está bien formado
function abrirZip(bytes) {
  const ruta = join(carpeta, "archivo.zip");
  writeFileSync(ruta, bytes);
  return JSON.parse(execFileSync("python3", ["-I", "-c", `
import json, sys, zipfile, xml.dom.minidom
z = zipfile.ZipFile(sys.argv[1])
r = {"nombres": z.namelist(), "malo": z.testzip(), "utf8": all(i.flag_bits & 0x800 for i in z.infolist()), "xml": {}, "textos": {}, "tamanos": {}}
for n in z.namelist():
    d = z.read(n)
    r["tamanos"][n] = len(d)
    if n.endswith((".xml", ".rels", ".md", ".txt")):
        r["textos"][n] = d.decode("utf-8")
        if n.endswith((".xml", ".rels")):
            try:
                xml.dom.minidom.parseString(d); r["xml"][n] = "ok"
            except Exception as e:
                r["xml"][n] = str(e)
print(json.dumps(r))
`, ruta], { encoding: "utf8" }));
}

// ---------- CRC-32 y ZIP ----------
{
  const azar = new Uint8Array(100000).map((_, i) => (i * 7919 + (i >> 3)) & 255);
  ok(crc32(utf8("Ucoral ✓ ñandú")) === crcDeNode(Buffer.from("Ucoral ✓ ñandú")) && crc32(new Uint8Array(0)) === 0 && crc32(azar) === crcDeNode(Buffer.from(azar)),
    "El CRC-32 da lo mismo que el de Node (texto con acentos, vacío y 100 KB)");
  const bytes = new Uint8Array(256).map((_, i) => i);
  const z = abrirZip(zip([{ nombre: "hola.txt", datos: "¡Hola, Ucoral!" }, { nombre: "carpeta/ñandú.md", datos: "# Título\n" }, { nombre: "datos.bin", datos: bytes }, { nombre: "vacío.txt", datos: "" }], new Date(2026, 11, 13, 10, 30)));
  ok(JSON.stringify(z.nombres) === JSON.stringify(["hola.txt", "carpeta/ñandú.md", "datos.bin", "vacío.txt"]) && z.malo === null,
    "El ZIP se abre con otro programa, con sus 4 archivos y sin errores de CRC");
  ok(z.utf8 && z.textos["hola.txt"] === "¡Hola, Ucoral!" && z.textos["carpeta/ñandú.md"] === "# Título\n" && z.tamanos["datos.bin"] === 256 && z.tamanos["vacío.txt"] === 0,
    "Los nombres con acentos van en UTF-8 y el contenido llega igual");
}

// ---------- Texto plano → bloques ----------
{
  let b = bloquesDeTexto("Hola\nmundo\n\n\nOtro párrafo");
  ok(b.length === 2 && b[0].tipo === "parrafo" && b[0].partes.length === 3 && b[0].partes[0].texto === "Hola" && b[0].partes[1].salto && b[0].partes[2].texto === "mundo" && b[1].partes[0].texto === "Otro párrafo",
    "Los renglones seguidos son un párrafo (con saltos) y una línea vacía separa párrafos");
  b = bloquesDeTexto("Ideas de apoyo:\n- uno\n* dos\n• tres\n\nConclusión");
  ok(b.map(x => x.tipo).join() === "parrafo,elemento,elemento,elemento,parrafo" && b.slice(1, 4).every(x => !x.ordenada && x.nivel === 0 && x.lista === b[1].lista) && b[3].partes[0].texto === "tres",
    "Los renglones con guion, asterisco o viñeta son una lista, aunque vengan pegados a un párrafo");
  b = bloquesDeTexto("3. tres\n4) cuatro");
  ok(b.length === 2 && b.every(x => x.tipo === "elemento" && x.ordenada && x.inicio === 3), "Una lista numerada guarda dónde empieza (3)");
  b = bloquesDeTexto("  - sangrado\n- normal\n  - adentro\n        - muy adentro");
  ok(b.map(x => x.nivel).join() === "0,0,1,2", "La sangría de una lista nunca brinca niveles (ni empieza adentro)");
  b = bloquesDeTexto("-5 grados\n1.5 metros\n---\n2026. Fue un buen año");
  ok(b.length === 1 && b[0].tipo === "parrafo" && b[0].partes.filter(p => p.salto).length === 3, "Un número negativo, un decimal, una raya o un año no son listas");
  ok(bloquesDeTexto("").length === 0 && bloquesDeTexto("   \n \t \n").length === 0, "Un texto vacío no da bloques");
  b = bloquesDeTexto("- a\n\n- b");
  ok(b.length === 2 && b[0].lista !== b[1].lista, "Dos listas separadas por una línea vacía son listas distintas");
}

// ---------- La materia como documento ----------
const DIA = 864e5, BASE = new Date(2026, 11, 1, 12).getTime();
const materia = {
  id: "m1", nombre: "Cálculo diferencial", profesor: "Dra. Pérez", escala: 10, categorias: [],
  calificaciones: [{ id: "c1", nombre: "Parcial 1", valor: 8.5, peso: 30 }, { id: "c2", nombre: "Tareas", valor: 10, peso: 20 }, { id: "c3", nombre: "Final", valor: null, peso: 50 }]
};
const nota = (id, extra) => ({ id, tipo: "apunte", titulo: "", cuerpo: "", materia: "m1", creada: BASE, editada: BASE, etiquetas: [], items: [], fotos: [], hojas: [], audios: [], ...extra });
const notas = [
  nota("n1", { titulo: "Límites", cuerpo: "Definición\n\n- izquierda\n- derecha", creada: BASE + 3 * DIA, etiquetas: ["parcial"] }),
  nota("n2", { titulo: "Derivadas", cuerpo: "Regla de la cadena\n\n1. derivar afuera\n2. por la de adentro", creada: BASE + DIA }),
  nota("n3", { tipo: "entrega", titulo: "Tarea 1", fecha: BASE + 20 * DIA, clase: "tarea", avance: "proceso" }),
  nota("n4", { tipo: "entrega", titulo: "Examen parcial", fecha: BASE + 10 * DIA, clase: "examen", avance: "pendiente", cuerpo: "Temas 1 a 3" }),
  nota("n5", { tipo: "entrega", titulo: "Proyecto", clase: "proyecto", avance: "pendiente", fecha: null }),
  nota("n6", { tipo: "pendientes", titulo: "Estudiar", cuerpo: "texto escondido", items: [{ id: "i1", texto: "Repasar", hecho: true }, { id: "i2", texto: "  ", hecho: false }, { id: "i3", texto: "Ejercicios", hecho: false }] }),
  nota("n7", { tipo: "idea", cuerpo: "Grupo de estudio el jueves\ncon Ana" }),
  nota("n8", { titulo: "En la papelera", borrada: BASE }),
  nota("n9", { titulo: "De otra materia", materia: "m2" }),
  nota("n10", { tipo: "diario", titulo: "Mi diario", cuerpo: "privado" }),
  nota("n11", { titulo: "Clase grabada", creada: BASE + 5 * DIA, audios: [{ id: "a1", dur: 83 }, { id: "a2", dur: 45.4 }] }),
  nota("n12", {}),
  nota("n13", { titulo: "Con fotos", creada: BASE + 6 * DIA, fotos: ["data:image/jpeg;base64,AAAA"] })
];
const imagen = { mime: "image/jpeg", datos: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), ancho: 1200, alto: 900, src: "data:image/jpeg;base64,/9j/2Q==", nombre: "Foto 1" };
const opciones = { encabezado: ["Dra. Pérez", "Lun y Mié 7:00–9:00 · A-12"], imagenesDe: n => (n.fotos || []).length ? [imagen] : [], ahora: new Date(2026, 11, 13, 9).getTime() };

{
  const lista = notasParaExportar(materia, notas);
  ok(lista.map(n => n.id).join() === "n2,n1,n11,n13,n4,n3,n5,n6,n7",
    "Van los apuntes de la materia (no los borrados, ni los de otra materia, ni el diario, ni los vacíos): apuntes por fecha, entregas por cuándo se entregan");
  const doc = documentoDeMateria(materia, notas, opciones);
  ok(doc.titulo === "Cálculo diferencial" && doc.datos === "Dra. Pérez · Lun y Mié 7:00–9:00 · A-12" && /13 de diciembre de 2026/.test(doc.pie), "Arriba: la materia, su profesora, su horario y la fecha de hoy");
  ok(doc.secciones.map(s => s.titulo).join() === "Apuntes,Entregas,Pendientes,Ideas,Calificaciones", "Secciones en orden y solo las que tienen algo");
  const apuntes = doc.secciones[0].notas, entregas = doc.secciones[1].notas;
  ok(apuntes.map(n => n.titulo).join() === "Derivadas,Límites,Clase grabada,Con fotos" && entregas.map(n => n.titulo).join() === "Examen parcial,Tarea 1,Proyecto", "Cada apunte con su título y en orden");
  ok(/2 de diciembre de 2026/.test(apuntes[0].datos) && /#parcial/.test(apuntes[1].datos), "Cada apunte dice de cuándo es y sus etiquetas");
  ok(/Examen/.test(entregas[0].datos) && /11 de diciembre de 2026/.test(entregas[0].datos) && /Pendiente/.test(entregas[0].datos) && /En proceso/.test(entregas[1].datos) && /Sin fecha/.test(entregas[2].datos),
    "Cada entrega dice qué es, para cuándo y cómo va");
  const pend = doc.secciones[2].notas[0];
  ok(pend.bloques.length === 2 && pend.bloques.every(b => b.tipo === "tarea") && pend.bloques[0].hecha && !pend.bloques[1].hecha && pend.bloques[1].partes[0].texto === "Ejercicios",
    "Una lista de pendientes trae sus tareas (sin las vacías) y no el texto que la app esconde");
  ok(doc.secciones[3].notas[0].titulo === "Grupo de estudio el jueves", "Una idea sin título toma su primer renglón");
  {
    // Ese renglón ya es el título: abajo no se repite (las ideas casi nunca tienen título)
    const textoDe = b => b.partes.map(p => p.salto ? "\n" : p.texto || "").join("");
    const sinTitulo = (cuerpo, bloquesDe) => documentoDeMateria(materia, [nota("s1", { tipo: "idea", cuerpo })], { ...opciones, ...(bloquesDe ? { bloquesDe } : {}) }).secciones[0].notas[0];
    const dos = sinTitulo("Grupo de estudio el jueves\ncon Ana"), una = sinTitulo("  Llevar calculadora  ");
    ok(dos.bloques.length === 1 && textoDe(dos.bloques[0]) === "con Ana" && una.titulo === "Llevar calculadora" && una.bloques.length === 0,
      "En una idea sin título, su primer renglón no se repite debajo del título");
    const rico = sinTitulo("Definición\nEl límite", () => [{ tipo: "titulo", nivel: 1, partes: [{ texto: "Definición" }] }, { tipo: "parrafo", partes: [{ texto: "El límite" }] }]);
    ok(rico.titulo === "Definición" && rico.bloques.length === 1 && textoDe(rico.bloques[0]) === "El límite", "Tampoco si el primer renglón tiene formato (un subtítulo)");
    const larga = "Una idea muy larga que no cabe completa en el título porque pasa de sesenta letras";
    ok(sinTitulo(larga).titulo.endsWith("…") && textoDe(sinTitulo(larga).bloques[0]) === larga, "Si el renglón no cupo en el título, abajo va completo");
    const lista = sinTitulo("1. uno\n2. dos");
    ok(lista.titulo === "uno" && lista.bloques.length === 2 && lista.bloques.every(b => b.tipo === "elemento"), "Si empieza con una lista, el título va sin el número y la lista queda completa");
    const escondido = documentoDeMateria(materia, [nota("s2", { tipo: "pendientes", cuerpo: "texto escondido", items: [{ id: "i1", texto: "Repasar", hecho: false }] })], opciones).secciones[0].notas[0];
    ok(escondido.titulo === "Sin título", "Unos pendientes sin título no toman de título el texto que la app esconde");
  }
  const voz = apuntes[2].bloques.at(-1);
  ok(voz.tipo === "parrafo" && /2 notas de voz \(1:23 y 0:45\)/.test(voz.partes[0].texto) && /se escucha en Ucoral/.test(voz.partes[0].texto) && voz.partes[0].i,
    "Las notas de voz se mencionan con su duración (el audio se queda en Ucoral)");
  const conFoto = apuntes[3].bloques.find(b => b.tipo === "imagen");
  ok(conFoto && conFoto.nombre === "Foto 1" && conFoto.ancho === 1200, "Las fotos van con su tamaño");
  ok(!documentoDeMateria(materia, notas, { ...opciones, conImagenes: false }).secciones[0].notas[3].bloques.some(b => b.tipo === "imagen"), "Sin «fotos y hojas», no van imágenes");
  const ids = doc.secciones.flatMap(s => s.notas || []).flatMap(n => n.bloques).filter(b => b.tipo === "elemento").map(b => b.lista);
  ok(new Set(ids).size === 2 && ids.length === 4, "Cada lista del documento tiene su propio número (para que la numeración empiece en 1)");
  const califs = doc.secciones[4].bloques;
  const textos = califs.map(b => b.partes.map(p => p.texto || "").join(""));
  ok(textos[0] === "Parcial 1: 8.5 (vale 30 %)" && textos[1] === "Tareas: 10 (vale 20 %)" && textos[2] === "Final: sin calificación (vale 50 %)" && /^Promedio: 9.1 de 10 \(ponderado\)$/.test(textos[3]),
    "Calificaciones: cada una con su valor y el promedio, como en la app");
  const vacia = documentoDeMateria({ id: "m3", nombre: "" }, [], opciones);
  ok(vacia.titulo === "Materia" && vacia.secciones.length === 0, "Una materia sin nombre ni apuntes también se exporta");
}

// ---------- Markdown ----------
const doc = documentoDeMateria(materia, notas, opciones);
const unaNota = bloques => ({ titulo: "T", datos: "", pie: "", secciones: [{ titulo: "S", notas: [{ titulo: "N", datos: "", bloques }] }] });
const parrafo = (...partes) => ({ tipo: "parrafo", partes });
const cuerpoMd = bloques => aMarkdown(unaNota(bloques)).texto.split("### N\n\n")[1].trim();
{
  const r = aMarkdown(doc);
  ok(r.texto.startsWith("# Cálculo diferencial\n\n") && r.texto.includes("\n## Apuntes\n") && r.texto.includes("\n### Derivadas\n") && r.texto.includes("\n## Calificaciones\n"), "Markdown: # materia, ## sección, ### apunte");
  const html = md.render(r.texto);
  ok(/<h1>Cálculo diferencial<\/h1>/.test(html) && /<h2>Entregas<\/h2>/.test(html) && /<h3>Límites<\/h3>/.test(html), "Un lector de Markdown ve los títulos");
  ok(/<ul>\s*<li>izquierda<\/li>\s*<li>derecha<\/li>\s*<\/ul>/.test(html) && /<ol>\s*<li>derivar afuera<\/li>/.test(html), "… y las listas con viñetas y numeradas");
  ok(r.texto.includes("- [x] Repasar\n- [ ] Ejercicios"), "Las tareas van como casillas [x] y [ ]");
  ok(r.imagenes.length === 1 && r.imagenes[0].ruta === "imagenes/con-fotos-1.jpg" && r.imagenes[0].datos === imagen.datos && r.texto.includes("![Foto 1](imagenes/con-fotos-1.jpg)"), "Las fotos van en la carpeta imagenes/ con un nombre sin espacios");
  ok(/\*2 notas de voz/.test(r.texto), "La nota sobre las notas de voz va en cursiva");

  const raro = "Costo *total* <b>x</b> [enlace](y) _a_ `b` ~c~ a|b &amp; \\ fin";
  let t = cuerpoMd([parrafo({ texto: raro })]);
  ok(md.renderInline(t) === "Costo *total* &lt;b&gt;x&lt;/b&gt; [enlace](y) _a_ `b` ~c~ a|b &amp;amp; \\ fin", "Los caracteres especiales salen tal cual (no se vuelven formato, enlaces ni HTML)");
  t = cuerpoMd([parrafo({ texto: "# no es título" }, { salto: true }, { texto: "+ ni lista" }, { salto: true }, { texto: "1. ni número" }, { salto: true }, { texto: "> ni cita" }, { salto: true }, { texto: "===" })]);
  const h = md.render(t);
  ok(!/<h\d|<ul|<ol|<blockquote/.test(h) && (h.match(/<br>/g) || []).length === 4 && h.includes("# no es título") && h.includes("1. ni número"), "Un renglón que empieza con #, +, 1., > o === sigue siendo texto, y los saltos de renglón se respetan");
  t = cuerpoMd([parrafo({ texto: "Esto es " }, { texto: "muy importante ", b: true }, { texto: "y " }, { texto: "esto", i: true }, { texto: " no. " }, { texto: "Tachado", s: true })]);
  ok(t === "Esto es **muy importante** y *esto* no. ~~Tachado~~" && md.renderInline(t) === "Esto es <strong>muy importante</strong> y <em>esto</em> no. <s>Tachado</s>", "Negritas, cursivas y tachado como Markdown, con los espacios afuera");
  t = cuerpoMd([parrafo({ texto: "palabra" }, { texto: "\"cita\"", b: true }, { texto: "pegada" })]);
  ok(md.renderInline(t) === "palabra<strong>&quot;cita&quot;</strong>pegada", "Si ** no funcionaría (comillas pegadas a letras), se usa <strong>");
  t = cuerpoMd([parrafo({ texto: "ambas", b: true, i: true }, { texto: " " }, { texto: "sub", u: true }, { texto: " x" }, { texto: "2", sup: true }, { texto: " H" }, { texto: "2", sub: true }, { texto: "O " }, { texto: "ojo", fondo: "#fff1a8" })]);
  ok(t === "<strong><em>ambas</em></strong> <u>sub</u> x<sup>2</sup> H<sub>2</sub>O <mark>ojo</mark>", "Subrayado, superíndice, subíndice y resaltado van como HTML");
  t = cuerpoMd([{ tipo: "elemento", lista: 1, ordenada: false, nivel: 0, partes: [{ texto: "a" }] }, { tipo: "elemento", lista: 1, ordenada: false, nivel: 1, partes: [{ texto: "b" }, { salto: true }, { texto: "sigue" }] }, { tipo: "elemento", lista: 1, ordenada: false, nivel: 0, partes: [{ texto: "c" }] },
    { tipo: "elemento", lista: 2, ordenada: false, nivel: 0, partes: [{ texto: "otra lista" }] }]);
  const hl = md.render(t);
  ok(/<li>a\s*<ul>\s*<li>b<br>\s*sigue<\/li>\s*<\/ul>\s*<\/li>\s*<li>c<\/li>\s*<\/ul>/.test(hl) && (hl.match(/<ul>/g) || []).length === 3, "Listas anidadas, un salto dentro de un punto y dos listas seguidas que no se juntan");
  t = cuerpoMd([{ tipo: "elemento", lista: 1, ordenada: true, nivel: 0, inicio: 3, partes: [{ texto: "tres" }] }, { tipo: "elemento", lista: 1, ordenada: true, nivel: 0, inicio: 3, partes: [{ texto: "cuatro" }] }]);
  ok(/<ol start="3">\s*<li>tres<\/li>\s*<li>cuatro<\/li>/.test(md.render(t)), "Una lista numerada que empieza en 3 sigue empezando en 3");
  t = cuerpoMd([{ tipo: "titulo", nivel: 1, partes: [{ texto: "Tema" }] }, { tipo: "cita", partes: [{ texto: "Una cita" }, { salto: true }, { texto: "larga" }] }, { tipo: "linea" }, parrafo({ texto: "fin" })]);
  ok(/<h4>Tema<\/h4>/.test(md.render(t)) && /<blockquote>\s*<p>Una cita<br>\s*larga<\/p>\s*<\/blockquote>/.test(md.render(t)) && /<hr>/.test(md.render(t)), "Los títulos de adentro bajan de nivel (####), las citas y las líneas se conservan");
}

// ---------- Word (.docx) ----------
const docxBytes = aDocx(doc, { ahora: opciones.ahora });
{
  const z = abrirZip(docxBytes);
  const partes = ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/_rels/document.xml.rels", "word/styles.xml", "word/numbering.xml", "word/settings.xml", "docProps/core.xml", "docProps/app.xml"];
  ok(z.nombres[0] === "[Content_Types].xml" && partes.every(p => z.nombres.includes(p)) && z.malo === null, "El .docx es un ZIP sano con todas sus partes ([Content_Types].xml primero)");
  ok(Object.values(z.xml).every(v => v === "ok") && Object.keys(z.xml).length >= partes.length, "Todo su XML está bien formado");
  const tipos = z.textos["[Content_Types].xml"], rels = z.textos["word/_rels/document.xml.rels"], d = z.textos["word/document.xml"];
  ok(["/word/document.xml", "/word/styles.xml", "/word/numbering.xml", "/word/settings.xml", "/docProps/core.xml", "/docProps/app.xml"].every(p => tipos.includes(`PartName="${p}"`)) && tipos.includes('Extension="jpeg"'), "Cada parte tiene su tipo declarado");
  const imagenes = [...d.matchAll(/r:embed="([^"]+)"/g)].map(m => m[1]);
  const destinos = imagenes.map(id => (rels.match(new RegExp(`Id="${id}"[^>]*Target="([^"]+)"`)) || [])[1]);
  ok(imagenes.length === 1 && destinos.every(t => t && z.nombres.includes("word/" + t)) && z.tamanos["word/" + destinos[0]] === 4, "La foto va dentro del Word y su enlace apunta a ella");
  ok(/<wp:extent cx="5943600" cy="4457700"\/>/.test(d), "Una foto grande se achica al ancho de la hoja (6.5 pulgadas), sin deformarse");
  ok(d.includes('<w:pStyle w:val="Title"/>') && /Cálculo diferencial/.test(d) && (d.match(/w:val="Heading1"/g) || []).length === 5 && (d.match(/w:val="Heading2"/g) || []).length === 9, "Título, 5 secciones y 9 apuntes con sus estilos de título (salen en el panel de navegación de Word)");
  ok(d.includes("☑") && d.includes("☐") && /<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="\d+"\/><\/w:numPr>/.test(d), "Tareas con casillas y listas con numeración de Word");
  ok(/<w:lang w:val="es-MX"/.test(z.textos["word/styles.xml"]), "El Word revisa la ortografía en español");
  const n = z.textos["word/numbering.xml"];
  ok((n.match(/<w:startOverride w:val="1"\/>/g) || []).length >= 1 && n.indexOf("<w:num ") > n.lastIndexOf("<w:abstractNum "), "Cada lista numerada empieza en 1 (y la numeración está en el orden que pide Word)");
  ok(/<dc:title>Cálculo diferencial<\/dc:title>/.test(z.textos["docProps/core.xml"]), "El archivo dice de qué materia es");

  const malo = aDocx(unaNota([parrafo({ texto: "A & B <C> \"D\"\u0001\u0008 fin\tcon tab" }, { salto: true }, { texto: "  espacios  " })]), { ahora: opciones.ahora });
  const zm = abrirZip(malo), dm = zm.textos["word/document.xml"];
  ok(zm.xml["word/document.xml"] === "ok" && dm.includes("A &amp; B &lt;C&gt; &quot;D&quot; fin") && dm.includes("<w:tab/>") && dm.includes('<w:t xml:space="preserve">  espacios  </w:t>') && dm.includes("<w:br/>"),
    "Los caracteres especiales se escapan, los de control se quitan, y se respetan tabuladores, espacios y saltos");
  const formato = aDocx(unaNota([parrafo({ texto: "n", b: true, i: true, s: true, u: true, color: "#c0392b", fondo: "#fff1a8", sup: true }), { ...parrafo({ texto: "centrado" }), alineado: "center", sangria: 1 }]), { ahora: opciones.ahora });
  const df = abrirZip(formato).textos["word/document.xml"];
  ok(df.includes('<w:rPr><w:b/><w:i/><w:strike/><w:color w:val="C0392B"/><w:u w:val="single"/><w:shd w:val="clear" w:color="auto" w:fill="FFF1A8"/><w:vertAlign w:val="superscript"/></w:rPr>') && df.includes('<w:ind w:left="720"/><w:jc w:val="center"/>'),
    "El formato va en el orden que exige Word (negrita, cursiva, tachado, color, subrayado, resaltado, superíndice; sangría y centrado)");
  ok(aDocx(doc, { ahora: opciones.ahora }).every((x, i) => x === docxBytes[i]), "El mismo apunte da el mismo archivo");

  const r = await mammoth.convertToHtml({ buffer: Buffer.from(docxBytes) });
  const errores = r.messages.filter(m => m.type === "error");
  ok(!errores.length && /<h1>Apuntes<\/h1>/.test(r.value) && /<h2>Derivadas<\/h2>/.test(r.value) && /<ol><li>derivar afuera<\/li><li>por la de adentro<\/li><\/ol>/.test(r.value) && /<ul><li>izquierda<\/li><li>derecha<\/li><\/ul>/.test(r.value) && /<img [^>]*src="data:image\/jpeg;base64,/.test(r.value),
    "Otro lector de Word (mammoth) ve los títulos, las listas y la foto" + (errores.length ? ": " + errores.map(e => e.message).join("; ") : ""));
}

// ---------- Hoja para imprimir (PDF) ----------
{
  const peligro = documentoDeMateria({ id: "m1", nombre: "<script>alert(1)</script>" }, [nota("x1", { titulo: "<img src=x onerror=alert(1)>", cuerpo: "a & b" })], { imagenesDe: () => [{ ...imagen, src: "javascript:alert(1)" }, { ...imagen, src: 'data:image/png;base64,AA" onerror="x' }, imagen], ahora: opciones.ahora });
  const h = aHtmlImprimible(peligro);
  ok(h.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && h.includes("&lt;img src=x onerror=alert(1)&gt;") && h.includes("a &amp; b") && !/<script|<img src=x|javascript:|onerror="x/.test(h) && (h.match(/<img /g) || []).length === 1,
    "La hoja para imprimir escapa todo y solo deja imágenes seguras");
  const hd = aHtmlImprimible(doc);
  ok(/<h1>Cálculo diferencial<\/h1>/.test(hd) && /<h2>Apuntes<\/h2>/.test(hd) && /<h3>Derivadas<\/h3>/.test(hd) && /<ol>\s*<li>derivar afuera<\/li>/.test(hd) && /<li class="ex-tarea hecha">/.test(hd), "La hoja para imprimir trae títulos, listas y tareas");
}

// ---------- Nombre del archivo ----------
ok(nombreDeArchivo("Cálculo / Diferencial: 1", "docx") === "Cálculo Diferencial 1.docx" && nombreDeArchivo("", "md") === "Materia.md" && nombreDeArchivo("...", "zip") === "Materia.zip" && nombreDeArchivo("x".repeat(200), "md") === "x".repeat(80) + ".md",
  "El nombre del archivo sirve en Windows, Mac y Android (sin / : * ? \" < > |, ni muy largo)");

rmSync(carpeta, { recursive: true, force: true });
console.log(`\n${total - fallos} de ${total} bien`);
process.exit(fallos ? 1 : 0);
