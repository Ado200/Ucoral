// Cuentas de las hojas a mano (js/trazos.js) sin navegador: guardar los trazos, simplificarlos, limpiar copias
// raras, dibujarlas en SVG, partirlas en renglones y buscar dentro de la letra aunque el lector se equivoque.
// Uso: node pruebas/trazos.mjs
import {
  ANCHO, ALTO_INICIAL, ALTO_MAXIMO, renglonPara, nuevaHoja, codificar, decodificar, simplificar, trazoGuardado, trazoDeGuardado,
  limpiarHojas, contorno, ruta, cajaDe, rayas, svgDeHoja, recorteVistaPrevia, renglones, huella, juntarPalabras, textoDeHojas,
  distancia, tolerancia, parecida, enLaLetra, cajasQueCoinciden, imagenDeHoja, imagenCompleta, descripcionDeHoja, esImagenSegura
} from "../js/trazos.js";
import { normalizar, estaVacia, textoDe, coincide, nuevaNota } from "../js/datos.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; if (c) console.log("✓ " + m); else { fallos++; console.log("✗ " + m); } };

// Un trazo en memoria: puntos [x, y, presión]
const trazo = (puntos, h = "pluma", c = h === "marca" ? "amarillo" : "tinta", g = 4) => ({ h, c, g, p: puntos });
const recta = (x0, y0, x1, y1, n = 40, z = () => 0.5) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, z(i / n)]);
// «Letras»: rayitas que ocupan un renglón (de y-alto a y), una junto a otra
const palabra = (x, y, letras = 5, alto = 20) => Array.from({ length: letras }, (_, k) => trazo([[x + k * 14, y, 0.5], [x + k * 14 + 5, y - alto, 0.6], [x + k * 14 + 10, y, 0.5]]));

// ---------- El renglón según la pantalla ----------
ok(renglonPara(1280) === 45 && renglonPara(1000) === 45, "En la computadora el renglón es de 45 (letra chica, con lápiz o mouse)");
ok(renglonPara(412) === 80 && renglonPara(320) === 90, `En el celular el renglón es más ancho, para escribir con el dedo (${renglonPara(412)} y ${renglonPara(320)})`);
const h0 = nuevaHoja(45, "cuadricula");
ok(h0.alto === ALTO_INICIAL && h0.fondo === "cuadricula" && !h0.trazos.length && h0.leida === 0 && h0.corregido === false && h0.id, "Una hoja nueva empieza vacía, del alto de una hoja carta");

// ---------- Guardar los puntos ----------
const pts = [[10.26, 20.74, 0.33], [11.1, 21.9, 0.5], [13.6, 22.2, 0.95], [13.6, 22.2, 1.4]];
const cod = codificar(pts);
ok(cod.every(Number.isInteger), "Los puntos se guardan como números enteros");
ok(cod.slice(3, 6).join() === "1,3,3", "Cada punto se guarda como la diferencia con el anterior (ocupa poco)");
const dec = decodificar(cod);
ok(dec.length === 4 && dec.every((q, i) => Math.abs(q[0] - pts[i][0]) <= 0.25 && Math.abs(q[1] - pts[i][1]) <= 0.25), "Al leerlos regresan con medio punto de precisión");
ok(Math.abs(dec[0][2] - 0.35) < 1e-9 && dec[3][2] === 1, "La presión se guarda en 20 niveles y nunca pasa de 1");
const t0 = trazo(recta(100, 100, 300, 140, 60, z => 0.2 + 0.6 * z), "pluma", "azul", 3.37);
const ida = trazoDeGuardado(JSON.parse(JSON.stringify(trazoGuardado(t0))));
ok(ida.c === "azul" && ida.g === 3.4 && ida.p.length === t0.p.length, "Un trazo guardado y vuelto a leer conserva color, grosor y puntos");

