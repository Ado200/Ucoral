// Avisos del sistema en la app instalada (Android): cada recordatorio se programa en el teléfono,
// así suena aunque Ucoral esté cerrada. En el navegador no hace nada (ahí sigue recordatorios.js).
import { cuandoRecordar } from "./datos.js";
import { textoAviso } from "./recordatorios.js";

const plugin = () => window.Capacitor?.Plugins?.LocalNotifications;
export const esNativa = () => !!window.Capacitor?.isNativePlatform?.();
let getters = null, temporizador = null, exacto = "granted";

// Número estable para cada apunte (el sistema pide números de 32 bits)
const idDe = texto => { let h = 7; for (const c of texto) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return (h & 0x7fffffff) || 1; };

// Se llama cada vez que algo cambia; espera un poco para no reprogramar por cada tecla
export function avisarCambio() {
  if (!getters) return;
  clearTimeout(temporizador);
  temporizador = setTimeout(sincronizar, 700);
}

export async function iniciarAvisosNativos(g) {
  const LN = plugin();
  if (!esNativa() || !LN) return;
  getters = g;
  try {
    const { display } = await LN.checkPermissions();
    if (display !== "granted") await LN.requestPermissions();
    await LN.createChannel?.({ id: "recordatorios", name: "Recordatorios", description: "Entregas y recordatorios de Ucoral", importance: 4, visibility: 1, vibration: true });
    // Android 12 o más nuevo: sin «Alarmas y recordatorios», el teléfono puede retrasar los avisos varios minutos
    await revisarExacto();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") revisarExacto().then(avisarCambio); });
    // Al tocar un aviso se abre la app en ese apunte (mismo camino que las notificaciones web)
    LN.addListener("localNotificationActionPerformed", e => {
      const id = e.notification?.extra?.id;
      if (id) location.assign(`./?abrir=${encodeURIComponent(id)}`);
    });
  } catch (e) {
    console.warn("Avisos del sistema:", e);
  }
  avisarCambio();
}

async function revisarExacto() {
  try { exacto = (await plugin()?.checkExactNotificationSetting?.())?.exact_alarm || "granted"; } catch (e) { exacto = "granted"; }
  return exacto;
}

// Para Ajustes: ¿los avisos llegan a la hora exacta? (en Android viejo y en la web, siempre «granted»)
export const avisosExactos = () => exacto === "granted";
// Abre la pantalla del teléfono para permitir «Alarmas y recordatorios»
export async function pedirAvisosExactos() {
  try { exacto = (await plugin()?.changeExactNotificationSetting?.())?.exact_alarm || exacto; } catch (e) { /* sin esa pantalla */ }
  avisarCambio();
  return exacto === "granted";
}

// Deja programado exactamente lo que toca: lo que ya no aplica se cancela y lo demás se reprograma
async function sincronizar() {
  const LN = plugin();
  if (!getters || !LN) return;
  const ahora = Date.now(), materias = getters.materias(), deseados = new Map();
  for (const n of getters.notas()) {
    const cuando = cuandoRecordar(n);
    if (!cuando || cuando <= ahora) continue;
    const materia = materias.get(n.materia);
    if (materia && materia.archivada) continue;
    const id = idDe(n.id), { titulo, cuerpo } = textoAviso(n, materias);
    deseados.set(id, { id, title: titulo, body: cuerpo, channelId: "recordatorios", schedule: { at: new Date(cuando), allowWhileIdle: true }, extra: { id: n.id } });
  }
  try {
    const { notifications } = await LN.getPending();
    const sobran = notifications.filter(x => !deseados.has(x.id)).map(x => ({ id: x.id }));
    if (sobran.length) await LN.cancel({ notifications: sobran });
    if (deseados.size) await LN.schedule({ notifications: [...deseados.values()] });
  } catch (e) {
    console.warn("No pude programar los avisos:", e);
  }
}
