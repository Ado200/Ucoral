// Prueba de la Fase 3 sin navegador: entregas, recordatorios, horario y promedios.
// Uso: TZ=America/Cancun node pruebas/datos.mjs
import {
  grupoEntrega, cuandoRecordar, faltan, fechaLimite, promedio, limpiarMateria, normalizar, nuevaNota,
  claseAhora, clasesDeLaSemana, estaVacia, inicioDia, limpiarAudios
} from "../js/datos.js";
import { formatoTiempo, enlazarRenglones, mismoRenglon, tipoGrabacion, extensionDe } from "../js/grabadora.js";

let fallos = 0, total = 0;
const ok = (c, m) => { total++; if (c) console.log("✓ " + m); else { fallos++; console.log("✗ " + m); } };

// Martes 8 de diciembre de 2026, 10:15 (hora del aparato)
const AHORA = new Date(2026, 11, 8, 10, 15).getTime();
const en = (dias, h = 23, m = 59) => { const d = new Date(AHORA); d.setDate(d.getDate() + dias); d.setHours(h, m, 0, 0); return d.getTime(); };
const entrega = extra => normalizar(nuevaNota("entrega", { titulo: "x", ...extra }));

ok(grupoEntrega(entrega({ fecha: en(-1) }), AHORA) === "vencidas", "Una entrega de ayer está vencida");
ok(grupoEntrega(entrega({ fecha: en(0, 9, 0) }), AHORA) === "vencidas", "Una de hoy a las 9 (ya pasó) está vencida");
ok(grupoEntrega(entrega({ fecha: en(0) }), AHORA) === "hoy", "Una de hoy en la noche es de hoy");
ok(grupoEntrega(entrega({ fecha: en(1) }), AHORA) === "manana", "Una de mañana es de mañana");
ok(grupoEntrega(entrega({ fecha: en(5) }), AHORA) === "semana", "El domingo todavía es esta semana");
ok(grupoEntrega(entrega({ fecha: en(6, 0, 1) }), AHORA) === "despues", "El lunes siguiente ya es más adelante");
ok(grupoEntrega(entrega({ fecha: en(-3), avance: "entregada" }), AHORA) === "entregadas", "Lo entregado va aparte aunque haya vencido");
ok(grupoEntrega(entrega({}), AHORA) === "sinFecha", "Sin fecha va en «Sin fecha»");

ok(cuandoRecordar(entrega({ fecha: en(1), antes: 1440 })) === en(0), "«1 día antes» suena un día antes de la fecha límite");
ok(cuandoRecordar(entrega({ antes: 1440 })) === null, "Sin fecha límite, «antes» no suena");
ok(cuandoRecordar(entrega({ fecha: en(1), antes: 60, avance: "entregada" })) === null, "Lo entregado ya no suena");
ok(cuandoRecordar(normalizar(nuevaNota("idea", { cuerpo: "a", recordar: en(2, 8, 0) }))) === en(2, 8, 0), "Un recordatorio fijo suena a su hora");
ok(cuandoRecordar(normalizar(nuevaNota("idea", { cuerpo: "a", recordar: en(2), borrada: AHORA }))) === null, "Lo de la papelera no suena");

ok(faltan(en(3), AHORA) === "en 3 días", "Faltan 3 días: " + faltan(en(3), AHORA));
ok(faltan(AHORA + 2 * 3600000, AHORA) === "en 2 h", "Faltan 2 horas: " + faltan(AHORA + 2 * 3600000, AHORA));
ok(faltan(en(-2), AHORA) === "venció hace 2 días", "Venció hace 2 días: " + faltan(en(-2), AHORA));
ok(/^mañana, 11:59/.test(fechaLimite(en(1), AHORA)), "Fecha de mañana: " + fechaLimite(en(1), AHORA));

ok(promedio([{ valor: 8, peso: 30 }, { valor: 9, peso: 20 }]).toFixed(1) === "8.4", "Promedio ponderado (8 al 30 %, 9 al 20 %) = 8.4");
ok(promedio([{ valor: 8, peso: null }, { valor: 10, peso: 20 }]) === 9, "Si falta algún peso, promedio simple");
ok(promedio([{ valor: null, peso: 10 }]) === null, "Sin calificaciones no hay promedio");

const m = limpiarMateria({ id: "m1", nombre: "Cálculo", color: "inventado", clases: [{ dia: 2, inicio: "09:00", fin: "11:00", salon: "A-12" }, { dia: 4, inicio: "11:00", fin: "09:00" }], calificaciones: [{ nombre: "P1", valor: "8.5", peso: "" }] });
ok(m.color === "roca" && m.clases.length === 1 && m.clases[0].id && m.calificaciones[0].valor === 8.5 && m.calificaciones[0].peso === null && m.archivada === false,
  "Una materia se limpia: color válido, sin clases al revés, números de verdad");
