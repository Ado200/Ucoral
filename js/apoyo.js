// Ucoral Plus: apoyo voluntario. Todo en Ucoral es gratis y lo sigue siendo: esto solo muestra en Ajustes el enlace
// de quien la hace (GitHub Sponsors, Ko-fi…), si lo puso en js/config.js. No desbloquea nada ni sabe si apoyaste.
// En la app de Android no aparece: Google Play no deja llevar a pagos fuera de su sistema (salvo donaciones deducibles).
// Todo el módulo y no solo APOYO_URL: así un js/config.js de antes (sin esa línea) no rompe la app
import * as config from "./config.js";

// Solo un enlace https de verdad (nada de javascript:, http: ni usuario y contraseña dentro)
export function enlaceApoyo(texto) {
  try {
    const u = new URL(String(texto || "").trim());
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u.href : "";
  } catch { return ""; }
}

// Para decir a dónde te lleva el botón antes de tocarlo
const SITIOS = [
  [/(^|\.)ko-fi\.com$/, "Ko-fi"],
  [/(^|\.)buymeacoffee\.com$/, "Buy Me a Coffee"],
  [/(^|\.)patreon\.com$/, "Patreon"],
  [/(^|\.)liberapay\.com$/, "Liberapay"],
  [/(^|\.)opencollective\.com$/, "Open Collective"],
  [/(^|\.)paypal\.(me|com)$/, "PayPal"]
];
export function sitioDe(enlace) {
  try {
    const u = new URL(enlace), host = u.hostname.replace(/^www\./, "");
    if (/(^|\.)github\.com$/.test(host)) return u.pathname.startsWith("/sponsors/") ? "GitHub Sponsors" : "GitHub";
    for (const [re, nombre] of SITIOS) if (re.test(host)) return nombre;
    return host;
  } catch { return ""; }
}

const esNativa = () => !!window.Capacitor?.isNativePlatform?.();

// Ajustes → «Ucoral Plus»: solo en la web y solo si hay un enlace válido
export function pintarAjusteApoyo(url = config.APOYO_URL) {
  const caja = document.getElementById("ajApoyo");
  if (!caja) return;
  const enlace = enlaceApoyo(url);
  caja.hidden = !enlace || esNativa();
  if (caja.hidden) return;
  document.getElementById("ajApoyoEnlace").href = enlace;
  document.getElementById("ajApoyoSitio").textContent = sitioDe(enlace);
}
