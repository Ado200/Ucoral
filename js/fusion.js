// Une lo de este aparato con lo de la nube, sin pantalla (se prueba aparte en pruebas/fusion.mjs).
// Regla: por cada materia gana la versión editada más recientemente. Por cada apunte, si se sabe qué versión tenía este
// aparato la última vez («base»: id → editada), gana el lado que cambió; si cambiaron los dos y no quedaron iguales, se
// queda el de este aparato y el del otro llega aparte como «(otra versión)» (en el Diario se juntan en la misma entrada).
// Sin base (la primera vez), gana lo más reciente.
// Lo borrado para siempre deja una «baja» (id → fecha) para que otro aparato no lo reviva.

export const DIAS_BAJAS = 180;

function unirBajas(a = {}, b = {}) {
  const r = { ...a };
  for (const [id, t] of Object.entries(b)) if (!r[id] || t > r[id]) r[id] = t;
  return r;
}

function unirLista(a = [], b = [], bajas) {
  const m = new Map();
  for (const x of [...a, ...b]) {
    if (!x || !x.id) continue;
    const y = m.get(x.id);
    if (!y || (x.editada || 0) > (y.editada || 0)) m.set(x.id, x);
  }
  return [...m.values()].filter(x => !(bajas[x.id] && bajas[x.id] >= (x.editada || 0)));
}

const TITULOS = { apunte: "Apunte", pendientes: "Pendientes", idea: "Idea", entrega: "Entrega" };
const fecha = x => x.editada || 0;

// Huella corta y siempre igual para el mismo texto (FNV-1a de 64 bits en dos mitades): el id de la otra versión sale
// igual si la subida falla y se vuelve a intentar, así no se duplica
function hashCorto(texto) {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (let i = 0; i < texto.length; i++) { const c = texto.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

// ¿Quedaron iguales? Sin contar la fecha, el enlace con el equipo ni los campos vacíos (una versión vieja de la app no los guarda)
const vacio = v => v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length);
function estable(v) {
  if (Array.isArray(v)) return "[" + v.map(estable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).filter(k => !vacio(v[k])).sort().map(k => JSON.stringify(k) + ":" + estable(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
const contenido = ({ editada, equipo, ...resto }) => estable(resto);

// Lo del otro aparato, como un apunte aparte: sin el enlace al equipo (entra al equipo como apunte nuevo), sin fijar ni sonar
function otraVersion(r) {
  const { equipo, ...resto } = r;
  return { ...resto, id: "otra-" + hashCorto(r.id + "|" + fecha(r)), titulo: `${String(r.titulo || "").trim() || TITULOS[r.tipo] || "Apunte"} (otra versión)`, fijada: false, recordar: null, antes: null };
}

// El Diario tiene una entrada por día: las dos versiones se juntan en la misma, con una fecha nueva para que llegue a todos
function juntarDiario(l, r) {
  const texto = String(r.cuerpo || "").trim();
  return { ...l, cuerpo: texto ? `${String(l.cuerpo || "").trimEnd()}\n\n(Otra versión)\n${texto}` : l.cuerpo, editada: Math.max(fecha(l), fecha(r)) + 1 };
}

function unirNotas(locales, remotas, bajas, base) {
  const deAlla = new Map(remotas.filter(x => x && x.id).map(x => [x.id, x]));
  const lista = [], copias = [], vistos = new Set();
  let conflictos = 0;
  for (const l of locales) {
    if (!l || !l.id || vistos.has(l.id)) continue;
    vistos.add(l.id);
    const r = deAlla.get(l.id), b = base ? base[l.id] : undefined;
    if (!r || fecha(r) === fecha(l)) lista.push(l);
    else if (b === undefined) lista.push(fecha(r) > fecha(l) ? r : l);
    else if (fecha(l) === b) lista.push(r);                                   // solo cambió el otro aparato
    else if (fecha(r) === b || contenido(l) === contenido(r)) lista.push(l);  // solo cambió este (o quedaron iguales)
    else if (bajas[l.id] && bajas[l.id] >= Math.max(fecha(l), fecha(r))) lista.push(l);   // se borró después: se va abajo
    else {                                                                    // cambiaron los dos
      conflictos++;
      if (l.tipo === "diario" && r.tipo === "diario") lista.push(juntarDiario(l, r));
      else { lista.push(l); if (!(bajas[l.id] >= fecha(r))) copias.push(otraVersion(r)); }
    }
  }
  for (const r of remotas) if (r && r.id && !vistos.has(r.id)) { vistos.add(r.id); lista.push(r); }
  for (const c of copias) if (!vistos.has(c.id)) { vistos.add(c.id); lista.push(c); }
  return { lista: lista.filter(x => !(bajas[x.id] && bajas[x.id] >= fecha(x))), conflictos };
}

// La «base» que queda después de sincronizar: por cada apunte de este aparato, la versión de la que sale lo que tiene.
// Si quedó con lo que se juntó, es esa; si se quedó con otra cosa (estaba abierto o lo cambiaste mientras se sincronizaba),
// es la que tenía al empezar, para que la próxima vez se note qué cambió de cada lado.
export function versionesTras(unido, antes, ahora) {
  const juntado = new Map(unido.notas.map(x => [x.id, fecha(x)]));
  const alEmpezar = new Map((antes ? antes.notas : []).map(x => [x.id, fecha(x)]));
  const base = {};
  for (const x of ahora.notas) {
    if (juntado.get(x.id) === fecha(x)) base[x.id] = fecha(x);
    else if (alEmpezar.has(x.id)) base[x.id] = alEmpezar.get(x.id);
  }
  return base;
}

export function fusionar(local, remoto, base = null) {
  remoto = remoto || {};
  const bajas = unirBajas(local.bajas || {}, remoto.bajas || {});
  const notas = unirNotas(local.notas || [], remoto.notas || [], bajas, base);
  return {
    notas: notas.lista,
    materias: unirLista(local.materias || [], remoto.materias || [], bajas),
    bajas,
    conflictos: notas.conflictos
  };
}

// Las bajas muy viejas ya no hacen falta
export function podarBajas(bajas, ahora = Date.now(), dias = DIAS_BAJAS) {
  const limite = ahora - dias * 864e5;
  return Object.fromEntries(Object.entries(bajas || {}).filter(([, t]) => t >= limite));
}

// Huella para saber si dos versiones son iguales sin comparar todo el texto
export function huella(d) {
  if (!d) return "";
  const l = xs => (xs || []).map(x => x.id + ":" + (x.editada || 0)).sort().join(",");
  return l(d.notas) + "|" + l(d.materias) + "|" + Object.keys(d.bajas || {}).sort().join(",");
}
