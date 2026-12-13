// Los apuntes por dentro: tipos, materias, búsqueda y fechas. No toca la pantalla.

// Cada apunte tiene un tipo. Para agregar uno nuevo más adelante (diario, entrega, voz…) basta con sumarlo aquí.
import { limpiarHojas, textoDeHojas, enLaLetra, esImagenSegura } from "./trazos.js";

export const TIPOS = {
  apunte: { nombre: "Apunte", icono: "i-apunte", texto: true, lista: false, vacio: "Escribe tu apunte…" },
  pendientes: { nombre: "Pendientes", icono: "i-pendientes", texto: false, lista: true, vacio: "" },
  idea: { nombre: "Idea", icono: "i-idea", texto: true, lista: false, vacio: "¿Qué se te ocurrió?" },
  entrega: { nombre: "Entrega", icono: "i-entrega", texto: true, lista: false, vacio: "Instrucciones, qué hay que entregar, dónde se sube…" }
};

// El diario es un tipo oculto: no sale en las listas ni en el menú de crear (lo maneja js/diario.js)
TIPOS.diario = { nombre: "Diario", icono: "i-apunte", texto: true, lista: false, vacio: "", oculto: true };

// Entregas: qué es y en qué va
export const CLASES_ENTREGA = {
  tarea: "Tarea", examen: "Examen", proyecto: "Proyecto", exposicion: "Exposición", practica: "Práctica"
};
export const AVANCES = { pendiente: "Pendiente", proceso: "En proceso", entregada: "Entregada" };
export const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

// Colores de las materias: el nombre siempre se muestra junto al color, nunca el color solo
export const COLORES = [
  { id: "coral", nombre: "Coral" },
  { id: "turquesa", nombre: "Turquesa" },
  { id: "sol", nombre: "Sol" },
  { id: "alga", nombre: "Alga" },
  { id: "mar", nombre: "Mar" },
  { id: "lila", nombre: "Lila" },
  { id: "arena", nombre: "Arena" },
  { id: "roca", nombre: "Roca" }
];

export const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const sinAcentos = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function nuevaNota(tipo = "apunte", extra = {}) {
  const ahora = Date.now();
  return {
    id: nuevoId(), tipo, titulo: "", cuerpo: "",
    items: TIPOS[tipo] && TIPOS[tipo].lista ? [{ id: nuevoId(), texto: "", hecho: false }] : [],
    materia: null, etiquetas: [], fijada: false, creada: ahora, editada: ahora, borrada: null,
    fecha: null,          // entrega: fecha y hora límite (ms)
    clase: "tarea",       // entrega: tarea, examen, proyecto…
    avance: "pendiente",  // entrega: pendiente, proceso, entregada
    recordar: null,       // recordatorio: fecha y hora fija (ms)…
    antes: null,          // …o minutos antes de la fecha límite
    ...extra
  };
}

export function nuevaMateria(nombre, color = "coral") {
  const ahora = Date.now();
  return { id: nuevoId(), nombre: String(nombre).trim().slice(0, 60), color, profesor: "", clases: [], calificaciones: [], escala: 10, meta: null, archivada: false, creada: ahora, editada: ahora };
}

const hora = h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : null;
const numero = v => (v === "" || v === null || v === undefined || !isFinite(Number(v))) ? null : Number(v);

