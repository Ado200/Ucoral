// Servidor de Ucoral (Cloudflare Worker + KV). Ver README, «Tu servidor de Cloudflare».
// Necesita un espacio KV enlazado con el nombre NOTAS y, para los avisos, un disparador cron «* * * * *».
//
// Compartir por enlace. Solo guarda texto cifrado: la llave va en el enlace, después del #, y nunca llega aquí.
//   POST   /s        { iv, datos }  → { id, token }   crea una copia
//   GET    /s/:id                   → { iv, datos }   la lee quien tiene el enlace
//   PUT    /s/:id    { iv, datos }  (Authorization: Bearer token)   la actualiza
//   DELETE /s/:id                   (Authorization: Bearer token)   la quita al instante
//
// Avisos con Ucoral cerrada (push). Solo guarda la dirección de push de cada aparato y las HORAS de sus avisos:
// ni títulos ni textos. Cada minuto manda un push vacío a quien le toca, y el aparato arma el aviso con lo suyo.
//   GET    /avisos/clave                    → { clave }   clave pública (VAPID); el par se crea solo la primera vez
//   PUT    /avisos   { endpoint, horas: [] }              guarda las horas de ese aparato (lista vacía = ninguna)
//   DELETE /avisos   { endpoint }                         lo olvida
//
// Materias en equipo. Todo va cifrado con la llave del enlace de invitación (después del #): aquí solo hay texto cifrado,
// la hora de cada cambio y nombres al azar. El KV tarda hasta un minuto en verse igual en todo el mundo, así que nadie
// escribe sobre lo de otro: cada aparato tiene su propia lista de cambios y cada versión de un apunte se guarda aparte.
//   POST   /e                                      → { id, token, dueno }   crea el equipo
//   GET    /e/:id?aparato=A                        → { ahora, cambios: { apunte: [versión, hora, borrado] }, registrado }
//   GET|PUT|DELETE /e/:id/n/:apunte/:versión[?antes=v]   { iv, datos }   una versión de un apunte (o de la materia); antes = la que reemplaza
//   GET|PUT /e/:id/f/:nombre                       { iv, datos }   una foto (se sube una sola vez aunque el apunte cambie)
//   PUT    /e/:id/a/:aparato   { e: { apunte: [versión, hora, borrado] } }   la lista de cambios de ese aparato
//   DELETE /e/:id/a/:aparato                       → { ok, listo? }   ese aparato sale (lo que escribió se queda);
//                                                  si era el último que escribía, se borra todo el equipo (listo: false = falta)
//   DELETE /e/:id                                  → { ok, listo }   (con el token de quien lo creó) deja de compartir, para todos
// Todo menos POST lleva Authorization: Bearer token (el del enlace de invitación).

const MAXIMO = 8 * 1024 * 1024;   // 8 MB por nota (las fotos van dentro, ya comprimidas)
const CORS = {
  "Access-Control-Allow-Origin": "*",   // no hay cookies: lo que protege cada copia es su token
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

const responder = (cuerpo, status = 200) => new Response(cuerpo === null ? null : JSON.stringify(cuerpo), {
  status,
  headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
const azar = bytes => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const huella = async texto => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)))]
  .map(b => b.toString(16).padStart(2, "0")).join("");

// Solo se acepta { iv, datos } en base64 y de un tamaño razonable
async function leerCopia(peticion) {
  const largo = Number(peticion.headers.get("Content-Length") || 0);
  if (largo > MAXIMO) return null;
  const texto = await peticion.text();
  if (texto.length > MAXIMO) return null;
  try {
    const { iv, datos } = JSON.parse(texto);
    const b64 = /^[A-Za-z0-9+/]+=*$/;
    if (typeof iv !== "string" || typeof datos !== "string" || !b64.test(iv) || !b64.test(datos) || iv.length > 64) return null;
    return { iv, datos };
  } catch { return null; }
}

async function autorizado(peticion, guardada) {
  const [tipo, token] = (peticion.headers.get("Authorization") || "").split(" ");
  return tipo === "Bearer" && !!token && (await huella(token)) === guardada.huella;
}

