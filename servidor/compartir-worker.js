// Servidor para «Compartir por enlace» (Cloudflare Worker + KV). Ver README, «Compartir por enlace».
// Solo guarda texto cifrado: la llave va en el enlace, después del #, y nunca llega aquí.
// Necesita un espacio KV enlazado con el nombre NOTAS.
//
//   POST   /s        { iv, datos }  → { id, token }   crea una copia
//   GET    /s/:id                   → { iv, datos }   la lee quien tiene el enlace
//   PUT    /s/:id    { iv, datos }  (Authorization: Bearer token)   la actualiza
//   DELETE /s/:id                   (Authorization: Bearer token)   la quita al instante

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

export default {
  async fetch(peticion, env) {
    if (peticion.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(peticion.url);
    const partes = pathname.split("/").filter(Boolean);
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
