// Guarda apuntes y materias en el navegador (IndexedDB): se quedan en este aparato y funcionan sin conexión.
// «meta» guarda la cuenta (con la clave de cifrado, que no se puede sacar del aparato) y las bajas.
const NOMBRE = "ucoral", VERSION = 2;
let conexion = null;

function abrir() {
  if (!conexion) conexion = new Promise((resolver, fallar) => {
    const r = indexedDB.open(NOMBRE, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of ["notas", "materias", "meta"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
    };
    r.onsuccess = () => resolver(r.result);
    r.onerror = () => fallar(r.error);
  });
  return conexion;
}

async function operar(almacen, modo, fn) {
  const db = await abrir();
  return new Promise((resolver, fallar) => {
    const t = db.transaction(almacen, modo);
    const peticion = fn(t.objectStore(almacen));
    t.oncomplete = () => resolver(peticion ? peticion.result : undefined);
    t.onerror = () => fallar(t.error);
    t.onabort = () => fallar(t.error);
  });
}

export const Almacen = {
  todas: almacen => operar(almacen, "readonly", s => s.getAll()),
  obtener: (almacen, id) => operar(almacen, "readonly", s => s.get(id)),
  guardar: (almacen, obj) => operar(almacen, "readwrite", s => s.put(obj)),
  guardarVarias: (almacen, objs) => operar(almacen, "readwrite", s => { objs.forEach(o => s.put(o)); }),
  borrar: (almacen, id) => operar(almacen, "readwrite", s => s.delete(id)),
  borrarVarias: (almacen, ids) => operar(almacen, "readwrite", s => { ids.forEach(id => s.delete(id)); }),
  vaciar: almacen => operar(almacen, "readwrite", s => s.clear())
};
