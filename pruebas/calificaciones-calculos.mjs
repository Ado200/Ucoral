// Calificaciones por categoría sin navegador: limpiar las categorías, el promedio y lo que necesitas en lo que falta.
// Cada categoría (exámenes, tareas, proyectos…) vale un por ciento y, dentro de ella, sus calificaciones cuentan igual.
// Uso: node pruebas/calificaciones-calculos.mjs
import { limpiarMateria, promedio, resumenCalificaciones } from "../js/datos.js";
import { necesitas } from "../js/calculos.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; if (c) console.log("✓ " + m); else { fallos++; console.log("✗ " + m); } };
const cerca = (a, b) => a !== null && Math.abs(a - b) < 1e-9;

// Limpiar
const m = limpiarMateria({
  id: "m1", nombre: "Cálculo", color: "mar",
  categorias: [
    { id: "ex", nombre: "  Exámenes  ", peso: "50" },
    { id: "ta", nombre: "Tareas", peso: 30 },
    { id: "ex", nombre: "Repetida", peso: 10 },
    { nombre: "", peso: 150 },
    { id: "pr", nombre: "Proyectos", peso: -4 },
    null
  ],
  calificaciones: [{ nombre: "P1", valor: 8, peso: 20, categoria: "ex" }, { nombre: "T1", valor: 9, categoria: "no-existe" }, { nombre: "T2", valor: 7 }]
});
const cats = m.categorias || [];
ok(cats.length === 4 && cats.map(k => k.nombre).join("|") === "Exámenes|Tareas|Categoría|Proyectos",
  "Las categorías se limpian: sin repetidas ni vacías raras, y la que no tiene nombre se llama «Categoría»: " + cats.map(k => k.nombre).join("|"));
ok(cats[0]?.peso === 50 && cats[1]?.peso === 30 && cats[2]?.peso === 100 && cats[3]?.peso === null && cats.every(k => k.id),
  "Cada categoría vale de 0 a 100 % (lo que no se puede leer queda sin valor) y tiene su id");
ok(m.calificaciones[0].categoria === "ex" && !("categoria" in m.calificaciones[1]) && !("categoria" in m.calificaciones[2]),
  "Una calificación guarda su categoría solo si esa categoría existe");
ok(m.calificaciones[0].peso === 20, "Lo que valía cada calificación se guarda aunque haya categorías (por si las quitas)");
ok(!("categorias" in limpiarMateria({ id: "m2", nombre: "Sin categorías", calificaciones: [{ valor: 8, categoria: "ex" }] })) &&
  !("categoria" in limpiarMateria({ id: "m2", nombre: "Sin categorías", calificaciones: [{ valor: 8, categoria: "ex" }] }).calificaciones[0]),
  "Una materia sin categorías queda igual que antes");
ok(limpiarMateria({ id: "m3", nombre: "Muchas", categorias: Array.from({ length: 20 }, (_, i) => ({ id: "c" + i, nombre: "C" + i, peso: 5 })) }).categorias?.length === 12,
  "Una materia tiene hasta 12 categorías");
ok(limpiarMateria({ id: "m4", nombre: "Larga", categorias: [{ id: "c", nombre: "x".repeat(90), peso: 10 }] }).categorias?.[0]?.nombre.length === 40,
  "El nombre de una categoría llega a 40 letras");

// Promedio con categorías: Exámenes 50 % (6 y 8, promedio 7), Tareas 30 % (10), Proyectos 20 % (sin calificar)
const CATS = [{ id: "ex", nombre: "Exámenes", peso: 50 }, { id: "ta", nombre: "Tareas", peso: 30 }, { id: "pr", nombre: "Proyectos", peso: 20 }];
const califs = [
  { nombre: "P1", valor: 6, peso: 10, categoria: "ex" }, { nombre: "P2", valor: 8, peso: 90, categoria: "ex" },
  { nombre: "Final", valor: null, categoria: "ex" }, { nombre: "T1", valor: 10, categoria: "ta" }
];
ok(cerca(promedio(califs, CATS), (50 * 7 + 30 * 10) / 80),
  "Promedio por categorías: cada una pesa lo suyo y la que aún no tiene calificaciones no cuenta (8.1): " + promedio(califs, CATS));
ok(cerca(promedio([...califs, { nombre: "Suelta", valor: 0 }], CATS), (50 * 7 + 30 * 10) / 80),
  "Una calificación sin categoría no cuenta cuando la materia tiene categorías");
