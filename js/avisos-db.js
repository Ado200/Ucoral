// Lo que los recordatorios guardan en este aparato, en su propia base (IndexedDB «ucoral-avisos»).
// La comparten la app (recordatorios.js) y sw.js, que avisa con Ucoral cerrada:
//   avisados    id del apunte → hora que ya avisó (para no avisar dos veces)
//   programados { id, t, titulo, cuerpo } de lo que falta por sonar: sw.js arma el aviso con esto, sin leer los apuntes
// Si cambias el nombre, la versión o los almacenes, cámbialos también en sw.js.
const NOMBRE = "ucoral-avisos", VERSION = 1;
let conexion = null;

function abrir() {
  if (!conexion) conexion = new Promise((resolver, fallar) => {
    const r = indexedDB.open(NOMBRE, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("avisados")) db.createObjectStore("avisados");
      if (!db.objectStoreNames.contains("programados")) db.createObjectStore("programados", { keyPath: "id" });
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); conexion = null; }; resolver(r.result); };
    r.onerror = () => { conexion = null; fallar(r.error); };
  });
  return conexion;
}

const terminar = t => new Promise((resolver, fallar) => { t.oncomplete = resolver; t.onerror = t.onabort = () => fallar(t.error); });

// { id: hora } de lo que ya avisó
export async function leerAvisados() {
  const db = await abrir(), t = db.transaction("avisados"), s = t.objectStore("avisados");
  const claves = s.getAllKeys(), valores = s.getAll();
  await terminar(t);
  const out = {};
  claves.result.forEach((k, i) => { out[k] = valores.result[i]; });
  return out;
}

// Anota lo que acaba de avisar y olvida lo de apuntes que ya no existen (sin tocar lo demás: sw.js también escribe aquí)
export async function actualizarAvisados(marcar, quitar = []) {
  if (!Object.keys(marcar).length && !quitar.length) return;
  const db = await abrir(), t = db.transaction("avisados", "readwrite"), s = t.objectStore("avisados");
  for (const [id, hora] of Object.entries(marcar)) s.put(hora, id);
  quitar.forEach(id => s.delete(id));
  await terminar(t);
}

export async function guardarProgramados(lista) {
  const db = await abrir(), t = db.transaction("programados", "readwrite"), s = t.objectStore("programados");
  s.clear();
  lista.forEach(p => s.put(p));
  await terminar(t);
}
