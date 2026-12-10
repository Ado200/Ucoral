// Cálculos de Ucoral sin pantalla: lo que necesitas en lo que falta y la lectura de calendarios (.ics).
// Es puro: no toca la página ni la base de datos, así que se puede probar en cualquier lugar.

// ¿Qué necesitas en lo que falta? «escala» es 10 o 100; «peso» es lo que vale la calificación en por ciento.
export function necesitas(califs, meta, escala = 10) {
  const lista = califs || [];
  const vacia = c => c.valor === null || c.valor === undefined || c.valor === "";
  const pendientes = lista.filter(vacia);
  if (!pendientes.length) return { texto: null };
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
