// Recordatorios en la web.
// - Con Ucoral abierta (aunque sea en otra pestaña): un temporizador apunta al siguiente aviso y suena a su hora exacta.
// - Con Ucoral cerrada: si activaste «Avisarme con Ucoral cerrada» (push.js), tu servidor despierta al aparato
//   a la hora de cada aviso y sw.js lo muestra con lo que esta parte deja guardado en «programados».
// - Lo que sonó sin que nadie avisara (app cerrada y sin push) se muestra en cuanto abres Ucoral.
// Qué ya avisó se guarda solo en este aparato (avisos-db.js), compartido con sw.js para no avisar dos veces.
import { cuandoRecordar, fechaLimite, TIPOS, CLASES_ENTREGA } from "./datos.js";
import { leerAvisados, actualizarAvisados, guardarProgramados } from "./avisos-db.js";

const VIEJA = "ucoral.avisados";          // donde se guardaba antes (localStorage)
const SEMANA = 7 * 864e5;
const MAX_ESPERA = 60000;                  // revisa al menos cada minuto (por si el aparato se durmió o cambió la hora)
let fuente = { notas: () => [], materias: () => new Map() }, alAvisar = () => {}, alProgramar = () => {};
let temporizador = null, espera = null, cola = Promise.resolve([]), ultimaLista = "", horas = [];

export const disponible = () => "Notification" in window;
export const permiso = () => disponible() ? Notification.permission : "no-disponible";

// Pide permiso (tiene que ser después de un toque del usuario)
export async function pedirPermiso() {
  if (!disponible()) return "no-disponible";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch (e) { return Notification.permission; }
}

// Título y texto de un aviso, como se leerán en el momento en que suena (ahora)
export function textoAviso(n, materias, ahora = Date.now()) {
  const m = materias.get(n.materia);
  const titulo = n.titulo.trim() || (n.tipo === "idea" ? n.cuerpo.trim().slice(0, 60) : TIPOS[n.tipo].nombre);
  if (n.tipo === "entrega") {
    return {
      titulo: CLASES_ENTREGA[n.clase] + ": " + titulo,
      cuerpo: (n.fecha ? "Se entrega " + fechaLimite(n.fecha, ahora) : "Sin fecha límite") + (m ? " · " + m.nombre : "")
    };
  }
  return { titulo, cuerpo: (m ? m.nombre + " · " : "") + (n.cuerpo.trim().slice(0, 120) || "Recordatorio de Ucoral") };
}

// Opciones del aviso del sistema; sw.js usa las mismas
export const opcionesAviso = (id, t, cuerpo) => ({
  body: cuerpo, tag: "ucoral-" + id, data: { id }, timestamp: t, lang: "es-MX",
  icon: "iconos/icono-192.png", badge: "iconos/icono-192.png",
  requireInteraction: true,   // en la computadora se queda a la vista hasta que lo cierres
  renotify: true, vibrate: [200, 100, 200]
});

// El service worker puede tardar en estar listo la primera vez: se espera un poco y, si no, se usa el aviso de la página
async function registro() {
  if (!("serviceWorker" in navigator)) return null;
  const ya = await navigator.serviceWorker.getRegistration().catch(() => null);
  if (ya) return ya;
  return Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 3000))]);
}

async function notificar(n, t) {
  if (permiso() !== "granted") return false;
  const { titulo, cuerpo } = textoAviso(n, fuente.materias(), t);
  const opciones = opcionesAviso(n.id, t, cuerpo);
  try {
    const reg = await registro();
    if (reg && reg.showNotification) { await reg.showNotification(titulo, opciones); return true; }
    new Notification(titulo, opciones);
    return true;
  } catch (e) { console.warn("Aviso:", e); return false; }
}

// Lo de antes (localStorage) pasa a la base nueva una sola vez
async function avisadosConMudanza() {
  const avisados = await leerAvisados();
  try {
    const viejos = JSON.parse(localStorage.getItem(VIEJA) || "null");
    if (viejos) {
      const nuevos = {};
      for (const [id, t] of Object.entries(viejos)) if (!(id in avisados)) { nuevos[id] = t; avisados[id] = t; }
      await actualizarAvisados(nuevos);
      localStorage.removeItem(VIEJA);
    }
  } catch (e) { /* nada que mudar */ }
  return avisados;
}

// Revisa qué recordatorios ya tocan, avisa y deja programado el siguiente. Devuelve (promesa) los que avisó.
// Las revisiones van en fila para que dos seguidas no avisen lo mismo.
export function revisar(ahora) {
  cola = cola.then(() => revisarYa(ahora ?? Date.now())).catch(e => { console.warn("Recordatorios:", e); programar(Infinity); return []; });
  return cola;
}

async function revisarYa(ahora) {
  const avisados = await avisadosConMudanza(), materias = fuente.materias();
  const tocan = [], vivos = new Set(), marcar = {}, programados = [];
  for (const n of fuente.notas()) {
    const t = cuandoRecordar(n);
    if (!t) continue;
    vivos.add(n.id);
    if (t > ahora) { programados.push({ id: n.id, t, ...textoAviso(n, materias, t) }); continue; }
    if (avisados[n.id] === t) continue;
    marcar[n.id] = t;
    if (ahora - t < SEMANA) tocan.push({ n, t });
  }
  // Olvida lo que ya no existe
  await actualizarAvisados(marcar, Object.keys(avisados).filter(id => !vivos.has(id)));
  programados.sort((a, b) => a.t - b.t);
  horas = programados.map(p => p.t);
  const lista = JSON.stringify(programados);
  if (lista !== ultimaLista) {
    ultimaLista = lista;
    await guardarProgramados(programados);
    alProgramar(horas);
  }
  programar(programados.length ? programados[0].t : Infinity);
  if (tocan.length) {
    tocan.slice(0, 3).forEach(({ n, t }) => notificar(n, t));
    alAvisar(tocan.map(x => x.n));
  }
  return tocan.map(x => x.n);
}

// Las horas de lo que falta por sonar (para push.js)
export const horasProgramadas = () => horas;

// Despierta justo a la hora del siguiente aviso (o en un minuto, lo que pase primero)
function programar(siguiente) {
  clearTimeout(temporizador);
  const falta = siguiente === Infinity ? MAX_ESPERA : Math.min(Math.max(siguiente - Date.now(), 0) + 200, MAX_ESPERA);
  temporizador = setTimeout(() => revisar(), falta);
}

// Algo cambió en los apuntes: vuelve a revisar en un momento (una sola vez aunque cambien muchas cosas seguidas)
export function reprogramar() {
  clearTimeout(espera);
  espera = setTimeout(() => revisar(), 400);
}

// f: { notas(), materias() } · avisar(notas): muestra lo que sonó dentro de la app · programados(horas): para push.js
export function iniciarRecordatorios(f, avisar, programados = () => {}) {
  fuente = f; alAvisar = avisar; alProgramar = programados;
  const alVolver = () => { if (document.visibilityState === "visible") revisar(); };
  document.addEventListener("visibilitychange", alVolver);
  addEventListener("focus", alVolver);
  addEventListener("pageshow", alVolver);
  addEventListener("online", alVolver);
  // sw.js recibió un aviso push mientras Ucoral estaba a la vista: lo muestra la app
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.revisarAvisos) revisar(); });
  return revisar();
}
