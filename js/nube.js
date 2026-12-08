// Conexión con Google: iniciar sesión y guardar en la carpeta oculta de la app en el Drive de cada persona
// («appDataFolder»). Ucoral solo ve esa carpeta: no puede ver ni tocar tus demás archivos de Drive.
import { GOOGLE_CLIENT_ID } from "./config.js";

const ALCANCE = "https://www.googleapis.com/auth/drive.appdata openid email";
const NOMBRE = "ucoral.json";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const SUBIR = "https://www.googleapis.com/upload/drive/v3/files";
let token = null, vence = 0, cargando = null;

export const configurado = () => !!GOOGLE_CLIENT_ID;
export const conectado = () => !!token && Date.now() < vence - 60000;

function cargarGoogle() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (!cargando) cargando = new Promise((listo, falla) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => listo();
    s.onerror = () => { cargando = null; falla(new Error("sin-google")); };
    document.head.append(s);
  });
  return cargando;
}

// silencioso: intenta sin mostrar nada (sirve si ya diste permiso; si el navegador lo bloquea, falla)
export async function pedirPermiso({ silencioso = false, pista = "" } = {}) {
  if (!configurado()) throw new Error("sin-configurar");
  await cargarGoogle();
  return new Promise((listo, falla) => {
    const cliente = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: ALCANCE,
      login_hint: pista || undefined,
      callback: r => {
        if (!r || r.error || !r.access_token) return falla(new Error((r && r.error) || "sin-permiso"));
        if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(r, "https://www.googleapis.com/auth/drive.appdata")) return falla(new Error("sin-drive"));
        token = r.access_token;
        vence = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        listo();
      },
      error_callback: e => falla(new Error((e && e.type) || "cancelado"))
    });
    cliente.requestAccessToken(silencioso ? { prompt: "" } : {});
  });
}

export function cerrarSesion() {
  try { if (token && window.google) google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* ya no importa */ }
  token = null; vence = 0;
}

async function api(url, op = {}) {
  if (!conectado()) throw Object.assign(new Error("sin-sesion"), { codigo: 401 });
  const r = await fetch(url, { ...op, headers: { Authorization: "Bearer " + token, ...(op.headers || {}) } });
  if (r.status === 401) { token = null; throw Object.assign(new Error("sin-sesion"), { codigo: 401 }); }
  if (!r.ok) throw Object.assign(new Error("drive-" + r.status), { codigo: r.status });
  return r;
}

export async function correo() {
  const r = await api("https://www.googleapis.com/oauth2/v3/userinfo");
  return (await r.json()).email || "";
}

export async function buscarArchivo() {
  const q = encodeURIComponent(`name='${NOMBRE}' and trashed=false`);
  const r = await api(`${DRIVE}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=5`);
  const { files = [] } = await r.json();
  return files[0] ? files[0].id : null;
}

export async function leer(id) {
  try { return await (await api(`${DRIVE}/${encodeURIComponent(id)}?alt=media`)).json(); }
  catch (e) { if (e.codigo === 404) return null; throw e; }
}

export async function crear(contenido) {
  const limite = "ucoral" + Math.random().toString(36).slice(2);
  const cuerpo = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: NOMBRE, parents: ["appDataFolder"] })}\r\n` +
    `--${limite}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(contenido)}\r\n--${limite}--`;
  const r = await api(`${SUBIR}?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + limite }, body: cuerpo });
  return (await r.json()).id;
}

export async function actualizar(id, contenido) {
  await api(`${SUBIR}/${encodeURIComponent(id)}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contenido) });
}

export async function borrar(id) {
  try { await api(`${DRIVE}/${encodeURIComponent(id)}`, { method: "DELETE" }); }
  catch (e) { if (e.codigo !== 404) throw e; }
}