// ---------- Avisos push ----------
// Solo se aceptan direcciones de los servicios de push de los navegadores (así nadie usa el servidor para llamar a otros sitios)
const SERVICIOS_PUSH = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)(:443)?\//i;
const AGENDA = "avisos:agenda", ENVIADOS = "avisos:enviados", VAPID = "avisos:vapid";
const MAX_HORAS = 100, MAX_APARATOS = 50, ADELANTO = 30000, VIEJO = 864e5;
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deTexto = t => new TextEncoder().encode(t);

// El par de claves VAPID se crea la primera vez y se queda en el KV: no hay que configurar ningún secreto
async function clavesVapid(env) {
  const ya = await env.NOTAS.get(VAPID, "json");
  if (ya) return ya;
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const claves = { publica: b64url(await crypto.subtle.exportKey("raw", par.publicKey)), privada: await crypto.subtle.exportKey("jwk", par.privateKey) };
  await env.NOTAS.put(VAPID, JSON.stringify(claves));
  return claves;
}

// Firma VAPID (RFC 8292): un JWT ES256 para el servicio de push de ese aparato
export async function firmaVapid(endpoint, claves, contacto, ahora = Date.now()) {
  const cabeza = b64url(deTexto(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const datos = b64url(deTexto(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: contacto })));
  const llave = await crypto.subtle.importKey("jwk", claves.privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, llave, deTexto(cabeza + "." + datos));
  return `vapid t=${cabeza}.${datos}.${b64url(firma)}, k=${claves.publica}`;
}

async function leerAvisos(peticion) {
  try {
    const texto = await peticion.text();
    if (texto.length > 20000) return null;
    const { endpoint, horas = [] } = JSON.parse(texto);
    if (typeof endpoint !== "string" || endpoint.length > 1000 || !SERVICIOS_PUSH.test(endpoint)) return null;
    if (!Array.isArray(horas) || horas.length > MAX_HORAS || !horas.every(h => Number.isFinite(h) && h > 0)) return null;
    return { endpoint, horas: [...new Set(horas)].sort((a, b) => a - b) };
  } catch { return null; }
}