// Deja una materia guardada con todos sus campos (copias viejas, importadas o de la nube)
export function limpiarMateria(m, colores = COLORES) {
  const escala = Number(m.escala) === 100 ? 100 : 10;
  const meta = numero(m.meta);
  const metaLimpia = meta === null || meta < 0 ? null : Math.min(meta, escala);
  const categorias = limpiarCategorias(m.categorias);
  const deCategoria = new Set(categorias.map(k => k.id));
  return {
    id: m.id, nombre: String(m.nombre || "Materia").slice(0, 60),
    color: colores.some(c => c.id === m.color) ? m.color : "roca",
    profesor: String(m.profesor || "").slice(0, 80),
    clases: (Array.isArray(m.clases) ? m.clases : []).map(c => ({
      id: c.id || nuevoId(), dia: Math.min(6, Math.max(0, parseInt(c.dia, 10) || 0)),
      inicio: hora(c.inicio) || "07:00", fin: hora(c.fin) || "08:00", salon: String(c.salon || "").slice(0, 40),
      semana: ["A", "B"].includes(c.semana) ? c.semana : ""
    })).filter(c => c.fin > c.inicio),
    calificaciones: (Array.isArray(m.calificaciones) ? m.calificaciones : []).map(c => ({
      id: c.id || nuevoId(), nombre: String(c.nombre || "").slice(0, 60), valor: numero(c.valor), peso: numero(c.peso),
      ...(deCategoria.has(c.categoria) ? { categoria: c.categoria } : {})
    })),
    ...(categorias.length ? { categorias } : {}),
    escala, meta: metaLimpia,
    archivada: !!m.archivada,
    ...(Array.isArray(m.sesiones) && m.sesiones.length ? { sesiones: m.sesiones.slice(-400).map(s => ({ f: Number(s.f) || 0, min: Math.max(0, Math.round(Number(s.min) || 0)) })) } : {}),
    ...(limpiarEquipo(m.equipo) ? { equipo: limpiarEquipo(m.equipo) } : {}),
    creada: m.creada || 0, editada: m.editada || m.creada || 0
  };
}

// Materia en equipo (js/equipo.js): el id del equipo, su llave y su token; dueno solo lo tiene quien la compartió
const pieza = (x, largo) => typeof x === "string" && new RegExp(`^[A-Za-z0-9_-]{${largo}}$`).test(x) ? x : null;
export function limpiarEquipo(e) {
  if (!e || typeof e !== "object" || !pieza(e.id, "10,40") || !pieza(e.llave, "43") || !pieza(e.token, "20,64")) return null;
  return {
    id: e.id, llave: e.llave, token: e.token, ...(pieza(e.dueno, "20,64") ? { dueno: e.dueno } : {}),
    v: pieza(e.v, "1,80"), h: typeof e.h === "string" && /^[a-f0-9]{64}$/.test(e.h) ? e.h : null, desde: Number(e.desde) || 0
  };
}

// Categorías de las calificaciones de una materia (exámenes, tareas, proyectos…): hasta 12, sin repetir,
// y cada una vale de 0 a 100 % o todavía nada (null). Son de cada quien: no se comparten en un equipo.
export function limpiarCategorias(lista) {
  const vistas = new Set();
  return (Array.isArray(lista) ? lista : []).filter(k => k && typeof k === "object").map(k => {
    const peso = numero(k.peso);
    return {
      id: typeof k.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(k.id) ? k.id : nuevoId(),
      nombre: String(k.nombre || "").trim().slice(0, 40) || "Categoría",
      peso: peso === null || peso < 0 ? null : Math.min(peso, 100)
    };
  }).filter(k => !vistas.has(k.id) && vistas.add(k.id)).slice(0, 12);
}

// Promedio de una materia. Con categorías, cada categoría pesa lo que vale y dentro de ella las calificaciones cuentan
// igual (las que no tienen categoría no cuentan). Sin categorías: ponderado si todas tienen peso, si no, simple.
export const promedio = (califs, categorias) => resumenCalificaciones(califs, categorias).promedio;

