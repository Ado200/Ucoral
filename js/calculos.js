// Cálculos de Ucoral sin pantalla: lo que necesitas en lo que falta y la lectura de calendarios (.ics).
// Es puro: no toca la página ni la base de datos, así que se puede probar en cualquier lugar.

// ¿Qué necesitas en lo que falta? «escala» es 10 o 100; «peso» es lo que vale la calificación en por ciento.
// Con categorías (exámenes, tareas…), cada calificación vale su parte de la categoría (lo que vale la categoría entre
// cuántas tiene) y una categoría sin calificaciones todavía cuenta entera como lo que falta; las que no tienen categoría no cuentan.
export function necesitas(califs, meta, escala = 10, categorias) {
  const cats = categorias || [];
  const vacia = c => c.valor === null || c.valor === undefined || c.valor === "";
  const lista = !cats.length ? califs || [] : cats.flatMap(k => {
    const filas = (califs || []).filter(c => c.categoria === k.id);
    const peso = k.peso > 0 ? k.peso : null;
    return filas.length ? filas.map(c => ({ valor: c.valor, peso: peso && peso / filas.length })) : [{ valor: null, peso }];
  });
  const pendientes = lista.filter(vacia);
  if (!pendientes.length) return { texto: null };
  if (cats.some(k => !(k.peso > 0))) return { texto: "pon cuánto vale cada categoría para calcularlo" };
  if (pendientes.some(c => !(c.peso > 0))) return { texto: "pon cuánto vale cada calificación para calcularlo" };
  const hechas = lista.filter(c => !vacia(c) && c.peso > 0);
  const pesoHecho = hechas.reduce((s, c) => s + c.peso, 0);
  const pesoFalta = pendientes.reduce((s, c) => s + c.peso, 0);
  const suma = hechas.reduce((s, c) => s + Number(c.valor) * c.peso, 0);
  const x = (meta * (pesoHecho + pesoFalta) - suma) / pesoFalta;
  const dec = escala === 100 ? 0 : 1;
  const sube = v => Math.ceil(v * 10 ** dec) / 10 ** dec;
  if (x <= 0) return { texto: "ya la tienes asegurada", x };
  if (x > escala) return { texto: `ya no alcanza (harían falta ${x.toFixed(dec)})`, x };
  return { texto: `necesitas al menos ${sube(x).toFixed(dec)} en lo que falta`, x };
}

// «25 min», «2 h», «1 h 5 min»
export const duracion = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;

const DIA_RRULE = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const unescapar = s => String(s || "").replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
const hora = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

// Fecha del .ics: UTC («Z»), hora local o solo día (entonces, al final de ese día)
function fechaIcs(valor) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(valor || "").trim());
  if (!m) return null;
  const [, a, mes, dia, h, mi, s, z] = m;
  if (h === undefined) return new Date(+a, +mes - 1, +dia, 23, 59).getTime();
  return z ? Date.UTC(+a, +mes - 1, +dia, +h, +mi, +(s || 0)) : new Date(+a, +mes - 1, +dia, +h, +mi, +(s || 0)).getTime();
}

// Lee un .ics. Un evento semanal (RRULE WEEKLY) se vuelve clase; los demás, entregas con fecha.
// El nombre entre corchetes al final del título es la materia: «Ensayo final [Historia 2B]».
export function parsearIcs(texto) {
  const lineas = String(texto || "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const bloques = [];
  let ev = null;
  for (const linea of lineas) {
    if (linea === "BEGIN:VEVENT") ev = {};
    else if (linea === "END:VEVENT") { if (ev) bloques.push(ev); ev = null; }
    else if (ev && linea.indexOf(":") > 0) {
      const i = linea.indexOf(":");
      ev[linea.slice(0, i).split(";")[0].toUpperCase()] = linea.slice(i + 1);
    }
  }
  return bloques.flatMap(ev => {
    if (/CANCELLED/i.test(ev.STATUS || "")) return [];
    const inicio = fechaIcs(ev.DTSTART);
    if (inicio === null) return [];
    const fin = fechaIcs(ev.DTEND) ?? inicio;
    const crudo = unescapar(ev.SUMMARY) || "Sin título";
    const coincide = /^(.*?)\s*\[([^\]]+)\]\s*$/.exec(crudo);
    const titulo = (coincide ? coincide[1] : crudo).trim() || "Sin título";
    const materia = coincide ? coincide[2].trim() : "Importadas";
    const uid = ev.UID || `${crudo}-${inicio}`;
    const salon = unescapar(ev.LOCATION).trim();
    if (/FREQ=WEEKLY/i.test(ev.RRULE || "")) {
      const by = (/BYDAY=([A-Z0-9,+-]+)/i.exec(ev.RRULE) || [])[1];
      const dias = (by ? by.split(",").map(d => DIA_RRULE[d.slice(-2).toUpperCase()]) : [new Date(inicio).getDay()]).filter(d => d !== undefined);
      const clase = { uid, titulo, materia, salon, dias, inicio: hora(inicio), fin: hora(fin) };
      return clase.fin > clase.inicio && dias.length ? [clase] : [];
    }
    return [{ uid, titulo, materia, salon, fecha: inicio, clase: /examen|parcial/i.test(titulo) ? "examen" : "tarea" }];
  });
}

