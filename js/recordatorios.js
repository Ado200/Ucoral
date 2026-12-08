// Recordatorios: revisa cada rato qué apuntes y entregas tienen aviso pendiente y lo muestra.
// Sin servidor: funciona mientras Ucoral está abierta (aunque sea en otra pestaña o en segundo plano).
// Lo que sonó con la app cerrada se muestra en cuanto la abres. Qué ya avisó se guarda solo en este aparato.
import { cuandoRecordar, fechaLimite, TIPOS, CLASES_ENTREGA } from "./datos.js";

const CLAVE = "ucoral.avisados";
const SEMANA = 7 * 864e5;
let fuente = { notas: () => [], materias: () => new Map() }, alAvisar = () => {}, reloj = null;

const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } };
const escribir = a => { try { localStorage.setItem(CLAVE, JSON.stringify(a)); } catch (e) { /* sin espacio */ } };

export const disponible = () => "Notification" in window;
export const permiso = () => disponible() ? Notification.permission : "no-disponible";

// Pide permiso (tiene que ser después de un toque del usuario)
export async function pedirPermiso() {
  if (!disponible()) return "no-disponible";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch (e) { return Notification.permission; }
}

// Título y texto de un aviso
export function textoAviso(n, materias) {
  const m = materias.get(n.materia);
  const titulo = n.titulo.trim() || (n.tipo === "idea" ? n.cuerpo.trim().slice(0, 60) : TIPOS[n.tipo].nombre);
  if (n.tipo === "entrega") {
    return {
      titulo: CLASES_ENTREGA[n.clase] + ": " + titulo,
      cuerpo: (n.fecha ? "Se entrega " + fechaLimite(n.fecha) : "Sin fecha límite") + (m ? " · " + m.nombre : "")
    };
  }
  return { titulo, cuerpo: (m ? m.nombre + " · " : "") + (n.cuerpo.trim().slice(0, 120) || "Recordatorio de Ucoral") };
}

async function notificar(n) {
  if (permiso() !== "granted") return false;
  const { titulo, cuerpo } = textoAviso(n, fuente.materias());
  const opciones = { body: cuerpo, tag: "ucoral-" + n.id, data: { id: n.id }, icon: "iconos/icono-192.png", badge: "iconos/icono-192.png" };
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg && reg.showNotification) { await reg.showNotification(titulo, opciones); return true; }
    new Notification(titulo, opciones);
    return true;
  } catch (e) { console.warn("Aviso:", e); return false; }
}

// Revisa qué recordatorios ya tocan. Devuelve los que avisó.
export function revisar(ahora = Date.now()) {
  const avisados = leer(), tocan = [];
  const vivos = new Set();
  for (const n of fuente.notas()) {
    const t = cuandoRecordar(n);
    if (!t) continue;
    vivos.add(n.id);
    if (t > ahora || avisados[n.id] === t) continue;
    avisados[n.id] = t;
    if (ahora - t < SEMANA) tocan.push(n);
  }
  // Olvida lo que ya no existe
  for (const id of Object.keys(avisados)) if (!vivos.has(id)) delete avisados[id];
  escribir(avisados);
  if (tocan.length) {
    tocan.slice(0, 3).forEach(notificar);
    alAvisar(tocan);
  }
  return tocan;
}

export function iniciarRecordatorios(f, avisar) {
  fuente = f; alAvisar = avisar;
  clearInterval(reloj);
  reloj = setInterval(() => revisar(), 20000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") revisar(); });
  revisar();
}