// Lo que dice el editor de la materia: el promedio, si es ponderado, cuánto del curso llevas calificado (en %),
// cuántas calificaciones cuentan, cuántas no tienen categoría, el promedio de cada categoría y cuánto suman.
export function resumenCalificaciones(califs, categorias) {
  const lista = califs || [], cats = categorias || [];
  const tiene = c => c.valor !== null && c.valor !== undefined && c.valor !== "";
  const media = xs => xs.reduce((s, c) => s + Number(c.valor), 0) / xs.length;
  if (!cats.length) {
    const con = lista.filter(tiene);
    const ponderado = con.length > 0 && con.every(c => c.peso > 0);
    const llevas = ponderado ? con.reduce((s, c) => s + c.peso, 0) : 0;
    return {
      promedio: !con.length ? null : ponderado ? con.reduce((s, c) => s + c.valor * c.peso, 0) / llevas : media(con),
      ponderado, llevas, cuentan: con.length, sinCategoria: 0, porCategoria: [], suma: 0
    };
  }
  const porCategoria = cats.map(k => {
    const filas = lista.filter(c => c.categoria === k.id), hechas = filas.filter(tiene);
    return { id: k.id, nombre: k.nombre, peso: k.peso, filas: filas.length, hechas: hechas.length, promedio: hechas.length ? media(hechas) : null };
  });
  const con = porCategoria.filter(k => k.hechas);
  const ponderado = con.length > 0 && con.every(k => k.peso > 0);
  const cuentan = con.reduce((s, k) => s + k.hechas, 0);
  const deCategoria = new Set(cats.map(k => k.id));
  return {
    promedio: !con.length ? null : ponderado
      ? con.reduce((s, k) => s + k.peso * k.promedio, 0) / con.reduce((s, k) => s + k.peso, 0)
      : con.reduce((s, k) => s + k.promedio * k.hechas, 0) / cuentan,
    ponderado, cuentan,
    llevas: ponderado ? con.reduce((s, k) => s + k.peso * k.hechas / k.filas, 0) : 0,
    sinCategoria: lista.filter(c => !deCategoria.has(c.categoria) && (tiene(c) || String(c.nombre || "").trim())).length,
    porCategoria, suma: cats.reduce((s, k) => s + (k.peso > 0 ? k.peso : 0), 0)
  };
}

// ---------- Fechas de entregas y recordatorios ----------
export const inicioDia = (ms, dias = 0) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + dias); return d.getTime(); };

// Cuándo suena el recordatorio de un apunte (o null)
export function cuandoRecordar(n) {
  if (n.borrada) return null;
  if (n.tipo === "entrega" && n.avance === "entregada") return null;
  if (n.antes !== null && n.antes !== undefined) return n.fecha ? n.fecha - n.antes * 60000 : null;
  return n.recordar || null;
}

// En qué grupo va una entrega en «Próximas»
export function grupoEntrega(n, ahora = Date.now()) {
  if (n.avance === "entregada") return "entregadas";
  if (!n.fecha) return "sinFecha";
  if (n.fecha < ahora) return "vencidas";
  const hoy = inicioDia(ahora);
  if (n.fecha < inicioDia(ahora, 1)) return "hoy";
  if (n.fecha < inicioDia(ahora, 2)) return "manana";
  // La semana termina el domingo
  const dia = new Date(hoy).getDay();
  const finSemana = inicioDia(ahora, dia === 0 ? 1 : 8 - dia);
  if (n.fecha < finSemana) return "semana";
  return "despues";
}
export const GRUPOS = [
  ["vencidas", "Vencidas"], ["hoy", "Hoy"], ["manana", "Mañana"], ["semana", "Esta semana"],
  ["despues", "Más adelante"], ["sinFecha", "Sin fecha"], ["entregadas", "Entregadas"]
];

const fmtHora = ms => new Date(ms).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

// «vie 11 dic, 11:59 p.m.»
export function fechaLimite(ms, ahora = Date.now()) {
  const d = new Date(ms);
  if (ms >= inicioDia(ahora) && ms < inicioDia(ahora, 1)) return "hoy, " + fmtHora(ms);
  if (ms >= inicioDia(ahora, 1) && ms < inicioDia(ahora, 2)) return "mañana, " + fmtHora(ms);
  const dia = d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === new Date(ahora).getFullYear() ? undefined : "numeric" });
  return dia.replace(/\./g, "") + ", " + fmtHora(ms);
}

// «en 3 días», «en 2 h», «venció hace 1 día»
export function faltan(ms, ahora = Date.now()) {
  const dif = ms - ahora, abs = Math.abs(dif);
  const min = Math.round(abs / 60000), h = Math.round(abs / 3600000), d = Math.round((inicioDia(Math.max(ms, ahora)) - inicioDia(Math.min(ms, ahora))) / 864e5);
  let t;
  if (min < 60) t = min <= 1 ? "1 min" : min + " min";
  else if (h < 24 && d <= 1) t = h === 1 ? "1 h" : h + " h";
  else t = d === 1 ? "1 día" : d + " días";
  return dif >= 0 ? "en " + t : "venció hace " + t;
}

// ---------- Horario ----------
export const minutos = h => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
export const textoHora = h => { const [a, b] = h.split(":").map(Number); const d = new Date(2000, 0, 1, a, b); return fmtHora(d.getTime()); };

