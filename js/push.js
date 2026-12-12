// Avisos con Ucoral cerrada (push). Se activan a mano en Ajustes y solo si configuraste tu servidor (js/config.js).
// A tu servidor de Cloudflare solo le llega la HORA de cada aviso (números), nunca el título ni el texto:
// a esa hora el servidor «despierta» al aparato y sw.js arma el aviso con lo guardado aquí (avisos-db.js).
import { SERVIDOR_COMPARTIR } from "./config.js";
import { revisar, horasProgramadas } from "./recordatorios.js";

const ACTIVO = "ucoral.push", ENVIADO = "ucoral.push.enviado";
const MAXIMO = 100;   // los próximos 100 avisos bastan; los demás se mandan cuando se acerquen
let espera = null, ultimas = [];

const servidor = ruta => SERVIDOR_COMPARTIR.replace(/\/+$/, "") + ruta;
const leer = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const poner = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* sin espacio */ } };
const bytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4)), c => c.charCodeAt(0));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const pushConfigurado = () => !!SERVIDOR_COMPARTIR;
export const pushPosible = () => pushConfigurado() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const pushActivo = () => leer(ACTIVO) === "1";

async function suscripcion() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// Pide permiso, se suscribe con la clave pública del servidor y le manda las horas
export async function activarPush() {
  if (!pushPosible()) throw new Error("no-disponible");
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") throw new Error(permiso);
  const reg = await navigator.serviceWorker.ready;
  const r = await fetch(servidor("/avisos/clave"));
  if (!r.ok) throw new Error("servidor");
  const { clave } = await r.json();
  let sub = await reg.pushManager.getSubscription();
  // Si el servidor cambió de clave, la suscripción vieja ya no sirve
  if (sub && sub.options && sub.options.applicationServerKey && b64(sub.options.applicationServerKey) !== clave) { await sub.unsubscribe(); sub = null; }
  sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) });
  poner(ACTIVO, "1");
  poner(ENVIADO, null);
  await revisar();   // las horas al día, aunque acabes de crear un recordatorio
  fijarHoras(horasProgramadas());
  await enviar(sub, ultimas);
}

export async function desactivarPush() {
  poner(ACTIVO, null);
  poner(ENVIADO, null);
  const sub = await suscripcion().catch(() => null);
  if (!sub) return;
  await fetch(servidor("/avisos"), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

// recordatorios.js avisa cada vez que cambian las horas; se manda poco después y solo si algo cambió
const fijarHoras = horas => { ultimas = [...new Set(horas)].filter(t => t > Date.now()).sort((a, b) => a - b).slice(0, MAXIMO); };
export function horasCambiaron(horas) {
  fijarHoras(horas);
  if (!pushActivo() || !pushPosible()) return;
  clearTimeout(espera);
  espera = setTimeout(() => sincronizar().catch(e => console.warn("Avisos push:", e)), 1500);
}

async function sincronizar() {
  let sub = await suscripcion();
  // El navegador puede dar de baja la suscripción (por ejemplo, al borrar datos): se renueva sola si el permiso sigue
  if (!sub) { if (Notification.permission === "granted") await activarPush(); return; }
  await enviar(sub, ultimas);
}

async function enviar(sub, horas) {
  const firma = sub.endpoint + "|" + horas.join(",");
  if (firma === leer(ENVIADO)) return;
  const r = await fetch(servidor("/avisos"), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint, horas }) });
  if (!r.ok) throw new Error("El servidor no guardó las horas (" + r.status + ")");
  poner(ENVIADO, firma);
}

// Sin conexión no se pudo mandar: se reintenta al volver el internet
addEventListener("online", () => { if (pushActivo()) horasCambiaron(ultimas); });
