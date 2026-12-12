// Prueba del servidor de «Compartir por enlace» (servidor/compartir-worker.js) con un KV de mentira.
// Uso: node pruebas/servidor.mjs
import worker from "../servidor/compartir-worker.js";

const KV = new Map();
const env = { NOTAS: {
  get: async (k, tipo) => KV.has(k) ? (tipo === "json" ? JSON.parse(KV.get(k)) : KV.get(k)) : null,
  put: async (k, v) => { KV.set(k, v); },
  delete: async k => { KV.delete(k); }
} };
const pedir = (metodo, ruta, { cuerpo, token } = {}) => worker.fetch(new Request("https://compartir.ejemplo" + ruta, {
  method: metodo,
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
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

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