// Todas las clases de la semana, con su materia
export function clasesDeLaSemana(materias) {
  const r = [];
  for (const m of materias) if (!m.archivada) for (const c of m.clases || []) r.push({ ...c, materia: m });
  return r.sort((a, b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio));
}

// Semana A/B: «ref» dice qué letra tuvo un lunes conocido, p. ej. { lunes: "2026-12-07", letra: "A" }. Las semanas alternan.
export function letraSemana(ref, ahora = Date.now()) {
  if (!ref || !/^\d{4}-\d{2}-\d{2}$/.test(ref.lunes || "") || !["A", "B"].includes(ref.letra)) return null;
  const [a, m, d] = ref.lunes.split("-").map(Number);
  const hoy = new Date(ahora);
  const lunesActual = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - ((hoy.getDay() + 6) % 7));
  const semanas = Math.round((lunesActual - Date.UTC(a, m - 1, d)) / (7 * 86400000));
  return semanas % 2 === 0 ? ref.letra : ref.letra === "A" ? "B" : "A";
}

// Qué clase hay ahora y cuál sigue (hoy)
export function claseAhora(materias, ahora = Date.now(), letra = null) {
  const d = new Date(ahora), dia = d.getDay(), m = d.getHours() * 60 + d.getMinutes();
  const hoy = clasesDeLaSemana(materias).filter(c => c.dia === dia && (!c.semana || !letra || c.semana === letra));
  return {
    hoy,
    ahora: hoy.find(c => minutos(c.inicio) <= m && m < minutos(c.fin)) || null,
    sigue: hoy.find(c => minutos(c.inicio) > m) || null,
    minutosAhora: m
  };
}

// Deja un apunte guardado con todos sus campos (sirve para copias viejas o importadas)
export function normalizar(n) {
  const base = nuevaNota(TIPOS[n && n.tipo] ? n.tipo : "apunte");
  const r = { ...base, ...n };
  r.titulo = String(r.titulo || "");
  r.cuerpo = String(r.cuerpo || "");
  r.items = Array.isArray(r.items) ? r.items.map(i => ({ id: i.id || nuevoId(), texto: String(i.texto || ""), hecho: !!i.hecho, fecha: Number(i.fecha) || null, ...(i.plan === false || i.plan === true ? { plan: i.plan } : {}) })) : [];
  r.tarjetas = Array.isArray(r.tarjetas) ? r.tarjetas.filter(t => t && t.oculto && t.oracion).map(t => ({ id: t.id || nuevoId(), oculto: String(t.oculto), oracion: String(t.oracion), creada: Number(t.creada) || 0, ef: Number(t.ef) || 2.5, n: Number(t.n) || 0, iv: Number(t.iv) || 0, due: Number(t.due) || 0 })) : [];
  r.etiquetas = Array.isArray(r.etiquetas) ? [...new Set(r.etiquetas.map(limpiarEtiqueta).filter(Boolean))] : [];
  r.fijada = !!r.fijada;
  r.fecha = numero(r.fecha);
  r.recordar = numero(r.recordar);
  r.antes = numero(r.antes);
  if (!CLASES_ENTREGA[r.clase]) r.clase = "tarea";
  if (!AVANCES[r.avance]) r.avance = "pendiente";
  if ("audios" in r) r.audios = limpiarAudios(r.audios);
  if ("hojas" in r) r.hojas = limpiarHojas(r.hojas);
  // Fotos: solo imágenes data: (una copia o una nota de la nube no puede meter código en la página)
  if ("fotos" in r) r.fotos = (Array.isArray(r.fotos) ? r.fotos : []).filter(esImagenSegura);
  return r;
}

// Notas de voz del apunte: el audio vive aparte (js/audio-db.js); aquí solo su lista y los renglones enlazados
export function limpiarAudios(xs) {
  return (Array.isArray(xs) ? xs : []).filter(a => a && a.id).map(a => ({
    id: String(a.id).slice(0, 80),
    creada: Number(a.creada) || 0,
    dur: Math.max(0, Number(a.dur) || 0),
    tipo: String(a.tipo || "audio/webm").slice(0, 60),
    marcas: (Array.isArray(a.marcas) ? a.marcas : [])
      .filter(m => m && m.t !== null && m.t !== "" && isFinite(Number(m.t)) && String(m.texto || "").trim())
      .map(m => ({ t: Math.max(0, Number(m.t)), texto: String(m.texto).trim().slice(0, 200) }))
      .sort((x, y) => x.t - y.t)
  }));
}

