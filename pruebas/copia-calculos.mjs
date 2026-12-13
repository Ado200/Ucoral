// Copia de seguridad por dentro (js/copia.js), sin navegador: la verificación (cuántos apuntes, materias y notas de
// voz trae y una huella SHA-256 de todo), la copia cifrada con contraseña y abrir una copia revisando que esté completa.
// Uso: node pruebas/copia-calculos.mjs
import { verificacionDe, textoDeCopia, cifrarCopia, abrirCopia } from "../js/copia.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; if (c) console.log("✓ " + m); else { fallos++; console.log("✗ " + m); } };

const materias = [{ id: "m1", nombre: "Cálculo", calificaciones: [{ id: "c1", valor: 8 }] }];
const notas = [
  { id: "n1", tipo: "apunte", titulo: "Límites laterales", cuerpo: "El límite por la izquierda…", materia: "m1", editada: 5, audios: [{ id: "a1", dur: 3 }] },
  { id: "n2", tipo: "idea", titulo: "", cuerpo: "Grupo de estudio el jueves 🙂", editada: 6 }
];
const grabaciones = [["a1", "data:audio/webm;base64,AAAA"]];
const FECHA = "2026-12-13T19:00:00.000Z";

// Verificación
const v = await verificacionDe({ materias, notas, grabaciones });
ok(v.apuntes === 2 && v.materias === 1 && v.notasDeVoz === 1 && /^[a-f0-9]{64}$/.test(v.sha256), "La verificación cuenta apuntes, materias y notas de voz, con una huella SHA-256");
ok((await verificacionDe({ materias, notas, grabaciones })).sha256 === v.sha256, "La misma copia da la misma huella");
ok((await verificacionDe({ materias, notas: [{ ...notas[0], cuerpo: "otro" }, notas[1]], grabaciones })).sha256 !== v.sha256, "Si cambia un apunte, cambia la huella");
ok((await verificacionDe({ materias, notas, grabaciones: [["a1", "data:audio/webm;base64,AAAB"]] })).sha256 !== v.sha256, "Si cambia una nota de voz, cambia la huella");

// Copia normal (sin cifrar): se abre y se revisa
const texto = await textoDeCopia({ materias, notas, grabaciones, fecha: FECHA });
let r = await abrirCopia(texto);
ok(r.ok && !r.cifrada && r.verificada && r.datos.notas.length === 2 && r.datos.grabaciones.a1 === grabaciones[0][1], "Una copia normal se abre completa y revisada");
ok(r.resumen && r.resumen.apuntes === 2 && r.resumen.materias === 1 && r.resumen.notasDeVoz === 1 && r.resumen.fecha === FECHA, "Dice qué trae y de cuándo es");
r = await abrirCopia(texto.replace("El límite por la izquierda", "El límite por la derecha"));
ok(!r.ok && r.motivo === "danada", "Si alguien o algo cambió el archivo, la revisión lo nota (copia dañada)");
r = await abrirCopia(texto.replace("AAAA", "AAAB"));
ok(!r.ok && r.motivo === "danada", "También si se dañó una nota de voz");
r = await abrirCopia(texto.slice(0, Math.floor(texto.length / 2)));
ok(!r.ok && r.motivo === "no-es-copia", "Un archivo cortado a la mitad no es una copia");
r = await abrirCopia(JSON.stringify({ app: "ucoral", version: 1, materias, notas }));
ok(r.ok && !r.verificada && r.resumen.apuntes === 2, "Una copia de antes (sin verificación) se abre igual, avisando que no se pudo revisar");
r = await abrirCopia(JSON.stringify({ hola: 1 }));
ok(!r.ok && r.motivo === "no-es-copia", "Otro archivo JSON no es una copia");
// Si un apunte se cambió en dos aparatos, su «(otra versión)» lleva la misma nota de voz: viaja una sola vez
const conCopia = [...notas, { ...notas[0], id: "otra-1", titulo: "Límites laterales (otra versión)" }];
const repetida = [...grabaciones, ["a1", grabaciones[0][1]]];
r = await abrirCopia(await textoDeCopia({ materias, notas: conCopia, grabaciones: repetida, fecha: FECHA }));
ok(r.ok && r.verificada && r.resumen.notasDeVoz === 1, "Una nota de voz que comparten las dos versiones de un apunte va una sola vez y la copia se revisa bien");
r = await abrirCopia(JSON.stringify(await cifrarCopia({ materias, notas: conCopia, grabaciones: repetida, fecha: FECHA }, "mi gato come mango")), async () => "mi gato come mango");
ok(r.ok && r.verificada && r.resumen.notasDeVoz === 1, "Igual en la copia cifrada");

// Copia cifrada
const sobre = await cifrarCopia({ materias, notas, grabaciones, fecha: FECHA }, "mi gato come mango");
ok(sobre.app === "ucoral" && sobre.formato === "copia-cifrada" && sobre.sal && sobre.iv && sobre.datos && sobre.prueba, "La copia cifrada guarda solo lo necesario para abrirla");
ok(!/Límites|Cálculo|estudio|AAAA/.test(JSON.stringify(sobre)), "En la copia cifrada no se lee ningún título, materia ni nota de voz");
const intentos = [];
r = await abrirCopia(JSON.stringify(sobre), async n => { intentos.push(n); return n === 1 ? "mi perro come mango" : "mi gato come mango"; });
ok(r.ok && r.cifrada && r.verificada && r.datos.notas[1].cuerpo === notas[1].cuerpo, "Con la contraseña correcta se abre completa y revisada");
ok(intentos.join(",") === "1,2", "Si la contraseña no es, la vuelve a pedir");
r = await abrirCopia(JSON.stringify(sobre), async () => null);
ok(!r.ok && r.motivo === "cancelada", "Si no la escribes, no se abre");
const danado = { ...sobre, datos: (sobre.datos[0] === "A" ? "B" : "A") + sobre.datos.slice(1) };
r = await abrirCopia(JSON.stringify(danado), async () => "mi gato come mango");
ok(!r.ok && r.motivo === "danada", "Si el archivo cifrado se dañó, lo dice (no lo confunde con una contraseña equivocada)");

console.log(`\n${total - fallos} de ${total} bien`);
if (fallos) process.exit(1);