// ---------- Simplificar ----------
const derecha = simplificar(recta(0, 0, 200, 0, 200));
ok(derecha.length < 40, `Una raya recta queda con pocos puntos (${derecha.length} de 201)`);
ok(derecha.every((q, i) => !i || Math.hypot(q[0] - derecha[i - 1][0], q[1] - derecha[i - 1][1]) <= 10), "…pero con un punto al menos cada 10 unidades (para que la presión se respete)");
const ele = simplificar([...recta(0, 0, 100, 0, 50), ...recta(100, 0, 100, 100, 50).slice(1)]);
ok(ele.some(q => q[0] === 100 && q[1] === 0), "Una esquina nunca se pierde");
const conPresion = simplificar(recta(0, 0, 100, 0, 100, z => (z < 0.5 ? 0.1 : 0.9)));
ok(conPresion.some(q => q[2] === 0.1) && conPresion.some(q => q[2] === 0.9) && conPresion.length > 5, "Un cambio de presión a la mitad de la raya se conserva");
ok(simplificar([[1, 2, 0.5]]).length === 1 && simplificar([]).length === 0, "Un punto solo (como el de la i) se queda");

// ---------- Copias raras ----------
const raras = limpiarHojas([
  null, "hola", 7,
  {
    id: "x".repeat(200), renglon: "999", alto: -5, fondo: "<script>", texto: 42, corregido: "sí",
    trazos: [
      { h: "marca", c: "tinta", g: 900, p: [0, 0, 10, 1.6, "a", 2, 9] },
      { h: "<img>", c: "#f00", p: [1, 1, 1] },
      { h: "pluma", p: [1, 2] },
      null, { p: "no" }
    ],
    palabras: [{ t: "  mitosis ", x: "3.4", y: 5, w: -2, h: 9 }, { t: "" }, null, { t: "x".repeat(99) }]
  }
]);
const r0 = raras[0];
ok(raras.length === 1, "Se ignoran las hojas que no son hojas");
ok(r0.id.length === 80 && r0.renglon === 120 && r0.alto === 400 && r0.fondo === "renglones" && r0.texto === "42" && r0.corregido === true, "Los datos de una hoja se dejan dentro de lo razonable");
ok(r0.trazos.length === 2 && r0.trazos[0].h === "marca" && r0.trazos[0].c === "amarillo" && r0.trazos[0].g === 80, "Un marcatextos con un color de tinta queda amarillo y con grosor razonable");
ok(r0.trazos[0].p.join() === "0,0,10,2,0,2", "Los puntos quedan en enteros y en grupos de tres");
ok(r0.trazos[1].h === "pluma" && r0.trazos[1].c === "tinta", "Un trazo con nombres desconocidos queda como pluma negra");
ok(r0.palabras.length === 2 && r0.palabras[0].t === "mitosis" && r0.palabras[0].w === 0 && r0.palabras[0].x === 3 && r0.palabras[1].t.length === 60, "Las palabras leídas se limpian y se acortan");
ok(limpiarHojas(Array.from({ length: 80 }, () => ({}))).length === 50 && limpiarHojas("no").length === 0, "Hasta 50 hojas por apunte");
ok(limpiarHojas([{ alto: 1e9 }])[0].alto === ALTO_MAXIMO, `La hoja no crece más de ${ALTO_MAXIMO} de alto`);

// ---------- Dibujar ----------
const grosor = z => { const c = contorno(trazo(recta(100, 200, 400, 200, 30, () => z), "pluma", "tinta", 6)); let y0 = Infinity, y1 = -Infinity; for (const [, y] of c) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return y1 - y0; };
ok(grosor(0.9) > grosor(0.15) * 2, `Con más presión la raya sale más gruesa (${grosor(0.15).toFixed(1)} contra ${grosor(0.9).toFixed(1)})`);
const camino = ruta(contorno(t0));
ok(/^M[\d.]+ [\d.]+Q/.test(camino) && camino.endsWith("Z") && !/NaN|undefined/.test(camino), "El contorno se vuelve una ruta de SVG");
ok(ruta([]) === "" && /h0\.1Z$/.test(ruta([[5, 5]])), "Una ruta vacía o de un punto no truena");
const caja = cajaDe(trazo([[10, 20, 0.5], [30, 50, 0.5]], "pluma", "tinta", 4));
ok(caja.x0 === 8 && caja.y0 === 18 && caja.x1 === 32 && caja.y1 === 52, "La caja de un trazo incluye su grosor");
const rr = rayas("renglones", 50, 0, 400);
ok(rr.length === 7 && rr[0].y0 === 100, "Las rayas del papel empiezan en el segundo renglón (arriba queda espacio para el título)");
ok(rayas("cuadricula", 50, 0, 100).some(r => r.x0 === r.x1) && rayas("lisa", 50, 0, 400).length === 0, "La cuadrícula tiene rayas de arriba abajo y la hoja lisa no tiene");

