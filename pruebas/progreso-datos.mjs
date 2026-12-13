// Datos de mentira para las pruebas de «Progreso» (pruebas/progreso-calculos.mjs y pruebas/progreso.mjs).
// «Hoy» es el miércoles 9 de diciembre de 2026 a las 3 de la tarde (hora local), así que la semana va del lunes 7
// al domingo 13 y la pasada del lunes 30 de noviembre al domingo 6 de diciembre.
export const AHORA = new Date(2026, 11, 9, 15, 0).getTime();
const f = (mes, dia, hora = 10, min = 0) => new Date(2026, mes, dia, hora, min).getTime();

export const materias = [
  { id: "fis", nombre: "Física", color: "coral", escala: 10, archivada: false,
    calificaciones: [{ id: "c1", nombre: "Parcial 1", valor: 9, peso: null }, { id: "c2", nombre: "Parcial 2", valor: 7, peso: null }],
    sesiones: [
      { f: f(10, 30), min: 40 },              // lunes pasado
      { f: f(11, 2, 14), min: 20 },           // miércoles pasado, antes de las 3
      { f: f(11, 2, 16), min: 50 },           // miércoles pasado, después de las 3 (no cuenta «a estas alturas»)
      { f: f(11, 4), min: 90 },               // viernes pasado: el día con más estudio
      { f: f(11, 7), min: 60 }, { f: f(11, 8), min: 30 }, { f: f(11, 9, 9), min: 45 }   // esta semana: 2 h 15 min
    ] },
  { id: "cal", nombre: "Cálculo", color: "sol", escala: 100, archivada: false,
    calificaciones: [{ id: "c3", nombre: "Examen", valor: 50, peso: null }],
    sesiones: [{ f: f(10, 26), min: 25 }] },
  // Archivada: ni su estudio ni sus calificaciones ni sus entregas cuentan
  { id: "qui", nombre: "Química", color: "mar", escala: 10, archivada: true,
    calificaciones: [{ id: "c4", nombre: "Lab", valor: 4, peso: null }],
    sesiones: [{ f: f(11, 8), min: 100 }] },
  // Sin estudio ni calificaciones: no aparece en las gráficas
  { id: "his", nombre: "Historia", color: "lila", escala: 10, archivada: false, calificaciones: [], sesiones: [] }
];

const nota = (id, tipo, extra) => ({ id, tipo, titulo: id, cuerpo: "", items: [], materia: "fis", etiquetas: [], fijada: false,
  creada: f(11, 1), editada: f(11, 1), borrada: null, fecha: null, clase: "tarea", avance: "pendiente", recordar: null, antes: null, ...extra });

export const notas = [
  nota("apunte-semana", "apunte", {
    creada: f(11, 8),
    tarjetas: [
      { id: "t1", oculto: "fuerza", oracion: "La fuerza es masa por aceleración.", creada: f(11, 8), ef: 2.5, n: 0, iv: 0, due: f(11, 8) },
      { id: "t2", oculto: "energía", oracion: "La energía se conserva.", creada: f(10, 20), ef: 2.5, n: 2, iv: 6, due: f(11, 20) }
    ],
    hojas: [{ id: "h1", creada: f(11, 9, 8), editada: f(11, 9, 8), renglon: 50, alto: 1400, trazos: [{ h: "pluma", c: "tinta", g: 3, p: [10, 10, 5, 2, 2, 0, 2, 2, 0] }], palabras: [] },
            { id: "h2", creada: f(11, 9, 8), editada: f(11, 9, 8), renglon: 50, alto: 1400, trazos: [], palabras: [] }],
    audios: [{ id: "a1", creada: f(11, 7), dur: 150, tipo: "audio/webm", marcas: [] }]
  }),
  nota("apunte-viejo", "apunte", { creada: f(10, 25) }),
  nota("idea-hoy", "idea", { creada: f(11, 9, 12), cuerpo: "Una idea" }),
  nota("entrega-manana", "entrega", { creada: f(11, 7), fecha: f(11, 10, 23, 59) }),
  nota("entrega-vencida", "entrega", { creada: f(10, 30), fecha: f(11, 7, 23, 59) }),
  nota("entrega-hecha", "entrega", { creada: f(10, 30), fecha: f(11, 11, 23, 59), avance: "entregada" }),
  nota("entrega-despues", "entrega", { creada: f(10, 30), fecha: f(11, 14, 23, 59) }),
  nota("entrega-archivada", "entrega", { creada: f(10, 30), fecha: f(11, 7, 9), materia: "qui" }),
  nota("entrega-borrada", "entrega", { creada: f(11, 8), fecha: f(11, 10, 9), borrada: f(11, 8, 12) }),
  nota("diario-2026-12-09", "diario", { creada: f(11, 9, 7), dia: "2026-12-09", animo: 4, cuerpo: "Hoy" })
];
