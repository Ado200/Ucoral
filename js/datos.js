// Los apuntes por dentro: tipos, materias, búsqueda y fechas. No toca la pantalla.

// Cada apunte tiene un tipo. Para agregar uno nuevo más adelante (diario, entrega, voz…) basta con sumarlo aquí.
export const TIPOS = {
  apunte: { nombre: "Apunte", icono: "i-apunte", texto: true, lista: false, vacio: "Escribe tu apunte…" },
  pendientes: { nombre: "Pendientes", icono: "i-pendientes", texto: false, lista: true, vacio: "" },
  idea: { nombre: "Idea", icono: "i-idea", texto: true, lista: false, vacio: "¿Qué se te ocurrió?" }
};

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
    ...extra
  };
}

export function nuevaMateria(nombre, color = "coral") {
  const ahora = Date.now();
  return { id: nuevoId(), nombre: String(nombre).trim().slice(0, 60), color, creada: ahora, editada: ahora };
}

// Deja un apunte guardado con todos sus campos (sirve para copias viejas o importadas)
export function normalizar(n) {
  const base = nuevaNota(TIPOS[n && n.tipo] ? n.tipo : "apunte");
  const r = { ...base, ...n };
  r.titulo = String(r.titulo || "");
  r.cuerpo = String(r.cuerpo || "");
  r.items = Array.isArray(r.items) ? r.items.map(i => ({ id: i.id || nuevoId(), texto: String(i.texto || ""), hecho: !!i.hecho })) : [];
  r.etiquetas = Array.isArray(r.etiquetas) ? [...new Set(r.etiquetas.map(limpiarEtiqueta).filter(Boolean))] : [];
  r.fijada = !!r.fijada;
  return r;
}

export function limpiarEtiqueta(t) {
  return String(t || "").trim().replace(/^#+/, "").replace(/\s+/g, "-").replace(/[,]/g, "").toLowerCase().slice(0, 30);
}

export const estaVacia = n => !n.titulo.trim() && !n.cuerpo.trim() && !(n.items || []).some(i => i.texto.trim());

export function textoDe(n, materias) {
  const m = materias.get(n.materia);
  return [n.titulo, n.cuerpo, ...(n.items || []).map(i => i.texto), ...n.etiquetas.map(e => "#" + e), m ? m.nombre : ""].join("\n");
}

export const terminos = consulta => sinAcentos(consulta).split(/\s+/).filter(Boolean);

// Todas las palabras tienen que aparecer, sin importar acentos ni mayúsculas
export function coincide(n, consulta, materias) {
  const ts = terminos(consulta);
  if (!ts.length) return true;
  const t = sinAcentos(textoDe(n, materias));
  return ts.every(x => t.includes(x));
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
