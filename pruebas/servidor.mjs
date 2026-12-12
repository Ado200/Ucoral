// Prueba del servidor de «Compartir por enlace» (servidor/compartir-worker.js) con un KV de mentira.
// Uso: node pruebas/servidor.mjs
import worker, { mandarAvisos } from "../servidor/compartir-worker.js";

const KV = new Map();
const env = { NOTAS: {
  get: async (k, tipo) => KV.has(k) ? (tipo === "json" ? JSON.parse(KV.get(k)) : KV.get(k)) : null,
  put: async (k, v) => { KV.set(k, v); },
  delete: async k => { KV.delete(k); }
} };
const pedir = (metodo, ruta, { cuerpo, token, origen } = {}) => worker.fetch(new Request("https://compartir.ejemplo" + ruta, {
  method: metodo,
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...(origen ? { Origin: origen } : {}) },
  body: cuerpo === undefined ? undefined : typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo)
}), env);

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };

const copia = { iv: "AAECAwQFBgcICQoL", datos: "c2VjcmV0bw==" };
let r = await pedir("POST", "/s", { cuerpo: copia });
const { id, token } = await r.json();
ok(r.status === 201 && id && token, "Crear una copia devuelve su id y su token");
ok(!KV.get("nota:" + id).includes(token), "El servidor no guarda el token, solo su huella");

r = await pedir("GET", "/s/" + id);
ok(r.status === 200 && JSON.stringify(await r.json()) === JSON.stringify(copia), "Quien tiene el enlace lee la copia cifrada tal cual");
ok(r.headers.get("Access-Control-Allow-Origin") === "*", "Se puede leer desde la app (CORS)");

r = await pedir("PUT", "/s/" + id, { cuerpo: { iv: "AAECAwQFBgcICQoL", datos: "bnVldm8=" } });
ok(r.status === 403, "Sin token no se puede cambiar");
r = await pedir("PUT", "/s/" + id, { cuerpo: { iv: "AAECAwQFBgcICQoL", datos: "bnVldm8=" }, token: "otro" });
ok(r.status === 403, "Con otro token tampoco");
r = await pedir("PUT", "/s/" + id, { cuerpo: { iv: "AAECAwQFBgcICQoL", datos: "bnVldm8=" }, token });
ok(r.status === 200 && (await (await pedir("GET", "/s/" + id)).json()).datos === "bnVldm8=", "Con su token se actualiza");

r = await pedir("POST", "/s", { cuerpo: "esto no es json" });
ok(r.status === 400, "Rechaza lo que no es una copia válida");
r = await pedir("POST", "/s", { cuerpo: { iv: "x", datos: "<script>" } });
ok(r.status === 400, "Rechaza datos que no son base64");

r = await pedir("DELETE", "/s/" + id);
ok(r.status === 403, "Sin token no se puede quitar");
r = await pedir("DELETE", "/s/" + id, { token });
ok(r.status === 200 && (await pedir("GET", "/s/" + id)).status === 404, "Con su token se quita y el enlace deja de abrir");

r = await worker.fetch(new Request("https://compartir.ejemplo/s", { method: "OPTIONS" }), env);
ok(r.status === 204 && /Authorization/.test(r.headers.get("Access-Control-Allow-Headers")), "Responde a la consulta previa del navegador (CORS)");
ok((await pedir("GET", "/otra-cosa")).status === 404, "Otras direcciones no existen");

// ---------- Avisos con Ucoral cerrada (push) ----------
const APP = "https://ado200.github.io";
const FCM = "https://fcm.googleapis.com/fcm/send/aparato-1", MOZ = "https://updates.push.services.mozilla.com/wpush/v2/aparato-2";
const b64aBytes = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)), c => c.charCodeAt(0));

r = await pedir("GET", "/avisos/clave");
const { clave } = await r.json();
ok(r.status === 200 && b64aBytes(clave).length === 65 && b64aBytes(clave)[0] === 4, "Da una clave pública P-256 para suscribirse");
ok((await (await pedir("GET", "/avisos/clave")).json()).clave === clave, "La clave se crea una vez y se guarda (no cambia en cada visita)");