ok(cerca(promedio([{ valor: 6, categoria: "ex" }, { valor: 8, categoria: "ex" }, { valor: 10, categoria: "ta" }], [{ id: "ex", peso: 50 }, { id: "ta", peso: null }]), 8),
  "Si una categoría con calificaciones no dice cuánto vale, el promedio es simple");
ok(promedio([{ valor: null, categoria: "ex" }], CATS) === null && promedio([{ valor: 9 }], CATS) === null, "Sin calificaciones que cuenten no hay promedio");
ok(cerca(promedio([{ valor: 8, peso: 30 }, { valor: 9, peso: 20 }], []), 8.4) && promedio([{ valor: 8, peso: null }, { valor: 10, peso: 20 }]) === 9,
  "Sin categorías el promedio es el de siempre (ponderado o simple)");

// Lo que dice el editor de la materia
const r = resumenCalificaciones([...califs, { nombre: "Suelta", valor: 5 }, { nombre: "", valor: null }], CATS);
ok(r.ponderado && cerca(r.llevas, 50 * 2 / 3 + 30), "Con categorías llevas la parte calificada de cada una (2 de 3 exámenes y la tarea = 63 %): " + r.llevas);
ok(r.sinCategoria === 1 && r.cuentan === 3, "Cuenta las calificaciones sin categoría (la fila vacía no) y las que sí cuentan");
ok((r.porCategoria || []).map(k => k.promedio === null ? "—" : k.promedio).join("|") === "7|10|—", "Da el promedio de cada categoría");
ok(r.suma === 100, "Suma lo que valen las categorías (100 %)");
const sinCats = resumenCalificaciones([{ valor: 8, peso: 30 }, { valor: 9, peso: 20 }, { valor: null, peso: 50 }]);
ok(sinCats.ponderado && sinCats.llevas === 50 && cerca(sinCats.promedio, 8.4),
  "Sin categorías llevas solo lo calificado (30 + 20 = 50 %, no lo que falta): " + sinCats.llevas);

// ¿Qué necesitas en lo que falta? Exámenes 50 % (P1 = 6 y el final), Tareas 50 % (T1 = 10)
const CAT2 = [{ id: "ex", peso: 50 }, { id: "ta", peso: 50 }];
const c2 = [{ valor: 6, categoria: "ex" }, { valor: null, categoria: "ex" }, { valor: 10, categoria: "ta" }];
ok(necesitas(c2, 6, 10, CAT2).texto === "ya la tienes asegurada", "Con categorías: el 6 ya está asegurado");
ok(necesitas(c2, 8, 10, CAT2).texto === "necesitas al menos 6.0 en lo que falta", "Con categorías: para 8 necesitas 6 en el final: " + necesitas(c2, 8, 10, CAT2).texto);
ok(necesitas(c2, 9.5, 10, CAT2).texto === "ya no alcanza (harían falta 12.0)", "Con categorías: el 9.5 ya no alcanza");
const c3 = [{ valor: 9, categoria: "ta" }, { valor: 7, categoria: "ta" }];
ok(necesitas(c3, 6, 10, [{ id: "ex", peso: 60 }, { id: "ta", peso: 40 }]).texto === "necesitas al menos 4.7 en lo que falta",
  "Una categoría sin calificaciones todavía cuenta entera como lo que falta: " + necesitas(c3, 6, 10, [{ id: "ex", peso: 60 }, { id: "ta", peso: 40 }]).texto);
ok(necesitas(c2, 8, 10, [{ id: "ex", peso: 50 }, { id: "ta", peso: null }]).texto === "pon cuánto vale cada categoría para calcularlo",
  "Si falta cuánto vale una categoría, lo pide");
ok(necesitas([{ valor: 6, categoria: "ex" }, { valor: 10, categoria: "ta" }, { valor: null }], 8, 10, CAT2).texto === null,
  "Sin nada pendiente en las categorías no hay nada que calcular (la que no tiene categoría no cuenta)");
ok(necesitas([{ valor: 8, peso: 50 }, { valor: null, peso: 50 }], 6, 10).texto === "necesitas al menos 4.0 en lo que falta" &&
  necesitas([{ valor: 8, peso: 50 }, { valor: null, peso: 50 }], 6, 10, []).texto === "necesitas al menos 4.0 en lo que falta",
  "Sin categorías se calcula como siempre");

console.log(`\n${total - fallos} de ${total} bien`);
if (fallos) process.exit(1);