const hoja = { ...nuevaHoja(45), trazos: [trazo(recta(100, 300, 300, 300), "marca"), ...palabra(100, 140), ...palabra(100, 185)].map(trazoGuardado) };
const svg = svgDeHoja(hoja, { titulo: 'Mi <script>alert("x")</script> & más', resaltes: [{ x: 100, y: 120, w: 70, h: 20 }] });
ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1414">'), "La hoja sale como SVG completo");
ok(!svg.includes("<script>") && svg.includes("<title>Mi &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; más</title>"), "El título del SVG va escapado (no puede meter código)");
ok(svg.indexOf('fill-opacity=".55"') < svg.indexOf('fill-opacity=".42"') && svg.indexOf('fill-opacity=".42"') < svg.indexOf('fill="#1f2a37"'), "Primero lo resaltado, luego el marcatextos y encima la tinta");
ok(!/NaN|undefined/.test(svg) && (svg.match(/<path /g) || []).length === 13, "Cada trazo es una ruta (y el papel lleva sus rayas y su margen)");
const rec = recorteVistaPrevia(hoja, 700);
ok(rec && rec.y0 > 80 && rec.y1 < 360 && rec.y1 - rec.y0 >= 45 * 2.5, `La vista previa se recorta a lo escrito (${Math.round(rec.y0)} a ${Math.round(rec.y1)})`);
ok(recorteVistaPrevia(nuevaHoja()) === null, "Una hoja vacía no tiene vista previa");

// ---------- Renglones ----------
const conPunto = [
  ...palabra(100, 140), ...palabra(220, 142, 3),
  trazo([[300, 112, 0.5], [301, 113, 0.5]]),                        // el punto de una i, arriba del primer renglón
  ...palabra(100, 185, 6),
  trazo(recta(600, 100, 620, 400)),                                 // una flecha que cruza varios renglones
  trazo(recta(100, 300, 400, 300), "marca"),                       // el marcatextos no se lee
  ...palabra(100, 275, 4)
];
const rs = renglones(conPunto);
ok(rs.length === 3, `Los trazos se juntan por renglón (${rs.length} renglones)`);
ok(rs[0].trazos.includes(8) && rs[0].trazos.length === 9, "El punto de la i se va con su renglón");
ok(!rs.some(r => r.trazos.includes(15)) && !rs.some(r => r.trazos.includes(16)), "Un dibujo alto y el marcatextos no se leen como texto");
ok(rs[0].caja.y1 < rs[1].caja.y0 && rs[1].caja.y1 < rs[2].caja.y0, "Los renglones van de arriba abajo");
// Un título grande (sus puntos de la i salen un poco más grandes), un círculo de un trazo y una palabra corrida de un trazo
const circulo = (cx, cy, rx, ry) => Array.from({ length: 41 }, (_, i) => [cx + rx * Math.cos(i / 40 * 2 * Math.PI), cy + ry * Math.sin(i / 40 * 2 * Math.PI), 0.5]);
const pagina2 = [
  ...Array.from({ length: 6 }, (_, k) => trazo([[100 + k * 30, 140, 0.5], [110 + k * 30, 102, 0.6], [120 + k * 30, 140, 0.5]])),
  trazo([[131, 86, 0.5], [134, 91, 0.5]]), trazo([[191, 86, 0.5], [194, 91, 0.5]]),
  ...palabra(100, 200, 8), ...palabra(100, 245, 8),
  trazo(circulo(700, 420, 30, 28)),
  trazo(Array.from({ length: 61 }, (_, i) => [100 + i * 200 / 60, 328 + 23 * Math.sin(i / 3), 0.5]))
];
const rs2 = renglones(pagina2);   // el círculo va solo, entre renglones (como dibujar una célula al lado)
ok(rs2.length === 4 && rs2[0].trazos.length === 8, `Los puntos de las íes de un título grande se van con el título (${rs2.length} renglones, ${rs2[0] && rs2[0].trazos.length} trazos en el título)`);
ok(!rs2.some(r => r.trazos.includes(24)), "Un círculo de un solo trazo es dibujo, no letra");
ok(rs2[3] && rs2[3].trazos.join() === "25", "Una palabra corrida de un solo trazo sí se lee");
const hA = huella(palabra(100, 140).map(trazoGuardado)), hB = huella(palabra(100, 140).map(trazoGuardado)), hC = huella(palabra(101, 140).map(trazoGuardado));
ok(hA === hB && hA !== hC, "Un renglón que no cambió tiene la misma huella (no se vuelve a leer)");

