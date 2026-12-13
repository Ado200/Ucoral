// Cuentas de «Progreso» (js/progreso.js) con datos de mentira: estudio de la semana contra la pasada,
// racha, días, materias, calificaciones, entregas, tarjetas y lo hecho en la semana. No necesita navegador.
// Uso: node pruebas/progreso-calculos.mjs
import { estadisticas, escala, corta, vistaProgreso, rangoSemana } from "../js/progreso.js";
import { AHORA, materias, notas } from "./progreso-datos.mjs";

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };

// ---------- 1. Escala del eje y duraciones cortas ----------
ok(escala(0).tope === 0 && escala(0).paso === 0, "Sin estudio no hay escala");
ok(escala(18).paso === 5 && escala(18).tope === 20, "18 min: rayas de 5 en 5 hasta 20");
ok(escala(50).paso === 15 && escala(50).tope === 60, "50 min: rayas de 15 en 15 hasta 1 h");
ok(escala(90).paso === 30 && escala(90).tope === 90, "1 h 30: rayas de media hora");
ok(escala(200).paso === 60 && escala(200).tope === 240, "3 h 20: rayas de hora en hora hasta 4 h");
ok(escala(700).paso === 180 && escala(700).tope === 720, "Casi 12 h: rayas de 3 en 3 horas");
ok([18, 50, 70, 90, 125, 200, 700, 3000].every(m => { const e = escala(m); return e.tope >= m && e.tope / e.paso <= 4; }), "La escala siempre cubre el máximo con 4 rayas o menos");
ok(corta(45) === "45 min" && corta(60) === "1 h" && corta(90) === "1 h 30" && corta(125) === "2 h 5", "Duraciones cortas: 45 min, 1 h, 1 h 30, 2 h 5");

ok(rangoSemana(new Date(2026, 11, 7).getTime()) === "Del 7 al 13 de diciembre" && rangoSemana(new Date(2026, 10, 30).getTime()) === "Del 30 de noviembre al 6 de diciembre", "La semana se dice corta si no cambia de mes");

// ---------- 2. Estudio ----------
const e = estadisticas({ materias, notas, ahora: AHORA });
ok(e.semana.min === 135, `Esta semana: 2 h 15 min (dio ${e.semana.min})`);
ok(e.semana.antes === 60, `La semana pasada a estas alturas: 1 h (dio ${e.semana.antes}); lo del miércoles después de las 3 no cuenta`);
ok(e.racha === 4, `Racha de 4 días con hasta 2 descansos por semana (dio ${e.racha})`);
ok(e.hayEstudio, "Sabe que hay estudio anotado");
ok(e.dias.length === 14 && e.dias[0].clave === "2026-11-30" && e.dias[13].clave === "2026-12-13", "Los días van del lunes pasado al domingo de esta semana");
ok(e.dias.map(d => d.min).join(",") === "40,0,70,0,90,0,0,60,30,45,0,0,0,0", `Minutos por día (dio ${e.dias.map(d => d.min).join(",")})`);
ok(e.dias[9].hoy && e.dias.filter(d => d.hoy).length === 1, "Marca hoy (el miércoles)");
ok(e.dias.slice(10).every(d => d.futuro) && !e.dias.slice(0, 10).some(d => d.futuro), "Los días que faltan de esta semana van vacíos");
ok(!e.dias.some(d => d.min >= 100), "Lo de una materia archivada no cuenta");

// ---------- 3. Por materia ----------
ok(e.porMateria.map(x => x.nombre).join(",") === "Física,Cálculo", `De la que más a la que menos, sin archivadas ni materias sin estudio (dio ${e.porMateria.map(x => x.nombre)})`);
ok(e.porMateria[0].min === 335 && e.porMateria[1].min === 25, "Últimos 30 días por materia: 5 h 35 min y 25 min");
ok(estadisticas({ materias, notas, ahora: new Date(2027, 0, 20).getTime() }).porMateria.length === 0, "Más de 30 días después ya no hay estudio por materia");

