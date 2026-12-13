// Huella (o cara) para abrir el Diario, sin servidor y sin que nada salga del aparato.
// - En la app de Android: el lector del teléfono (BiometricPrompt, con el plugin @capgo/capacitor-native-biometric).
//   Solo huella o cara de las «fuertes» de Android: el PIN o el patrón del teléfono no abren el Diario.
// - En el navegador: WebAuthn con el lector del aparato (huella de Android, Windows Hello, Touch ID o Face ID).
//   Se crea una llave solo para Ucoral en este aparato y aquí se guarda únicamente su número (id): la huella nunca
//   llega a Ucoral, la revisa el aparato.
// Igual que el PIN, protege la pantalla: no cifra lo que hay en el aparato. El PIN del Diario siempre sigue sirviendo.

const CLAVE = "ucoral.diario.huella";
const plugin = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.NativeBiometric || null : null;

// base64url (así viene el reto dentro de clientDataJSON)
const aB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

function leer() {
  try { return JSON.parse(localStorage.getItem(CLAVE) || "null"); } catch (e) { return null; }
}
const guardar = h => localStorage.setItem(CLAVE, JSON.stringify({ ...h, desde: Date.now() }));
export const quitarHuella = () => localStorage.removeItem(CLAVE);

// ¿Está puesta en este aparato? (la de la app no sirve en el navegador y al revés)
export function huellaActiva() {
  const h = leer();
  if (!h) return false;
  return h.tipo === "nativa" ? !!plugin() : h.tipo === "web" && !!h.id && !plugin();
}
export const huellaNativa = () => huellaActiva() && leer().tipo === "nativa";

// Cómo se llama el lector en cada aparato, para los textos: «Abrir con …», «Usa … o escribe tu PIN»
function nombreWeb() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "Face ID o Touch ID";
  if (/Macintosh/.test(ua)) return "Touch ID";
  if (/Windows/.test(ua)) return "Windows Hello";
  return "tu huella";
}

// ¿Hay lector en este aparato? → { tipo: "nativa" | "web", nombre } o null. Se pregunta una sola vez.
let consulta = null, lector;
export function huellaDisponible() {
  consulta ??= (async () => {
    const p = plugin();
    if (p) {
      try {
        const r = await p.isAvailable({ useFallback: false });
        if (!r || !r.strongBiometryIsAvailable) return null;
        return { tipo: "nativa", nombre: r.biometryType === 4 ? "tu cara" : "tu huella" };
      } catch (e) { return null; }
    }
    try {
      if (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable &&
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) return { tipo: "web", nombre: nombreWeb() };
    } catch (e) { /* sin WebAuthn */ }
    return null;
  })().then(d => (lector = d));
  return consulta;
}
// Lo que se sabe ya (undefined mientras se pregunta)
export const lectorConocido = () => lector;
export const nombreHuella = () => lector?.nombre || (plugin() ? "tu huella" : nombreWeb());

// Lo que pasó, en palabras. "" = la persona canceló (no hace falta decir nada).
const ERRORES_NATIVOS = {
  10: "No reconocí tu huella. Inténtalo otra vez o usa tu PIN.",
  4: "Demasiados intentos. Espera un momento o usa tu PIN.",
  2: "El teléfono bloqueó la huella por ahora. Usa tu PIN.",
  3: "Tu teléfono ya no tiene huellas registradas. Usa tu PIN.",
  1: "El lector de huella no está disponible ahora. Usa tu PIN.",
  11: "", 15: "", 16: "", 17: ""
};
const textoNativo = e => ERRORES_NATIVOS[Number(e && e.code)] ?? "No se pudo usar la huella. Usa tu PIN.";
function textoWeb(e) {
  if (e && e.name === "NotAllowedError") return "No se abrió. Vuelve a intentarlo o usa tu PIN.";
  if (e && (e.name === "SecurityError" || e.name === "NotSupportedError")) return "Este navegador no deja usar la huella aquí. Usa tu PIN.";
  return "No se pudo usar la huella. Usa tu PIN.";
}

async function pedirNativa(titulo, boton) {
  try {
    await plugin().verifyIdentity({ title: titulo, subtitle: "Ucoral", negativeButtonText: boton, maxAttempts: 3, useFallback: false });
    return { ok: true, texto: "" };
  } catch (e) { return { ok: false, texto: textoNativo(e) }; }
}

// Deja lista la huella: en la app la pide una vez para probarla; en el navegador crea la llave de este aparato.
// → { ok, texto }
export async function activarHuella() {
  const d = await huellaDisponible();
  if (!d) return { ok: false, texto: "Este aparato no tiene un lector de huella que Ucoral pueda usar." };
  if (d.tipo === "nativa") {
    const r = await pedirNativa("Usar tu huella en el Diario", "Cancelar");
    if (r.ok) guardar({ tipo: "nativa" });
    return r;
  }
  try {
    const c = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "Ucoral" },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "Diario", displayName: "Diario de Ucoral" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged", requireResidentKey: false },
      attestation: "none", timeout: 60000
    } });
    guardar({ tipo: "web", id: aB64(c.rawId) });
    return { ok: true, texto: "" };
  } catch (e) { return { ok: false, texto: e && e.name === "NotAllowedError" ? "" : textoWeb(e) }; }
}

// Pide la huella para abrir el Diario → { ok, texto }
export async function usarHuella() {
  const h = leer();
  if (!huellaActiva()) return { ok: false, texto: "" };
  if (h.tipo === "nativa") return pedirNativa("Abrir tu diario", "Usar PIN");
  const reto = crypto.getRandomValues(new Uint8Array(32));
  try {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: reto, allowCredentials: [{ type: "public-key", id: deB64(h.id), transports: ["internal"] }],
      userVerification: "required", timeout: 60000
    } });
    const cliente = JSON.parse(new TextDecoder().decode(a.response.clientDataJSON));
    const banderas = new Uint8Array(a.response.authenticatorData)[32];
    // Es la llave de este aparato, contesta a este reto, desde esta página, y el aparato revisó a la persona (UP y UV)
    const bien = aB64(a.rawId) === h.id && cliente.type === "webauthn.get" && cliente.challenge === aB64(reto) &&
      cliente.origin === location.origin && (banderas & 0x05) === 0x05;
    return bien ? { ok: true, texto: "" } : { ok: false, texto: "No se pudo comprobar la huella. Usa tu PIN." };
  } catch (e) { return { ok: false, texto: textoWeb(e) }; }
}