// ---------- Lo que se leyó ----------
const juntas = juntarPalabras([
  [{ t: "Mitosis,", x: 10, y: 10, w: 60, h: 20, conf: 80 }, { t: "fases", x: 90, y: 11, w: 40, h: 20, conf: 15 }, { t: "a", x: 140, y: 10, w: 8, h: 20, conf: 90 }],
  [{ t: "mitosis", x: 12, y: 11, w: 58, h: 19, conf: 60 }, { t: "4", x: 140, y: 10, w: 8, h: 20, conf: 70 }, { t: "Mitocis", x: 11, y: 10, w: 60, h: 20, conf: 55 }],
  [{ t: "célula", x: 5, y: 60, w: 50, h: 20, conf: 70 }, { t: "—", x: 70, y: 60, w: 10, h: 4, conf: 99 }]
]);
ok(juntas.map(w => w.t).join(" ") === "Mitosis Mitocis 4 célula", `Se juntan las lecturas: sin repetir, sin signos sueltos, sin lo poco seguro (${juntas.map(w => w.t).join(" ")})`);
const leida = { ...hoja, texto: "La Mitosis tiene fases", palabras: [{ t: "Mitosis", x: 100, y: 120, w: 70, h: 20 }, { t: "fotosíntesis", x: 100, y: 165, w: 90, h: 20 }, { t: "elviernes", x: 200, y: 165, w: 60, h: 20 }] };
ok(textoDeHojas([leida]).includes("La Mitosis tiene fases") && textoDeHojas([leida]).includes("fotosíntesis"), "Se busca en el texto y en las otras lecturas de cada palabra");

// ---------- Buscar en tu letra ----------
ok(distancia("mitosis", "mitocis") === 1 && distancia("abc", "abcdefgh", 3) === 4, "La distancia entre palabras cuenta letras cambiadas (y se rinde pronto)");
ok(tolerancia("mesa") === 0 && tolerancia("fases") === 1 && tolerancia("fotosintesis") === 2, "Más letras, más tolerancia (las palabras cortas, exactas)");
ok(parecida("mitosis", "mitocis") && parecida("fotosintesis", "fotosintosls") && !parecida("mesa", "musa") && !parecida("celula", "nebula"), "Una o dos letras de diferencia, según el largo");
ok(parecida("viernes", "elviernes") && parecida("calculo", "elcalcuio"), "Encuentra la palabra aunque el lector la pegue a otra");
ok(enLaLetra([leida], "mitosis") && enLaLetra([leida], "mitocis") && enLaLetra([leida], "fotosintesis") && enLaLetra([leida], "viernes"), "Encuentra en la letra lo escrito, sin acentos y con una letra cambiada");
ok(!enLaLetra([leida], "zanahoria") && !enLaLetra([], "mitosis") && !enLaLetra(undefined, "mitosis"), "No encuentra lo que no está");
const cajas = cajasQueCoinciden(leida, ["mitocis"]);
ok(cajas.length === 1 && cajas[0].x === 100 && cajas[0].y === 120 && cajasQueCoinciden(leida, []).length === 0, "Sabe dónde está en la hoja lo que buscaste (para resaltarlo)");