const vieja = limpiarMateria({ id: "m2", nombre: "Vieja", color: "mar", creada: 5 });
ok(Array.isArray(vieja.clases) && vieja.profesor === "" && vieja.editada === 5, "Una materia de la Fase 1 queda con los campos nuevos");

const fis = limpiarMateria({ id: "m3", nombre: "Física", color: "sol", clases: [{ dia: 2, inicio: "12:00", fin: "13:30" }] });
const arch = limpiarMateria({ id: "m4", nombre: "Archivada", color: "sol", archivada: true, clases: [{ dia: 2, inicio: "10:00", fin: "12:00" }] });
const hoy = claseAhora([m, fis, arch], AHORA);
ok(hoy.ahora && hoy.ahora.materia.nombre === "Cálculo" && hoy.sigue.materia.nombre === "Física", "A las 10:15 del martes: ahora Cálculo, sigue Física (la archivada no cuenta)");
ok(clasesDeLaSemana([m, fis, arch]).length === 2, "El horario no incluye materias archivadas");

ok(!estaVacia(normalizar(nuevaNota("entrega", { fecha: en(1) }))), "Una entrega con solo fecha no se borra por vacía");
ok(inicioDia(AHORA, 1) === new Date(2026, 11, 9).getTime(), "Inicio del día siguiente");

// Notas de voz: el audio vive aparte; el apunte guarda la lista y los renglones enlazados
ok(!estaVacia(normalizar(nuevaNota("apunte", { audios: [{ id: "a1", dur: 4 }] }))), "Una nota de voz sin texto no se borra por vacía");
const limpios = limpiarAudios([{ id: "a1", creada: "5", dur: "12.5", marcas: [{ t: 9, texto: " Segundo " }, { t: "x", texto: "malo" }, { t: 2, texto: "Primero" }, { t: 3, texto: "  " }] }, null, { dur: 3 }]);
ok(limpios.length === 1 && limpios[0].dur === 12.5 && limpios[0].creada === 5 && limpios[0].tipo === "audio/webm", "Las grabaciones de una copia vieja o rara se limpian (sin id no entran)");
ok(limpios[0].marcas.map(m => m.texto).join("|") === "Primero|Segundo", "Los renglones enlazados quedan en orden y sin los vacíos o sin segundo");
ok(!("audios" in normalizar(nuevaNota("apunte"))), "Un apunte sin grabaciones no cambia de forma");
ok(formatoTiempo(0) === "0:00" && formatoTiempo(65.9) === "1:05" && formatoTiempo(3725) === "1:02:05", "La duración se escribe 0:00, 1:05 o 1:02:05");
ok(tipoGrabacion(t => t === "audio/mp4") === "audio/mp4" && tipoGrabacion(() => true) === "audio/webm;codecs=opus" && tipoGrabacion(() => false) === "", "Graba en el formato que sí sabe el navegador (Opus o, en Safari, MP4)");
ok(extensionDe("audio/webm;codecs=opus") === "webm" && extensionDe("audio/mp4") === "m4a" && extensionDe("audio/ogg;codecs=opus") === "ogg", "Al descargar, el archivo lleva la extensión correcta");
const voz = [{ id: "a1", marcas: [{ t: 1, texto: "Derivadas: regla de la cadena" }, { t: 30, texto: "Integrales por partes con ejemplos" }, { t: 70, texto: "Tarea para el lunes" }] }];
const enl = enlazarRenglones(["Integrales por partes con ejemplos", "", "Algo nuevo", "Derivadas: regla de la cadena (repasar)", "tarea para el LUNES"], voz);
ok(enl[0] && enl[0].t === 30 && enl[1] === null && enl[2] === null, "Cada renglón encuentra su momento aunque cambie de lugar; los nuevos no");
ok(enl[3] && enl[3].t === 1 && enl[4] && enl[4].t === 70, "Corregir un renglón, o cambiar mayúsculas y acentos, no rompe el enlace");
ok(enlazarRenglones(["Tarea para el lunes", "Tarea para el lunes"], voz).filter(Boolean).length === 1, "Un momento se usa una sola vez aunque el renglón se repita");
ok(!mismoRenglon("Hola", "Adiós") && !mismoRenglon("", "x") && mismoRenglon("La célula y sus partes", "la celula y sus partes"), "Renglones distintos no se confunden");

console.log(fallos ? `\n${fallos} de ${total} fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
