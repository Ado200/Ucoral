// Une lo de este aparato con lo de la nube, sin pantalla (se prueba aparte en pruebas/fusion.mjs).
// Regla: por cada apunte o materia gana la versión editada más recientemente.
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

export function fusionar(local, remoto) {
  remoto = remoto || {};
  const bajas = unirBajas(local.bajas || {}, remoto.bajas || {});
  return {
    notas: unirLista(local.notas || [], remoto.notas || [], bajas),
    materias: unirLista(local.materias || [], remoto.materias || [], bajas),
    bajas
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