// ---------- 4. Calificaciones ----------
ok(e.calificaciones.map(c => c.nombre).join(",") === "Cálculo,Física", "Calificaciones por orden alfabético, sin archivadas ni materias sin calificaciones");
const cal = e.calificaciones[0], fis = e.calificaciones[1];
ok(fis.prom === 8 && fis.escala === 10 && fis.aprobar === 6 && fis.cuantas === 2, "Física: promedio 8 de 10, aprueba con 6");
ok(cal.prom === 50 && cal.escala === 100 && cal.aprobar === 60, "Cálculo: 50 de 100, aprueba con 60");

// ---------- 5. Entregas, tarjetas y lo hecho ----------
ok(e.entregas.semana === 1 && e.entregas.vencidas === 1, `Entregas: 1 por entregar esta semana y 1 vencida (dio ${e.entregas.semana} y ${e.entregas.vencidas})`);
ok(e.tarjetas.porRepasar === 1 && e.tarjetas.total === 2, "Tarjetas: 1 por repasar de 2");
const h = e.hechas;
ok(h.apuntes === 1 && h.ideas === 1 && h.entregas === 1 && h.pendientes === 0, `Esta semana: 1 apunte, 1 idea y 1 entrega nuevos (dio ${JSON.stringify(h)})`);
ok(h.hojas === 1, "Cuenta solo las hojas a mano con algo escrito");
ok(h.voz === 1 && h.vozMin === 3 && h.tarjetas === 1, "1 nota de voz de 3 min y 1 tarjeta nueva");

// ---------- 6. Sin nada anotado ----------
const vacio = estadisticas({ materias: [], notas: [], ahora: AHORA });
ok(vacio.semana.min === 0 && vacio.racha === 0 && !vacio.hayEstudio && vacio.porMateria.length === 0 && vacio.calificaciones.length === 0, "Sin datos todo da cero y no falla");
const html = vistaProgreso(vacio);
ok(!html.includes("tb-columnas") && html.includes("Toca «Empezar»") && html.includes("Crea una materia"), "Sin estudio no dibuja gráficas y dice cómo empezar");

const tarde = estadisticas({ materias, notas, ahora: new Date(2027, 0, 20).getTime() });
ok(tarde.hayEstudio && tarde.dias.every(d => !d.min) && vistaProgreso(tarde).includes("No estudiaste ni la semana pasada ni esta") && !vistaProgreso(tarde).includes("tb-columnas"), "Si estas dos semanas no hubo estudio, lo dice en vez de dibujar una gráfica vacía");

// ---------- 7. Pantalla ----------
const pantalla = vistaProgreso(e, { estudiar: '<div class="hoy-estudio">x</div>' });
ok(pantalla.includes(">2 h 15 min<") && /▲<\/span> 1 h 15 min más<\/span> que la semana pasada a estas alturas/.test(pantalla), "La cifra grande trae la diferencia con la semana pasada a estas alturas");
ok((pantalla.match(/class="tb-col[^"]*" role="img"/g) || []).length === 10 && (pantalla.match(/tb-col futuro/g) || []).length === 4, "10 días con su barra y 4 por venir");
ok((pantalla.match(/class="tb-valor"/g) || []).length === 1 && pantalla.includes('<span class="tb-valor">1 h 30</span>'), "Solo el día con más estudio lleva su cifra");
ok((pantalla.match(/tabindex="0"/g) || []).length === 1, "La gráfica es una sola parada con Tab");
ok(pantalla.includes("Debajo de 60"), "Avisa con texto e ícono la materia debajo de lo mínimo");
ok((pantalla.match(/Ver como tabla/g) || []).length === 3, "Cada gráfica también se puede ver como tabla");
const malo = estadisticas({ materias: [{ ...materias[0], nombre: '<img src=x onerror="alert(1)">' }], notas: [], ahora: AHORA });
ok(!vistaProgreso(malo).includes("<img src=x"), "El nombre de una materia no puede meter código en la página");

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