export function limpiarEtiqueta(t) {
  return String(t || "").trim().replace(/^#+/, "").replace(/\s+/g, "-").replace(/[,]/g, "").toLowerCase().slice(0, 30);
}

export const estaVacia = n => !n.titulo.trim() && !n.cuerpo.trim() && !(n.items || []).some(i => i.texto.trim()) && !n.fecha && !(n.fotos || []).length && !(n.audios || []).length && !(n.hojas || []).some(h => h.trazos.length);

export function textoDe(n, materias) {
  const m = materias.get(n.materia);
  return [n.titulo, n.cuerpo, ...(n.items || []).map(i => i.texto), ...n.etiquetas.map(e => "#" + e), m ? m.nombre : "", textoDeHojas(n.hojas)].join("\n");
}

export const terminos = consulta => sinAcentos(consulta).split(/\s+/).filter(Boolean);

// Todas las palabras tienen que aparecer, sin importar acentos ni mayúsculas.
// En lo escrito a mano también cuenta una palabra parecida (el lector pudo confundir una o dos letras).
export function coincide(n, consulta, materias) {
  const ts = terminos(consulta);
  if (!ts.length) return true;
  const t = sinAcentos(textoDe(n, materias));
  return ts.every(x => t.includes(x) || enLaLetra(n.hojas, x));
}

const escapar = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export { escapar };

// Devuelve el texto ya escapado, con <mark> en lo que coincide con la búsqueda (sin importar acentos)
export function resaltar(texto, consulta) {
  texto = String(texto || "");
  const ts = terminos(consulta);
  if (!ts.length) return escapar(texto);
  const chars = [...texto];
  let norm = "";
  const origen = [];
  chars.forEach((c, i) => { const n = sinAcentos(c); for (let k = 0; k < n.length; k++) { norm += n[k]; origen.push(i); } });
  const marcar = new Array(chars.length).fill(false);
  for (const t of ts) {
    let desde = 0, p;
    while ((p = norm.indexOf(t, desde)) !== -1) {
      for (let k = p; k < p + t.length; k++) marcar[origen[k]] = true;
      desde = p + t.length;
    }
  }
  let html = "", dentro = false;
  chars.forEach((c, i) => {
    if (marcar[i] && !dentro) { html += "<mark>"; dentro = true; }
    if (!marcar[i] && dentro) { html += "</mark>"; dentro = false; }
    html += escapar(c);
  });
  return html + (dentro ? "</mark>" : "");
}

export function fechaCorta(ms, ahora = Date.now()) {
  const s = Math.round((ahora - ms) / 1000);
  if (s < 60) return "hace un momento";
  if (s < 3600) return "hace " + Math.round(s / 60) + " min";
  const hoy = new Date(ahora); hoy.setHours(0, 0, 0, 0);
  if (ms >= hoy.getTime()) return "hoy, " + new Date(ms).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  if (ms >= hoy.getTime() - 864e5) return "ayer";
  const d = new Date(ms);
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: d.getFullYear() === hoy.getFullYear() ? undefined : "numeric" });
}

export const DIAS_PAPELERA = 30;

// Orden de la lista: fijadas arriba y luego lo más reciente
export const ordenar = (a, b) => (b.fijada - a.fijada) || (b.editada - a.editada);

// Plantillas de apunte: se ponen en un apunte vacío
export const PLANTILLAS = {
  cornell: { nombre: "Cornell", texto: "Preguntas clave:\n\n\nNotas:\n\n\nResumen:\n" },
  resumen: { nombre: "Resumen", texto: "Idea principal:\n\nIdeas de apoyo:\n- \n- \n\nConclusión:\n" },
  laboratorio: { nombre: "Laboratorio", texto: "Objetivo:\n\nMateriales:\n\nProcedimiento:\n1. \n\nResultados:\n\nConclusiones:\n" },
  caso: { nombre: "Caso", texto: "Situación:\n\nProblema:\n\nAlternativas:\n- \n\nDecisión y justificación:\n" }
};