const ahora = Date.now(), min = 60000;
r = await pedir("PUT", "/avisos", { cuerpo: { endpoint: "https://ejemplo.com/robar", horas: [ahora + min] }, origen: APP });
ok(r.status === 400, "Solo acepta direcciones de servicios de push de los navegadores");
r = await pedir("PUT", "/avisos", { cuerpo: { endpoint: FCM, horas: ["mañana"] }, origen: APP });
ok(r.status === 400, "Las horas tienen que ser números");
r = await pedir("PUT", "/avisos", { cuerpo: { endpoint: FCM, horas: [ahora + 2 * min, ahora + 10 * min, ahora + 2 * min] }, origen: APP });
ok(r.status === 200, "Guarda las horas de un aparato");
await pedir("PUT", "/avisos", { cuerpo: { endpoint: MOZ, horas: [ahora + 5 * min] }, origen: APP });
const agenda = JSON.parse(KV.get("avisos:agenda"));
ok(Object.keys(agenda).length === 2 && !JSON.stringify(agenda).includes("titulo") && Object.values(agenda)[0].h.length === 2, "En la agenda solo hay direcciones y horas (sin repetidas)");

// Un servicio de push de mentira que anota lo que recibe
const llegadas = [];
let respuesta = 201;
const servicio = async (url, op) => { llegadas.push({ url, ...op }); return new Response(null, { status: url === MOZ ? respuesta : 201 }); };
let res = await mandarAvisos(env, ahora, servicio);
ok(res.mandados === 0 && !llegadas.length, "Antes de la hora no manda nada");
res = await mandarAvisos(env, ahora + 2 * min - 10000, servicio);
ok(res.mandados === 1 && llegadas.length === 1 && llegadas[0].url === FCM, "A su hora (con hasta 30 s de adelanto) despierta solo al aparato que le toca");
ok(llegadas[0].body === "" && llegadas[0].headers.TTL && /^vapid t=/.test(llegadas[0].headers.Authorization), "El push va vacío y firmado (VAPID)");

// La firma VAPID se puede verificar con la clave pública
const [, jwt, k] = llegadas[0].headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
const [cab, cuerpoJwt, firma] = jwt.split(".");
const datosJwt = JSON.parse(new TextDecoder().decode(b64aBytes(cuerpoJwt)));
const publica = await crypto.subtle.importKey("raw", b64aBytes(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
const valida = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publica, b64aBytes(firma), new TextEncoder().encode(cab + "." + cuerpoJwt));
ok(valida && k === clave && datosJwt.aud === "https://fcm.googleapis.com" && datosJwt.sub === APP && datosJwt.exp > ahora / 1000, "La firma es válida, para ese servicio y con la dirección de la app como contacto");

res = await mandarAvisos(env, ahora + 2 * min + 20000, servicio);
ok(res.mandados === 0 && llegadas.length === 1, "No manda dos veces el mismo aviso");
respuesta = 410;
res = await mandarAvisos(env, ahora + 6 * min, servicio);
ok(res.vencidos === 1 && Object.keys(JSON.parse(KV.get("avisos:agenda"))).length === 1, "Si el aparato ya no existe (410), lo quita de la agenda");
res = await mandarAvisos(env, ahora + 10 * min, servicio);
ok(res.mandados === 1 && llegadas.at(-1).url === FCM, "El siguiente aviso del mismo aparato también llega");
r = await pedir("DELETE", "/avisos", { cuerpo: { endpoint: FCM } });
ok(r.status === 200 && Object.keys(JSON.parse(KV.get("avisos:agenda"))).length === 0, "Al desactivar, el aparato se borra de la agenda");
r = await pedir("PUT", "/avisos", { cuerpo: { endpoint: FCM, horas: [ahora + min] } });
ok(r.status === 400, "Sin el origen de la app no se guarda (hace falta como contacto del push)");

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
