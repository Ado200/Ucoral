// Las grabaciones de voz viven aparte de los apuntes, en su propia base del navegador (IndexedDB).
// Así el apunte sigue siendo ligero (se guarda a cada tecla) y el audio no viaja a la nube:
// se queda en este aparato. El apunte solo guarda la lista (id, duración y renglones enlazados).
// Cada audio recuerda de qué apunte es, para borrarlo cuando ese apunte se borra para siempre.
const NOMBRE = "ucoral-audio", VERSION = 1;
let conexion = null;

function abrir() {
  if (!conexion) conexion = new Promise((ok, mal) => {
    const r = indexedDB.open(NOMBRE, VERSION);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("audios")) r.result.createObjectStore("audios"); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { conexion = null; mal(r.error); };
  });
  return conexion;
}

async function operar(modo, fn) {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const t = db.transaction("audios", modo);
    const p = fn(t.objectStore("audios"));
    t.oncomplete = () => ok(p ? p.result : undefined);
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error);
  });
}

export const guardarAudio = (id, nota, blob) => operar("readwrite", s => s.put({ nota, blob }, id));
export const leerAudio = async id => { const r = await operar("readonly", s => s.get(id)); return r ? r.blob : null; };
export const borrarAudios = ids => {
  ids = [].concat(ids).filter(Boolean);
  return ids.length ? operar("readwrite", s => { ids.forEach(id => s.delete(id)); }) : Promise.resolve();
};
// Solo id y apunte de cada audio: el navegador no lee el sonido hasta que se usa
export async function audiosGuardados() {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const lista = [], t = db.transaction("audios", "readonly");
    const cursor = t.objectStore("audios").openCursor();
    cursor.onsuccess = () => { const c = cursor.result; if (!c) return; lista.push({ id: c.key, nota: c.value && c.value.nota }); c.continue(); };
    t.oncomplete = () => ok(lista);
    t.onerror = () => mal(t.error);
  });
}
