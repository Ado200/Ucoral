// Prueba del servidor de «Compartir por enlace» (servidor/compartir-worker.js) con un KV de mentira.
// Uso: node pruebas/servidor.mjs
import worker, { mandarAvisos, unirListas } from "../servidor/compartir-worker.js";

const KV = new Map();
const env = { NOTAS: {
  get: async (k, tipo) => KV.has(k) ? (tipo === "json" ? JSON.parse(KV.get(k)) : KV.get(k)) : null,
  put: async (k, v) => { KV.set(k, v); },
  delete: async k => { KV.delete(k); },
  // Como el de Cloudflare: en orden, por páginas
  list: async ({ prefix = "", limit = 1000, cursor } = {}) => {
    const todas = [...KV.keys()].filter(k => k.startsWith(prefix)).sort();
    const desde = cursor ? Number(cursor) : 0, pagina = todas.slice(desde, desde + limit);
    const completa = desde + limit >= todas.length;
    return { keys: pagina.map(name => ({ name })), list_complete: completa, ...(completa ? {} : { cursor: String(desde + limit) }) };
  }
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

// ---------- Materias en equipo ----------
const v1 = { iv: "AAECAwQFBgcICQoL", datos: "dmVyc2lvbjE=" }, v2 = { iv: "AAECAwQFBgcICQoL", datos: "dmVyc2lvbjI=" };
r = await pedir("POST", "/e");
const eq = await r.json();
ok(r.status === 201 && eq.id && eq.token && eq.dueno && eq.token !== eq.dueno, "Crear un equipo da su id, el token para entrar y el de quien lo creó");
ok(!KV.get("equipo:" + eq.id).includes(eq.token) && !KV.get("equipo:" + eq.id).includes(eq.dueno), "Los tokens no se guardan, solo su huella");
ok((await pedir("GET", "/e/" + eq.id)).status === 403 && (await pedir("GET", "/e/" + eq.id, { token: "otro" })).status === 403, "Sin el token del enlace no se puede ver nada");
r = await pedir("GET", "/e/" + eq.id + "?aparato=aparatoAAA", { token: eq.token });
let vista = await r.json();
ok(r.status === 200 && JSON.stringify(vista.cambios) === "{}" && vista.registrado === false && Math.abs(vista.ahora - Date.now()) < 5000, "Un equipo nuevo no tiene cambios y da la hora del servidor");

ok((await pedir("PUT", `/e/${eq.id}/n/apunte-1/vA1`, { cuerpo: v1 })).status === 403, "Sin token no se sube nada");
r = await pedir("PUT", `/e/${eq.id}/n/apunte-1/vA1`, { cuerpo: v1, token: eq.token });
ok(r.status === 200 && KV.has(`equipo:${eq.id}:n:apunte-1:vA1`), "Se sube una versión de un apunte");
r = await pedir("GET", `/e/${eq.id}/n/apunte-1/vA1`, { token: eq.token });
ok(r.status === 200 && (await r.json()).datos === v1.datos, "Y se lee tal cual (cifrada)");
ok((await pedir("PUT", `/e/${eq.id}/n/apunte-1/vA2`, { cuerpo: { iv: "x", datos: "<b>" }, token: eq.token })).status === 400, "Rechaza lo que no es una copia cifrada");
ok((await pedir("PUT", `/e/${eq.id}/n/apunte:1/vA2`, { cuerpo: v1, token: eq.token })).status === 404, "Rechaza nombres raros");
await pedir("PUT", `/e/${eq.id}/n/apunte-9/vA9`, { cuerpo: v1, token: eq.token });
ok((await pedir("DELETE", `/e/${eq.id}/n/apunte-9/vA9`)).status === 403 && KV.has(`equipo:${eq.id}:n:apunte-9:vA9`), "Sin token no se borra una versión");
r = await pedir("DELETE", `/e/${eq.id}/n/apunte-9/vA9`, { token: eq.token });
ok(r.status === 200 && !KV.has(`equipo:${eq.id}:n:apunte-9:vA9`), "Al borrar un apunte para siempre se borra su versión del servidor");

// Cada aparato escribe solo su lista: los cambios de dos personas al mismo tiempo no se pisan
r = await pedir("PUT", `/e/${eq.id}/a/aparatoAAA`, { cuerpo: { e: { "apunte-1": ["vA1", 1000, 0], materia: ["mA1", 1000, 0] } }, token: eq.token });
ok(r.status === 200, "Un aparato sube su lista de cambios");
await pedir("PUT", `/e/${eq.id}/n/apunte-2/vB1`, { cuerpo: v2, token: eq.token });
await pedir("PUT", `/e/${eq.id}/a/aparatoBBB`, { cuerpo: { e: { "apunte-2": ["vB1", 1500, 0] } }, token: eq.token });
vista = await (await pedir("GET", `/e/${eq.id}?aparato=aparatoAAA`, { token: eq.token })).json();
ok(vista.registrado && vista.aparatos === 2 && vista.cambios["apunte-1"][0] === "vA1" && vista.cambios["apunte-2"][0] === "vB1" && vista.cambios.materia[0] === "mA1", "Se juntan las listas de los dos aparatos");

// B cambia el apunte 1 después de A: gana lo más reciente; la versión vieja se borra
await pedir("PUT", `/e/${eq.id}/n/apunte-1/vB2?antes=vA1`, { cuerpo: v2, token: eq.token });
await pedir("PUT", `/e/${eq.id}/a/aparatoBBB`, { cuerpo: { e: { "apunte-2": ["vB1", 1500, 0], "apunte-1": ["vB2", 2000, 0] } }, token: eq.token });
vista = await (await pedir("GET", `/e/${eq.id}`, { token: eq.token })).json();
ok(vista.cambios["apunte-1"][0] === "vB2" && !KV.has(`equipo:${eq.id}:n:apunte-1:vA1`) && vista.registrado === false, "Gana el cambio más reciente y la versión que reemplazó se borra");
ok(JSON.stringify(unirListas([{ e: { x: ["b", 5, 0] } }, { e: { x: ["a", 5, 0] } }])) === JSON.stringify({ x: ["b", 5, 0] }) && JSON.stringify(unirListas([{ e: { x: ["a", 5, 0] } }, { e: { x: ["b", 5, 0] } }])) === JSON.stringify({ x: ["b", 5, 0] }), "Si dos cambios tienen la misma hora, todos eligen el mismo");
await pedir("PUT", `/e/${eq.id}/a/aparatoAAA`, { cuerpo: { e: { "apunte-1": ["vA1", 1000, 0], materia: ["mA1", 1000, 0], "apunte-2": ["vB1", 3000, 1] } }, token: eq.token });
vista = await (await pedir("GET", `/e/${eq.id}`, { token: eq.token })).json();
ok(vista.cambios["apunte-2"][2] === 1, "Borrar para siempre deja una marca para los demás");
ok((await pedir("PUT", `/e/${eq.id}/a/aparatoAAA`, { cuerpo: { e: { "apunte-1": ["vA1", "ayer", 0] } }, token: eq.token })).status === 400, "Rechaza una lista mal hecha");
ok((await pedir("PUT", `/e/${eq.id}/a/_`, { cuerpo: { e: {} }, token: eq.token })).status === 404, "Nadie puede escribir sobre el archivo del equipo");

// Fotos: aparte, por su huella
const hf = "a".repeat(64);
r = await pedir("PUT", `/e/${eq.id}/f/${hf}`, { cuerpo: v1, token: eq.token });
ok(r.status === 200 && (await (await pedir("GET", `/e/${eq.id}/f/${hf}`, { token: eq.token })).json()).datos === v1.datos, "Las fotos se suben una vez, aparte, y se leen por su huella");
ok((await pedir("GET", `/e/${eq.id}/f/${"b".repeat(64)}`, { token: eq.token })).status === 404, "Una foto que no está da 404");

// B sale del equipo: lo que escribió se queda para los demás
r = await pedir("DELETE", `/e/${eq.id}/a/aparatoBBB`, { token: eq.token });
vista = await (await pedir("GET", `/e/${eq.id}`, { token: eq.token })).json();
ok(r.status === 200 && vista.aparatos === 1 && vista.cambios["apunte-1"][0] === "vB2" && !KV.has(`equipo:${eq.id}:a:aparatoBBB`), "Al salir un aparato, sus cambios siguen ahí (pasan al archivo del equipo)");

// Equipo lleno
const lleno = await (await pedir("POST", "/e")).json();
for (let i = 0; i < 40; i++) await pedir("PUT", `/e/${lleno.id}/a/aparato${String(i).padStart(3, "0")}`, { cuerpo: { e: {} }, token: lleno.token });
r = await pedir("PUT", `/e/${lleno.id}/a/aparatoXYZ`, { cuerpo: { e: {} }, token: lleno.token });
ok(r.status === 429 && (await pedir("PUT", `/e/${lleno.id}/a/aparato000`, { cuerpo: { e: {} }, token: lleno.token })).status === 200, "Un equipo tiene hasta 40 aparatos (los que ya están siguen pudiendo escribir)");

// Dejar de compartir: solo quien lo creó, y se borra todo
ok((await pedir("DELETE", "/e/" + eq.id, { token: eq.token })).status === 403, "Con el token del enlace no se puede borrar el equipo");
r = await pedir("DELETE", "/e/" + eq.id, { token: eq.dueno });
const borrado = await r.json();
ok(r.status === 200 && borrado.listo && ![...KV.keys()].some(k => k.startsWith("equipo:" + eq.id)), "Quien lo creó deja de compartir y se borra todo lo del equipo");
ok((await pedir("GET", "/e/" + eq.id, { token: eq.token })).status === 410, "Después el enlace ya no abre (410: el equipo ya no existe)");

// Un equipo grande se borra por tandas; mientras tanto ya nadie entra
const grande = await (await pedir("POST", "/e")).json();
for (let i = 0; i < 950; i++) KV.set(`equipo:${grande.id}:n:apunte-${i}:v1`, JSON.stringify(v1));
r = await (await pedir("DELETE", "/e/" + grande.id, { token: grande.dueno })).json();
ok(r.listo === false && (await pedir("GET", "/e/" + grande.id, { token: grande.token })).status === 410, "Si es muy grande, la primera vez borra una tanda y ya nadie puede entrar");
r = await (await pedir("DELETE", "/e/" + grande.id, { token: grande.dueno })).json();
ok(r.listo === true && ![...KV.keys()].some(k => k.startsWith("equipo:" + grande.id)), "La segunda vez termina de borrar");

// El último que escribía sale: ya nadie usa el equipo y se borra todo
const solos = await (await pedir("POST", "/e")).json();
await pedir("PUT", `/e/${solos.id}/n/apunte-1/v1`, { cuerpo: v1, token: solos.token });
await pedir("PUT", `/e/${solos.id}/a/aparatoXXX`, { cuerpo: { e: { "apunte-1": ["v1", 1000, 0] } }, token: solos.token });
await pedir("PUT", `/e/${solos.id}/a/aparatoYYY`, { cuerpo: { e: {} }, token: solos.token });
r = await pedir("DELETE", `/e/${solos.id}/a/aparatoXXX`, { token: solos.token });
ok(r.status === 200 && (await r.json()).listo === undefined && KV.has(`equipo:${solos.id}:n:apunte-1:v1`), "Si todavía queda alguien, salir no borra nada");
ok((await pedir("DELETE", `/e/${solos.id}/a/aparatoZZZ`, { token: solos.token })).status === 200 && KV.has("equipo:" + solos.id), "Un aparato que nunca escribió no cuenta como el último");
r = await pedir("DELETE", `/e/${solos.id}/a/aparatoYYY`, { token: solos.token });
ok(r.status === 200 && (await r.json()).listo === true && ![...KV.keys()].some(k => k.startsWith("equipo:" + solos.id)), "Cuando sale el último que escribía, se borra todo lo del equipo");
ok((await pedir("GET", "/e/" + solos.id, { token: solos.token })).status === 410, "Y el enlace ya no abre");

// Si era grande, su aparato sigue borrando hasta terminar (con el token del enlace)
const ultimo = await (await pedir("POST", "/e")).json();
for (let i = 0; i < 950; i++) KV.set(`equipo:${ultimo.id}:n:apunte-${i}:v1`, JSON.stringify(v1));
await pedir("PUT", `/e/${ultimo.id}/a/aparatoXXX`, { cuerpo: { e: {} }, token: ultimo.token });
r = await (await pedir("DELETE", `/e/${ultimo.id}/a/aparatoXXX`, { token: ultimo.token })).json();
ok(r.listo === false && (await pedir("GET", "/e/" + ultimo.id, { token: ultimo.token })).status === 410, "Si es muy grande, borra una tanda y ya nadie entra");
ok((await pedir("DELETE", `/e/${ultimo.id}/a/aparatoXXX`)).status === 403, "Sin el token no se puede seguir borrando");
r = await (await pedir("DELETE", `/e/${ultimo.id}/a/aparatoXXX`, { token: ultimo.token })).json();
ok(r.listo === true && ![...KV.keys()].some(k => k.startsWith("equipo:" + ultimo.id)), "La segunda vez termina");

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