// ---------- Imágenes ----------
const img = imagenDeHoja(leida, { resaltes: cajas });
ok(img.startsWith("data:image/svg+xml;charset=utf-8,%3Csvg") && esImagenSegura(img), "La vista previa es una imagen SVG en data: (segura para la página)");
ok(imagenDeHoja(leida, { resaltes: cajas }) === img && imagenDeHoja(leida) !== img, "La vista previa se guarda en memoria mientras la hoja y lo resaltado no cambien");
ok(decodeURIComponent(img).includes('fill="#ffd43b" fill-opacity=".55"'), "La vista previa resalta lo encontrado");
const completa = imagenCompleta(leida);
ok(esImagenSegura(completa) && /viewBox="0 0 1000 /.test(decodeURIComponent(completa)), "Para compartir e imprimir va la hoja a lo ancho");
ok(imagenDeHoja(nuevaHoja()) === "" && imagenCompleta(nuevaHoja()) === "", "Una hoja vacía no tiene imagen");
ok(descripcionDeHoja(leida, 1) === "Hoja a mano 2: La Mitosis tiene fases" && descripcionDeHoja({ texto: "x".repeat(300) }).length < 180, "El lector de pantalla oye lo que dice la hoja");
ok(esImagenSegura("data:image/jpeg;base64,/9j/4AAQSkZJRg==") && esImagenSegura("data:image/png;base64,iVBORw0KGgo="), "Las fotos normales pasan");
ok(!esImagenSegura("javascript:alert(1)") && !esImagenSegura("https://ejemplo.com/a.png") && !esImagenSegura("data:text/html,<b>") && !esImagenSegura(null), "Nada de direcciones de afuera, código o páginas");
ok(!esImagenSegura('data:image/png;base64,AAAA" onerror="alert(1)') && !esImagenSegura("data:image/png;base64," + "A".repeat(500) + '" onerror="alert(1)'), "Una «imagen» con comillas metidas no pasa (aunque estén al final)");

// ---------- En el apunte ----------
const sucia = normalizar({ ...nuevaNota("apunte"), fotos: ["data:image/jpeg;base64,/9j/4AAQ", 'x" onerror="alert(1)', "https://ejemplo.com/a.png"], hojas: [{ ...leida, trazos: leida.trazos }, "basura"] });
ok(sucia.fotos.length === 1 && sucia.fotos[0].startsWith("data:image/jpeg"), "Al abrir una copia o una nota de la nube, solo se quedan las fotos de verdad");
ok(sucia.hojas.length === 1 && sucia.hojas[0].palabras.length === 3, "Al abrir un apunte, sus hojas se limpian");
ok(!estaVacia(sucia) && estaVacia({ ...nuevaNota("apunte"), hojas: [nuevaHoja()] }), "Un apunte con una hoja escrita no está vacío; con una hoja en blanco, sí");
ok(textoDe(sucia, new Map()).includes("fotosíntesis"), "El texto del apunte incluye lo leído de su letra");
ok(coincide(sucia, "Mitocis", new Map()) && coincide(sucia, "fotosintesis tiene", new Map()) && !coincide(sucia, "mitosis zanahoria", new Map()), "Buscar encuentra el apunte por su letra (todas las palabras tienen que estar)");
ok(!coincide({ ...nuevaNota("apunte"), cuerpo: "mitocis" }, "mitosis", new Map()), "Lo parecido solo vale en la letra a mano (en el texto escrito, exacto)");

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