// Misma hora del día, dentro de «dias» días (no suma 24 h, para que no se corra con cambios de horario)
export function siguienteFecha(ms, dias) { const d = new Date(ms); d.setDate(d.getDate() + dias); return d.getTime(); }

// Repaso espaciado (tipo SM-2). Calidad: 1 otra vez, 3 difícil, 4 bien, 5 fácil.
// Devuelve la tarjeta con su nuevo intervalo; «otra vez» la vuelve a mostrar en 10 minutos.
export function repasar(t, calidad, ahora = Date.now()) {
  let ef = t.ef ?? 2.5, n = t.n ?? 0, iv = t.iv ?? 0;
  if (calidad < 3) return { ...t, ef: Math.max(1.3, ef - 0.2), n: 0, iv: 0, due: ahora + 10 * 60000 };
  n += 1;
  iv = n === 1 ? 1 : n === 2 ? 6 : Math.round(iv * ef);
  ef = Math.max(1.3, ef + 0.1 - (5 - calidad) * (0.08 + (5 - calidad) * 0.02));
  return { ...t, ef, n, iv, due: ahora + iv * 86400000 };
}

// Frase marcada en el texto → la oración completa donde aparece (para la tarjeta)
export function oracionAlrededor(texto, ini, fin) {
  const t = String(texto || "");
  const frase = t.slice(ini, fin).replace(/\s+/g, " ").trim();
  if (!frase) return null;
  const antes = t.slice(0, ini), despues = t.slice(fin);
  const pre = Math.max(antes.lastIndexOf("."), antes.lastIndexOf("!"), antes.lastIndexOf("?"), antes.lastIndexOf("\n")) + 1;
  const corte = despues.search(/[.!?\n]/);
  const oracion = (antes.slice(pre) + t.slice(ini, fin) + (corte < 0 ? despues : despues.slice(0, corte + 1))).replace(/\s+/g, " ").trim();
  return oracion.includes(frase) ? { frase, oracion } : null;
}

// Plan de examen: reparte los temas que faltan en los días antes del examen, empezando hoy.
// Los temas hechos o con fecha puesta a mano (plan === false) no se mueven. Al marcar un tema, el resto se reparte otra vez.
export function planearExamen(temas, examen, ahora = Date.now()) {
  const hoy = new Date(ahora); hoy.setHours(0, 0, 0, 0);
  const dia = new Date(examen); dia.setHours(0, 0, 0, 0);
  const dias = Math.round((dia - hoy) / 864e5);
  const pendientes = temas.filter(t => String(t.texto || "").trim() && !t.hecho && t.plan !== false);
  if (dias < 0 || !pendientes.length) return temas;
  const repartir = Math.max(1, dias);
  pendientes.forEach((t, k) => {
    t.fecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + Math.floor(k * repartir / pendientes.length), 23, 59).getTime();
    t.plan = true;
  });
  return temas;
}

// ---------- Estudio: racha y minutos ----------
// Clave de día local «AAAA-MM-DD», para contar días sin depender de la hora
export const claveDia = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Lunes a las 00:00 de la semana de «ms»
export const inicioSemana = (ms = Date.now()) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
// Minutos de las sesiones desde «desde» (en ms)
export const minutosDesde = (sesiones, desde) => sesiones.filter(s => s.f >= desde).reduce((t, s) => t + s.min, 0);
// Días que tienen alguna sesión
export const diasDeEstudio = sesiones => new Set(sesiones.map(s => claveDia(s.f)));
// Racha: días seguidos con estudio. Hasta 2 días sin estudiar por semana (lunes a domingo) no la rompen.
export function racha(dias, ahora = Date.now()) {
  const d = new Date(ahora); d.setHours(12, 0, 0, 0);
  if (!dias.has(claveDia(d.getTime()))) d.setDate(d.getDate() - 1);   // hoy todavía no cuenta como falta
  let cuenta = 0; const descansos = {};
  for (let k = 0; k < 730; k++) {
    if (dias.has(claveDia(d.getTime()))) cuenta++;
    else {
      const semana = inicioSemana(d.getTime());
      descansos[semana] = (descansos[semana] || 0) + 1;
      if (descansos[semana] > 2) break;
    }
    d.setDate(d.getDate() - 1);
  }
  return cuenta;
}

// Suma una sesión de estudio a una tarea: minutos totales y las últimas 100 sesiones
export function anotarSesion(obj, inicio, min) {
  return { ...obj, minutos: (obj.minutos || 0) + min, sesiones: [...(obj.sesiones || []), { f: inicio, min }].slice(-100) };
}

// ---------- Enlaces entre apuntes: [[Título]] ----------
// Título normalizado: sin acentos, sin mayúsculas y con espacios simples
export const normTitulo = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
// Títulos a los que enlaza un texto, sin repetir
export const enlacesDe = texto => {
  const vistos = new Set(), salida = [];
  for (const m of String(texto || "").matchAll(/\[\[([^\[\]\n]{1,120})\]\]/g)) {
    const t = m[1].trim(), k = normTitulo(t);
    if (k && !vistos.has(k)) { vistos.add(k); salida.push(t); }
  }
  return salida;
};
// Nota a la que apunta un título
export const resolverEnlace = (titulo, notas) => notas.find(n => !n.borrada && normTitulo(n.titulo) === normTitulo(titulo)) || null;
export const coincideTitulo = (a, b) => normTitulo(a) !== "" && normTitulo(a) === normTitulo(b);