async function rutaAvisos(peticion, env, partes) {
  if (partes[1] === "clave" && partes.length === 2 && peticion.method === "GET") return responder({ clave: (await clavesVapid(env)).publica });
  if (partes.length !== 1) return responder({ error: "no existe" }, 404);
  if (peticion.method !== "PUT" && peticion.method !== "DELETE") return responder({ error: "método no permitido" }, 405);
  const datos = await leerAvisos(peticion);
  if (!datos) return responder({ error: "aviso no válido" }, 400);
  const id = (await huella(datos.endpoint)).slice(0, 32);
  const agenda = (await env.NOTAS.get(AGENDA, "json")) || {};
  if (peticion.method === "DELETE" || !datos.horas.length) delete agenda[id];
  else {
    const origen = peticion.headers.get("Origin");
    if (!origen || !/^https?:\/\//.test(origen)) return responder({ error: "falta el origen" }, 400);
    if (!agenda[id] && Object.keys(agenda).length >= MAX_APARATOS) return responder({ error: "demasiados aparatos" }, 429);
    agenda[id] = { e: datos.endpoint, h: datos.horas.filter(h => h > Date.now() - VIEJO), o: origen };
  }
  await env.NOTAS.put(AGENDA, JSON.stringify(agenda));
  return responder({ ok: true });
}

// Cada minuto: manda un push vacío a cada aparato que tiene un aviso pendiente.
// La agenda solo la escriben los aparatos y lo ya enviado solo lo escribe esto, así nadie pisa lo del otro.
export async function mandarAvisos(env, ahora = Date.now(), enviar = fetch) {
  const agenda = (await env.NOTAS.get(AGENDA, "json")) || {};
  const enviados = (await env.NOTAS.get(ENVIADOS, "json")) || {};
  let claves = null, cambio = false, mandados = 0;
  const vencidos = [];
  for (const [id, a] of Object.entries(agenda)) {
    const ya = enviados[id] || 0;
    const tocan = a.h.filter(h => h > ya && h <= ahora + ADELANTO && ahora - h < VIEJO);
    if (!tocan.length) continue;
    claves = claves || await clavesVapid(env);
    try {
      const r = await enviar(a.e, {
        method: "POST", body: "",   // sin contenido: el aviso lo arma el aparato
        headers: { Authorization: await firmaVapid(a.e, claves, a.o, ahora), TTL: "3600", Urgency: "high" }
      });
      if (r.status === 404 || r.status === 410) vencidos.push(id);   // ese aparato ya no existe o quitó el permiso
      else if (r.ok) { enviados[id] = Math.max(...tocan); cambio = true; mandados++; }
    } catch (e) { /* se reintenta el próximo minuto */ }
  }
  // Olvida lo de aparatos que ya no están en la agenda
  for (const id of Object.keys(enviados)) if (!agenda[id]) { delete enviados[id]; cambio = true; }
  if (cambio) await env.NOTAS.put(ENVIADOS, JSON.stringify(enviados));
  if (vencidos.length) {
    const fresca = (await env.NOTAS.get(AGENDA, "json")) || {};
    vencidos.forEach(id => { delete fresca[id]; });
    await env.NOTAS.put(AGENDA, JSON.stringify(fresca));
  }
  return { mandados, vencidos: vencidos.length };
}

// ---------- Materias en equipo ----------
const EQUIPO = id => "equipo:" + id;
const RE_EQUIPO = /^[A-Za-z0-9_-]{10,40}$/, RE_PIEZA = /^[A-Za-z0-9_-]{1,80}$/, RE_APARATO = /^[A-Za-z0-9_-]{8,40}$/, RE_FOTO = /^[a-f0-9]{32,64}$/;
const MAX_EN_EQUIPO = 40, MAX_APUNTES = 5000, MAX_LISTA = 1024 * 1024, BORRAR_POR_VUELTA = 900;
const ARCHIVO = "_";   // lo que escribieron los aparatos que ya salieron del equipo

// La lista de cambios de un aparato: { apunte: [versión, hora, borrado] }
async function leerLista(peticion) {
  try {
    const texto = await peticion.text();
    if (texto.length > MAX_LISTA) return null;
    const { e } = JSON.parse(texto);
    if (!e || typeof e !== "object" || Array.isArray(e) || Object.keys(e).length > MAX_APUNTES) return null;
    const lista = {};
    for (const [apunte, x] of Object.entries(e)) {
      if (!RE_PIEZA.test(apunte) || !Array.isArray(x) || !RE_PIEZA.test(String(x[0])) || !Number.isFinite(x[1]) || x[1] <= 0) return null;
      lista[apunte] = [String(x[0]), x[1], x[2] ? 1 : 0];
    }
    return lista;
  } catch { return null; }
}

// De todas las listas, lo último de cada apunte (a la misma hora, gana la versión mayor: todos eligen igual)
export function unirListas(listas) {
  const r = {};
  for (const l of listas) for (const [apunte, x] of Object.entries((l && l.e) || {})) {
    const ya = r[apunte];
    if (!ya || x[1] > ya[1] || (x[1] === ya[1] && x[0] > ya[0])) r[apunte] = x;
  }
  return r;
}

// Borra lo del equipo por tandas (Cloudflare deja unas mil operaciones por visita): si quedan más, la app vuelve a pedir
async function borrarEquipo(env, id) {
  const r = await env.NOTAS.list({ prefix: EQUIPO(id) + ":", limit: BORRAR_POR_VUELTA });
  await Promise.all(r.keys.map(k => env.NOTAS.delete(k.name)));
  if (!r.list_complete) return false;
  await env.NOTAS.delete(EQUIPO(id));
  return true;
}

async function rutaEquipo(peticion, env, partes) {
  const [, id, tipo, pieza, version] = partes;
  const metodo = peticion.method;
  if (!id) {
    if (metodo !== "POST") return responder({ error: "método no permitido" }, 405);
    const nuevo = azar(16), token = azar(32), dueno = azar(32);
    await env.NOTAS.put(EQUIPO(nuevo), JSON.stringify({ huella: await huella(token), dueno: await huella(dueno), creado: Date.now(), aparatos: {} }));
    return responder({ id: nuevo, token, dueno }, 201);
  }
  if (!RE_EQUIPO.test(id)) return responder({ error: "no existe" }, 404);
  // 410 (y no 404) cuando el equipo ya no está: así la app no lo confunde con un servidor que aún no tiene esta parte
  const raiz = await env.NOTAS.get(EQUIPO(id), "json");
  if (!raiz) return responder({ error: "ya no existe" }, 410);

  // Dejar de compartir: primero se cierra (ya nadie entra) y luego se borra por tandas
  if (partes.length === 2 && metodo === "DELETE") {
    if (!(await autorizado(peticion, { huella: raiz.dueno }))) return responder({ error: "sin permiso" }, 403);
    if (!raiz.cerrado) await env.NOTAS.put(EQUIPO(id), JSON.stringify({ ...raiz, cerrado: Date.now() }));
    return responder({ ok: true, listo: await borrarEquipo(env, id) });
  }
  // Si el último en salir no alcanzó a borrar todo, su aparato lo sigue borrando (con el token del enlace)
  if (raiz.cerrado && metodo === "DELETE" && tipo === "a" && partes.length === 4) {
    if (!(await autorizado(peticion, raiz))) return responder({ error: "sin permiso" }, 403);
    return responder({ ok: true, listo: await borrarEquipo(env, id) });
  }
  if (raiz.cerrado) return responder({ error: "ya no existe" }, 410);
  if (!(await autorizado(peticion, raiz))) return responder({ error: "sin permiso" }, 403);
  const aparatos = raiz.aparatos || {};

  // Lo último de cada apunte, juntando las listas de todos los aparatos
  if (partes.length === 2 && metodo === "GET") {
    const aparato = new URL(peticion.url).searchParams.get("aparato") || "";
    const nombres = [...Object.keys(aparatos), ...(raiz.archivo ? [ARCHIVO] : [])];
    const listas = await Promise.all(nombres.map(a => env.NOTAS.get(`${EQUIPO(id)}:a:${a}`, "json")));
    return responder({ ahora: Date.now(), cambios: unirListas(listas), registrado: !!aparatos[aparato], aparatos: Object.keys(aparatos).length });
  }

  // Una versión de un apunte (o de la materia) o una foto: se escribe una vez y no cambia
  const esVersion = tipo === "n" && partes.length === 5 && RE_PIEZA.test(pieza) && RE_PIEZA.test(version);
  const esFoto = tipo === "f" && partes.length === 4 && RE_FOTO.test(pieza);
  if (esVersion || esFoto) {
    const clave = esVersion ? `${EQUIPO(id)}:n:${pieza}:${version}` : `${EQUIPO(id)}:f:${pieza}`;
    if (metodo === "GET") {
      const guardada = await env.NOTAS.get(clave, "json");
      return guardada ? responder({ iv: guardada.iv, datos: guardada.datos }) : responder({ error: "no existe" }, 404);
    }
    if (metodo === "DELETE" && esVersion) { await env.NOTAS.delete(clave); return responder({ ok: true }); }   // al borrar un apunte para siempre
    if (metodo !== "PUT") return responder({ error: "método no permitido" }, 405);
    const copia = await leerCopia(peticion);
    if (!copia) return responder({ error: "copia no válida" }, 400);
    await env.NOTAS.put(clave, JSON.stringify(copia));
    const antes = esVersion && new URL(peticion.url).searchParams.get("antes");
    if (antes && antes !== version && RE_PIEZA.test(antes)) await env.NOTAS.delete(`${EQUIPO(id)}:n:${pieza}:${antes}`).catch(() => {});
    return responder({ ok: true });
  }

  // La lista de cambios de un aparato: solo ese aparato la escribe, completa, así nadie pisa lo de otro
  if (tipo === "a" && partes.length === 4 && RE_APARATO.test(pieza)) {
    const claveLista = `${EQUIPO(id)}:a:${pieza}`;
    if (metodo === "PUT") {
      const lista = await leerLista(peticion);
      if (!lista) return responder({ error: "lista no válida" }, 400);
      if (!aparatos[pieza]) {
        if (Object.keys(aparatos).length >= MAX_EN_EQUIPO) return responder({ error: "equipo lleno" }, 429);
        await env.NOTAS.put(EQUIPO(id), JSON.stringify({ ...raiz, aparatos: { ...aparatos, [pieza]: Date.now() } }));
      }
      await env.NOTAS.put(claveLista, JSON.stringify({ e: lista, t: Date.now() }));
      return responder({ ok: true });
    }
    if (metodo === "DELETE") {
      const quedan = { ...aparatos };
      delete quedan[pieza];
      // Se va el último aparato que escribía: ya nadie usa el equipo, así que se borra todo (como al dejar de compartir)
      if (aparatos[pieza] && !Object.keys(quedan).length) {
        await env.NOTAS.put(EQUIPO(id), JSON.stringify({ ...raiz, aparatos: quedan, cerrado: Date.now() }));
        return responder({ ok: true, listo: await borrarEquipo(env, id) });
      }
      // Lo que escribió se pasa al archivo del equipo, para que sus apuntes sigan ahí para los demás
      const suya = await env.NOTAS.get(claveLista, "json");
      let archivo = raiz.archivo;
      if (suya && Object.keys(suya.e || {}).length) {
        const ya = await env.NOTAS.get(`${EQUIPO(id)}:a:${ARCHIVO}`, "json");
        await env.NOTAS.put(`${EQUIPO(id)}:a:${ARCHIVO}`, JSON.stringify({ e: unirListas([ya, suya]), t: Date.now() }));
        archivo = true;
      }
      await env.NOTAS.put(EQUIPO(id), JSON.stringify({ ...raiz, aparatos: quedan, ...(archivo ? { archivo: true } : {}) }));
      await env.NOTAS.delete(claveLista);
      return responder({ ok: true });
    }
    return responder({ error: "método no permitido" }, 405);
  }
  return responder({ error: "no existe" }, 404);
}

export default {
  async scheduled(evento, env, ctx) {
    ctx.waitUntil(mandarAvisos(env, Date.now()));
  },

  async fetch(peticion, env) {
    if (peticion.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(peticion.url);
    const partes = pathname.split("/").filter(Boolean);
    if (partes[0] === "avisos") return rutaAvisos(peticion, env, partes);
    if (partes[0] === "e") return rutaEquipo(peticion, env, partes);
    if (partes[0] !== "s" || partes.length > 2) return responder({ error: "no existe" }, 404);
    const id = partes[1];
    if (id && !/^[A-Za-z0-9_-]{10,40}$/.test(id)) return responder({ error: "no existe" }, 404);
    const clave = id && "nota:" + id;

    if (!id && peticion.method === "POST") {
      const copia = await leerCopia(peticion);
      if (!copia) return responder({ error: "copia no válida" }, 400);
      const nuevo = azar(16), token = azar(32);
      await env.NOTAS.put("nota:" + nuevo, JSON.stringify({ ...copia, huella: await huella(token), creada: Date.now() }));
      return responder({ id: nuevo, token }, 201);
    }
    if (!id) return responder({ error: "método no permitido" }, 405);

    const guardada = await env.NOTAS.get(clave, "json");
    if (!guardada) return responder({ error: "no existe" }, 404);

    if (peticion.method === "GET") return responder({ iv: guardada.iv, datos: guardada.datos });
    if (!(await autorizado(peticion, guardada))) return responder({ error: "sin permiso" }, 403);
    if (peticion.method === "PUT") {
      const copia = await leerCopia(peticion);
      if (!copia) return responder({ error: "copia no válida" }, 400);
      await env.NOTAS.put(clave, JSON.stringify({ ...guardada, ...copia, editada: Date.now() }));
      return responder({ ok: true });
    }
    if (peticion.method === "DELETE") {
      await env.NOTAS.delete(clave);
      return responder({ ok: true });
    }
    return responder({ error: "método no permitido" }, 405);
  }
};
