// Materias en equipo: compartes una materia con tus compañeros y todos ven y editan sus apuntes.
// Va cifrado de punta a punta (AES-GCM de 256 bits): la llave solo viaja en el enlace de invitación, después del #,
// y tu servidor de Cloudflare (servidor/compartir-worker.js) guarda texto cifrado, la hora de cada cambio y nombres al azar.
// Lo de cada quien sigue siendo suyo: si ya entregaste, recordatorios, fijadas, tarjetas de repaso, notas de voz,
// subrayados de PDF, calificaciones, meta, color y si la archivaste.
// Cada aparato escribe solo su propia lista de cambios (el servidor las junta), así nadie pisa lo de otro. Si dos personas
// cambian el mismo apunte antes de verse, se queda el último y lo del otro llega como un apunte aparte, «(otra versión)».
// Las fotos se suben una sola vez, aparte: cambiar el texto de un apunte con fotos no las vuelve a mandar.
import { SERVIDOR_COMPARTIR } from "./config.js";
import { normalizar, limpiarMateria, nuevaMateria, nuevoId, estaVacia, escapar } from "./datos.js";

export const CADA = 5 * 60000;   // con Ucoral abierta, cada cuánto se revisa si hay cambios (y al volver a ella)
const LOCAL = "ucoral.equipos";  // lo de este aparato: su nombre al azar, su lista de cambios y las fotos que ya subió

const enc = new TextEncoder(), dec = new TextDecoder();
const aB64 = bytes => { const u = new Uint8Array(bytes); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aUrl = b64 => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deUrl = s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); return s + "=".repeat((4 - s.length % 4) % 4); };
const azar = n => aUrl(aB64(crypto.getRandomValues(new Uint8Array(n))));
const servidor = () => String(SERVIDOR_COMPARTIR || "").replace(/\/$/, "");
export const hayServidor = () => !!servidor();

// ---------- Lo que se comparte (sin pantalla: se prueba en pruebas/equipo.mjs) ----------
// De cada apunte, siempre con la misma forma para poder comparar versiones
export function compartidoDe(n) {
  const x = normalizar(n);
  return {
    tipo: x.tipo, titulo: x.titulo, cuerpo: x.cuerpo, formato: x.formato || null,
    items: x.items, fotos: x.fotos || [], hojas: x.hojas || [], etiquetas: x.etiquetas,
    fecha: x.fecha, clase: x.clase, repetir: x.repetir || null, borrada: x.borrada || null, creada: x.creada || 0
  };
}
// De la materia: nombre, profesor y horario (el color, la escala, la meta y las calificaciones son de cada quien)
export function materiaDe(m) {
  const x = limpiarMateria(m);
  return { nombre: x.nombre, profesor: x.profesor, clases: x.clases };
}
// Pone lo del equipo en tu apunte sin tocar lo tuyo
export function aplicar(n, remota) {
  Object.assign(n, compartidoDe(remota));
  return n;
}

const ordenado = x => Array.isArray(x) ? x.map(ordenado)
  : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordenado(x[k])])) : x;
async function sha(texto) {
  const b = await crypto.subtle.digest("SHA-256", enc.encode(texto));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
export const huellaDe = obj => sha(JSON.stringify(ordenado(obj)));
// La huella de un apunte se recuerda mientras no cambie (un apunte con fotos pesa varios MB)
const recordadas = new WeakMap();
export async function huellaNota(n) {
  const k = `${n.editada}|${n.borrada}`, ya = recordadas.get(n);
  if (ya && ya.k === k) return ya.h;
  const h = await huellaDe(compartidoDe(n));
  recordadas.set(n, { k, h });
  return h;
}
export const huellaMateria = m => huellaDe(materiaDe(m));
// El nombre de una foto en el servidor sale de la foto y de la llave del equipo: el mismo en todo el equipo
// (así se sube y se baja una vez), pero quien tenga la misma foto y no la llave no puede saber que está ahí.
export const nombreFoto = (llave, f) => sha(llave + "\n" + f);

// Qué hacer en esta vuelta con cada apunte de la materia. Puro: recibe las huellas ya calculadas.
//   cambios: lo último de cada apunte en el servidor { id: [versión, hora, borrado] }
//   bajar: lo que cambió otro (conflicto = tú también lo cambiaste) · subir: lo tuyo nuevo o cambiado
//   tumbas: lo que borraste para siempre o sacaste de la materia · desligar: lo que ya no es del equipo aquí
//   desfase: cuánto va adelantado el reloj del servidor (las bajas usan la hora de este aparato)
//   mio: la lista de cambios de este aparato (lo que subió y quizá aún no se ve en el servidor)
export function planear({ equipo, materia, notas, cambios, bajas = {}, abierta = null, huellas, desfase = 0, mio = {} }) {
  const porId = new Map(notas.map(n => [n.id, n]));
  const bajar = [], tumbas = [], desligar = [], subir = [];
  for (const [id, [v, t, x]] of Object.entries(cambios || {})) {
    if (id === "materia") continue;
    const n = porId.get(id);
    if (!n) {
      if (x) continue;
      if (bajas[id] && bajas[id] + desfase >= t) tumbas.push(id);   // lo borraste para siempre (aquí o en otro aparato tuyo)
      else bajar.push({ id, v, nueva: true });
      continue;
    }
    const ligada = !!(n.equipo && n.equipo.e === equipo);
    if (n.materia !== materia) {
      if (ligada && !x) { tumbas.push(id); desligar.push({ id, papelera: false }); }   // la sacaste de la materia
      continue;
    }
    if (ligada && n.equipo.v === v && !x) continue;   // ya la tienes
    if (id === abierta) continue;               // la que tienes abierta se revisa al cerrarla
    const cambiada = !ligada || huellas.get(id) !== n.equipo.h;
    if (x) { if (!cambiada) desligar.push({ id, papelera: true }); continue; }   // alguien la borró; si la cambiaste, vuelve
    bajar.push({ id, v, conflicto: cambiada });
  }
  const ocupadas = new Set([...bajar.map(b => b.id), ...desligar.map(d => d.id)]);
  for (const n of notas) {
    if (n.materia !== materia || n.tipo === "diario" || ocupadas.has(n.id) || estaVacia(n)) continue;
    const ligada = !!(n.equipo && n.equipo.e === equipo), ultimo = (cambios || {})[n.id];
    if (!ligada) { if (!n.borrada) subir.push(n.id); continue; }   // nueva en la materia (lo viejo de la papelera no se comparte)
    const cambiada = huellas.get(n.id) !== n.equipo.h;
    if (!ultimo) { if (cambiada || !mio[n.id] || mio[n.id][0] !== n.equipo.v) subir.push(n.id); continue; }   // el servidor no la tiene
    if (ultimo[2]) { if (cambiada) subir.push(n.id); continue; }   // alguien la borró, pero tú la cambiaste: vuelve
    if (ultimo[0] !== n.equipo.v) continue;                         // la abierta con un cambio de otro: al cerrarla
    if (cambiada) subir.push(n.id);
  }
  return { bajar, tumbas, desligar, subir };
}

// ---------- Enlace de invitación ----------
// https://…/Ucoral/#equipo=<id>.<llave>.<token>   (lo que va después del # no llega a ningún servidor)
export function leerInvitacion(texto) {
  const m = String(texto || "").match(/equipo=([A-Za-z0-9_-]{10,40})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{20,64})/);
  return m ? { id: m[1], llave: m[2], token: m[3] } : null;
}
const base = () => window.Capacitor?.isNativePlatform?.() ? "https://ado200.github.io/Ucoral/" : location.origin + location.pathname;
export const enlaceDe = eq => `${base()}#equipo=${eq.id}.${eq.llave}.${eq.token}`;

// ---------- Hablar con el servidor ----------
const llaveDe = eq => crypto.subtle.importKey("raw", deB64(deUrl(eq.llave)), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
async function cifrar(clave, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, enc.encode(JSON.stringify(obj)));
  return { iv: aB64(iv), datos: aB64(datos) };
}
async function descifrar(clave, { iv, datos }) {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(iv) }, clave, deB64(datos))));
}
function pedir(eq, metodo, ruta, cuerpo, token = eq.token) {
  return fetch(servidor() + ruta, {
    method: metodo, cache: "no-store",
    headers: { Authorization: "Bearer " + token, ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {})
  });
}
async function bajar(eq, clave, ruta) {
  const r = await pedir(eq, "GET", ruta);
  if (r.status === 404) return null;   // esa versión ya se reemplazó: llega la nueva en la próxima vuelta
  if (!r.ok) throw new Error(r.status === 410 ? "termino" : "servidor");
  try { return await descifrar(clave, await r.json()); } catch { return null; }
}
async function subir(eq, clave, ruta, obj) {
  const r = await pedir(eq, "PUT", ruta, await cifrar(clave, obj));
  if (r.status === 400 || r.status === 413) throw new Error("grande");
  if (!r.ok) throw new Error(r.status === 410 ? "termino" : "servidor");
}

// Lo de este aparato (no va a la nube ni a la copia: cada aparato tiene el suyo)
const leerTodo = () => { try { return JSON.parse(localStorage.getItem(LOCAL)) || {}; } catch { return {}; } };
function deEsteAparato(id) {
  const x = leerTodo()[id] || {};
  return { aparato: x.aparato || azar(12), mio: x.mio || {}, fotos: x.fotos || {}, sucio: !!x.sucio };
}
function guardarAparato(id, x) {
  const todo = leerTodo();
  if (x) todo[id] = x; else delete todo[id];
  try { localStorage.setItem(LOCAL, JSON.stringify(todo)); } catch (e) { /* sin espacio */ }
}

// ---------- Sincronizar ----------
let dep = null;
const estados = new Map();   // id de la materia → { cuando, error, aparatos }
const enEquipo = () => [...dep.materias().values()].filter(m => m.equipo && m.equipo.id);
const materiaViva = m => dep.materias().get(m.id) || m;

// De lo que llega de otro aparato solo se toma lo que el equipo comparte (nada de recordatorios, tarjetas ni enlaces)
export function deOtro(datos, id, materia) {
  const n = normalizar({ ...compartidoDe({ ...datos, tipo: datos.tipo === "diario" ? "apunte" : datos.tipo }), id, materia });
  // Como una entrega nueva tuya: te avisa un día antes (lo cambias si quieres), si todavía falta para eso
  if (n.tipo === "entrega" && n.fecha && n.fecha - 864e5 > Date.now()) n.antes = 1440;
  return n;
}

// De pocos en pocos, para que unirse a un equipo con muchos apuntes no tarde de más
async function enTandas(lista, fn, cuantos = 4) {
  const cola = [...lista];
  await Promise.all(Array.from({ length: Math.min(cuantos, cola.length) }, async () => { while (cola.length) await fn(cola.shift()); }));
}

async function huellasDe(notas, materia, equipo) {
  const huellas = new Map();
  for (const n of notas) if (n.materia === materia || (n.equipo && n.equipo.e === equipo)) huellas.set(n.id, await huellaNota(n));
  return huellas;
}

// Las fotos que ya tienes en ese apunte no se vuelven a bajar
async function fotosConocidas(eq, n) {
  const mapa = new Map();
  for (const f of (n && n.fotos) || []) mapa.set(await nombreFoto(eq.llave, f), f);
  return mapa;
}
async function conFotos(eq, clave, datos, conocidas, aqui) {
  const fotos = [];
  for (const id of Array.isArray(datos.fotos) ? datos.fotos : []) {
    if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) continue;
    let f = conocidas.get(id);
    if (!f) { const x = await bajar(eq, clave, `/e/${eq.id}/f/${id}`); f = x && typeof x.f === "string" ? x.f : null; }
    if (f) { fotos.push(f); conocidas.set(id, f); aqui.fotos[id] = 1; }
  }
  return { ...datos, fotos };
}

function desligarTodo(m) {
  const id = m.equipo.id;
  const notas = dep.notas().filter(n => n.equipo && n.equipo.e === id);
  notas.forEach(n => { delete n.equipo; });
  delete m.equipo;
  m.editada = Date.now();   // así tus otros aparatos también dejan de sincronizarla
  estados.delete(m.id);
  guardarAparato(id, null);
  return Promise.all([dep.guardarMateria(m), notas.length ? dep.guardarNotas(notas) : null]);
}

async function sincronizarMateria(m0) {
  let m = materiaViva(m0);
  const eq = m.equipo, aqui = deEsteAparato(eq.id), clave = await llaveDe(eq);
  let r;
  try { r = await pedir(eq, "GET", `/e/${eq.id}?aparato=${aqui.aparato}`); } catch { return { error: "red" }; }
  if (r.status === 410 || r.status === 403) {
    const nombre = m.nombre;
    await desligarTodo(m);
    dep.avisar(`Tu equipo de «${nombre}» dejó de compartirla. Sus apuntes se quedan contigo.`);
    return { cambio: true, termino: true };
  }
  if (r.status === 404) return { error: "viejo" };   // el servidor todavía no tiene el código de equipos
  if (!r.ok) return { error: "servidor" };
  const { ahora, cambios = {}, registrado, aparatos } = await r.json();
  const desfase = ahora - Date.now(), hora = () => Date.now() + desfase;
  const resultado = { cambio: false, aparatos, llegaron: 0, conflictos: 0, quitadas: 0, grandes: 0 };
  const guardar = new Set();
  try {
    // 1) La materia: lo de otros llega; si tú también la cambiaste, se queda lo tuyo
    const cm = cambios.materia;
    if (cm && !cm[2] && cm[0] !== eq.v) {
      const remota = await bajar(eq, clave, `/e/${eq.id}/n/materia/${cm[0]}`);
      if (remota) {
        m = materiaViva(m);
        const hl = await huellaMateria(m), nueva = materiaDe({ ...m, ...remota, id: m.id }), hr = await huellaDe(nueva);
        if (hl === m.equipo.h || hl === hr) {
          if (hl !== hr) { Object.assign(m, nueva); m.editada = Date.now(); resultado.cambio = true; }
          m.equipo.h = hr;
        }
        m.equipo.v = cm[0];
        await dep.guardarMateria(m);
      }
    }

    // 2) Lo que cambiaron los demás
    let notas = dep.notas();
    let plan = planear({ equipo: eq.id, materia: m.id, notas, cambios, bajas: dep.bajas(), abierta: dep.abierta(), huellas: await huellasDe(notas, m.id, eq.id), desfase, mio: aqui.mio });
    const llegadas = [];
    await enTandas(plan.bajar, async b => {
      const datos = await bajar(eq, clave, `/e/${eq.id}/n/${b.id}/${b.v}`);
      if (!datos || typeof datos !== "object") return;
      const conocidas = await fotosConocidas(eq, notas.find(n => n.id === b.id));
      const remota = deOtro(await conFotos(eq, clave, datos, conocidas, aqui), b.id, m.id);
      llegadas.push({ ...b, remota, hr: await huellaNota(remota) });
    });
    const locales = new Map(dep.notas().map(n => [n.id, n]));
    const huellasAhora = await huellasDe([...locales.values()].filter(n => llegadas.some(l => l.id === n.id)), m.id, eq.id);
    const nuevas = [];
    for (const l of llegadas) {
      const n = locales.get(l.id);
      if (!n) {
        if (!l.nueva) continue;
        l.remota.equipo = { e: eq.id, v: l.v, h: l.hr };
        l.remota.editada = Date.now();
        nuevas.push(l.remota);
        if (!l.remota.borrada) resultado.llegaron++;
        continue;
      }
      if (n.id === dep.abierta()) continue;
      const hl = huellasAhora.get(n.id), ligada = !!(n.equipo && n.equipo.e === eq.id);
      if (hl === l.hr) n.equipo = { e: eq.id, v: l.v, h: l.hr };                       // ya era igual
      else if (ligada && hl === n.equipo.h) {                                             // solo la cambió otro
        aplicar(n, l.remota);
        n.equipo = { e: eq.id, v: l.v, h: l.hr };
        n.editada = Date.now();
        resultado.llegaron++;
      } else {                                                                            // la cambiaron los dos
        nuevas.push(normalizar({
          ...compartidoDe(l.remota), id: nuevoId(), materia: m.id,
          titulo: `${l.remota.titulo.trim() || "Apunte"} (otra versión)`, creada: Date.now(), editada: Date.now()
        }));
        n.equipo = { e: eq.id, v: l.v, h: ligada ? n.equipo.h : null };   // lo tuyo se sube abajo como lo más nuevo
        resultado.conflictos++;
      }
      guardar.add(n);
    }
    for (const d of plan.desligar) {
      const n = locales.get(d.id);
      if (!n || !n.equipo) continue;
      delete n.equipo;
      if (d.papelera && !n.borrada) { n.borrada = Date.now(); n.editada = Date.now(); resultado.quitadas++; }
      guardar.add(n);
    }
    const tumbas = new Set(plan.tumbas);
    if (nuevas.length) dep.agregarNotas(nuevas);
    if (nuevas.length || guardar.size) {
      await dep.guardarNotas([...guardar, ...nuevas]);
      guardar.clear();
      resultado.cambio = true;
    }

    // 3) Lo tuyo
    notas = dep.notas();
    const huellas = await huellasDe(notas, m.id, eq.id);
    plan = planear({ equipo: eq.id, materia: m.id, notas, cambios, bajas: dep.bajas(), abierta: dep.abierta(), huellas, desfase, mio: aqui.mio });
    plan.tumbas.forEach(id => tumbas.add(id));
    for (const id of tumbas) {
      aqui.mio[id] = ["x" + azar(6), hora(), 1];   // una marca nueva cada vez
      aqui.sucio = true;
      const ultimo = cambios[id];   // y su última versión se borra del servidor (las fotos se quedan, cifradas, hasta que se deja de compartir)
      if (ultimo && !ultimo[2]) await pedir(eq, "DELETE", `/e/${eq.id}/n/${id}/${ultimo[0]}`).catch(() => {});
    }
    for (const id of plan.subir) {
      const n = notas.find(x => x.id === id);
      if (!n) continue;
      const contenido = compartidoDe(n), fotos = [];
      try {
        for (const f of contenido.fotos) {
          const fid = await nombreFoto(eq.llave, f);
          if (!aqui.fotos[fid]) { await subir(eq, clave, `/e/${eq.id}/f/${fid}`, { f }); aqui.fotos[fid] = 1; }
          fotos.push(fid);
        }
        const v = azar(9), antes = n.equipo && n.equipo.e === eq.id && n.equipo.v;
        await subir(eq, clave, `/e/${eq.id}/n/${id}/${v}${antes ? "?antes=" + encodeURIComponent(antes) : ""}`, { ...contenido, fotos });
        aqui.mio[id] = [v, hora(), 0];
        aqui.sucio = true;
        n.equipo = { e: eq.id, v, h: huellas.get(id) };
        guardar.add(n);
      } catch (e) {
        if (e.message !== "grande") throw e;
        resultado.grandes++;   // más de 8 MB: se queda solo aquí
      }
    }
    m = materiaViva(m);
    const hm = await huellaMateria(m);
    if (!cambios.materia || cambios.materia[2] || hm !== m.equipo.h) {
      const v = azar(9), antes = m.equipo.v;
      await subir(eq, clave, `/e/${eq.id}/n/materia/${v}${antes ? "?antes=" + encodeURIComponent(antes) : ""}`, { ...materiaDe(m), color: m.color });
      aqui.mio.materia = [v, hora(), 0];
      aqui.sucio = true;
      Object.assign(m.equipo, { v, h: hm });
      await dep.guardarMateria(m);
    }

    // 4) Tu lista de cambios (si se perdió tu registro, se vuelve a mandar)
    if (aqui.sucio || (!registrado && Object.keys(aqui.mio).length)) {
      const r2 = await pedir(eq, "PUT", `/e/${eq.id}/a/${aqui.aparato}`, { e: aqui.mio });
      if (r2.ok) aqui.sucio = false;
      else resultado.error = r2.status === 429 ? "lleno" : "servidor";
    }
  } catch (e) {
    resultado.error = e.message === "termino" ? "servidor" : e instanceof TypeError ? "red" : "servidor";
    console.warn("Equipo:", e);
  } finally {
    guardarAparato(eq.id, aqui);
    if (guardar.size) await dep.guardarNotas([...guardar]);
  }
  return resultado;
}

let corriendo = null, otraVez = false, espera = null, ultima = 0;
export function sincronizarEquipos() {
  if (!dep || !hayServidor()) return Promise.resolve();
  if (corriendo) { otraVez = true; return corriendo; }
  const inicio = Date.now();
  corriendo = (async () => {
    let cambio = false;
    for (const m of enEquipo()) {
      let r;
      try { r = await sincronizarMateria(m); } catch (e) { console.warn("Equipo:", e); r = { error: "red" }; }
      if (r.termino) { cambio = true; continue; }
      const antes = estados.get(m.id) || {};
      estados.set(m.id, r.error ? { ...antes, error: r.error } : { cuando: Date.now(), aparatos: r.aparatos });
      cambio = cambio || r.cambio;
      const partes = [];
      if (r.conflictos) partes.push(r.conflictos === 1 ? "Un apunte lo cambiaron dos personas a la vez: lo de la otra quedó en «(otra versión)»." : `${r.conflictos} apuntes los cambiaron dos personas a la vez: lo de la otra quedó en «(otra versión)».`);
      if (r.grandes) partes.push(r.grandes === 1 ? "Un apunte pesa demasiado para compartirlo (más de 8 MB) y se quedó solo aquí." : `${r.grandes} apuntes pesan demasiado para compartirlos (más de 8 MB) y se quedaron solo aquí.`);
      if (r.error === "lleno") partes.push(`El equipo de «${m.nombre}» ya tiene 40 aparatos: lo que escribas aquí no se comparte.`);
      if (partes.length) dep.avisar(partes.join(" "), null, null, 9000);
    }
    ultima = Date.now();
    // Lo de equipos que ya no están en ninguna materia (saliste desde otro aparato)
    const vivos = new Set(enEquipo().map(m => m.equipo.id));
    Object.keys(leerTodo()).filter(id => !vivos.has(id)).forEach(id => guardarAparato(id, null));
    if (cambio) dep.alCambiar();
    pintarDialogo(false);
  })().finally(() => {
    corriendo = null;
    if (otraVez) { otraVez = false; sincronizarEquipos(); }
    else document.documentElement.dataset.equipoRevisado = String(inicio);   // la última vuelta completa empezó a esta hora (lo usan las pruebas)
  });
  return corriendo;
}
// Después de un cambio tuyo (al cerrar un apunte, mandarlo a la papelera…)
export function avisarEquipo(ms = 2000) {
  if (!dep || !hayServidor() || !enEquipo().length) return;
  clearTimeout(espera);
  espera = setTimeout(sincronizarEquipos, ms);
}

// ---------- Crear, unirse, salir ----------
export async function compartirMateria(m) {
  if (!hayServidor()) throw new Error("sin-servidor");
  const r = await fetch(servidor() + "/e", { method: "POST" });
  if (r.status === 404) throw new Error("viejo");
  if (!r.ok) throw new Error("servidor");
  const { id, token, dueno } = await r.json();
  const clave = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  m.equipo = { id, token, dueno, llave: aUrl(aB64(await crypto.subtle.exportKey("raw", clave))), v: null, h: null, desde: Date.now() };
  m.editada = Date.now();
  await dep.guardarMateria(m);
  await sincronizarEquipos();
  return m.equipo;
}

// Lee la invitación para mostrar qué materia es antes de unirse
export async function verInvitacion(inv) {
  if (!hayServidor()) throw new Error("sin-servidor");
  const ya = enEquipo().find(m => m.equipo.id === inv.id);
  if (ya) return { ya };
  const clave = await llaveDe(inv);
  const r = await pedir(inv, "GET", `/e/${inv.id}`);
  if (r.status === 410 || r.status === 403) throw new Error("termino");
  if (r.status === 404) throw new Error("viejo");
  if (!r.ok) throw new Error("servidor");
  const { cambios = {} } = await r.json();
  const cm = cambios.materia;
  const datos = cm && !cm[2] ? await bajar(inv, clave, `/e/${inv.id}/n/materia/${cm[0]}`) : null;
  if (!datos) throw new Error("termino");
  const apuntes = Object.entries(cambios).filter(([id, x]) => id !== "materia" && !x[2]).length;
  return { materia: { ...datos, v: cm[0] }, apuntes };
}

export async function unirse(inv, info) {
  const d = info.materia;
  const m = limpiarMateria({ ...nuevaMateria(d.nombre, d.color), profesor: d.profesor, clases: d.clases });
  m.equipo = { id: inv.id, llave: inv.llave, token: inv.token, v: d.v, h: await huellaMateria(m), desde: Date.now() };
  dep.agregarMateria(m);
  await dep.guardarMateria(m);
  await sincronizarEquipos();
  return m;
}

export async function salir(m) {
  const eq = m.equipo, aqui = deEsteAparato(eq.id);
  // Lo que escribiste se queda en el equipo (pasa a su archivo). Si eras el último que escribía, el servidor borra
  // todo el equipo, por tandas si es grande. Si no hay internet, igual sales.
  if (Object.keys(aqui.mio).length) {
    try {
      for (let vuelta = 0; vuelta < 20; vuelta++) {
        const r = await pedir(eq, "DELETE", `/e/${eq.id}/a/${aqui.aparato}`);
        if (!r.ok || (await r.json().catch(() => ({}))).listo !== false) break;
      }
    } catch { /* sin internet */ }
  }
  await desligarTodo(m);
}

export async function dejarDeCompartir(m) {
  const eq = m.equipo;
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    const r = await pedir(eq, "DELETE", `/e/${eq.id}`, null, eq.dueno);
    if (r.status === 410) break;
    if (!r.ok) throw new Error("servidor");
    if ((await r.json()).listo) break;
  }
  await desligarTodo(m);
}

// ---------- Pantalla ----------
const $ = id => document.getElementById(id);
const icono = id => `<svg class="ic" aria-hidden="true"><use href="#${id}"/></svg>`;
let abierta = null;   // { m } o { inv, info }

function hace(t) {
  const min = Math.round((Date.now() - t) / 60000);
  return min < 1 ? "hace un momento" : min === 1 ? "hace 1 minuto" : min < 60 ? `hace ${min} minutos` : "hace más de una hora";
}
const ERRORES = {
  red: "Sin conexión: tus cambios se mandan cuando vuelvas a tener internet.",
  servidor: "El servidor no respondió. Lo vuelvo a intentar en unos minutos.",
  viejo: "Tu servidor de Cloudflare tiene el código de antes: pega el nuevo (ver el README, «Tu servidor de Cloudflare»).",
  lleno: "Este equipo ya tiene 40 aparatos: lo que escribas aquí no se comparte."
};

export function textoEstado(m) {
  const e = estados.get(m.id);
  if (!e) return "Compartida con tu equipo";
  if (e.error) return ERRORES[e.error] || ERRORES.servidor;
  return `Al día · revisado ${hace(e.cuando)}${e.aparatos > 1 ? ` · ${e.aparatos} aparatos escriben aquí` : ""}`;
}

// completo = false: solo la línea de estado (para no mover lo que estás tocando)
function pintarDialogo(completo = true) {
  if (!abierta || abierta.inv || !$("dlgEquipo").open) return;   // la invitación se pinta sola
  const cuerpo = $("deqCuerpo");
  const m = materiaViva(abierta.m);
  const linea = cuerpo.querySelector(".eq-estado span");
  if (!completo && m.equipo && linea && cuerpo.dataset.modo === (m.equipo.dueno ? "dueno" : "miembro")) { linea.textContent = textoEstado(m); return; }
  cuerpo.dataset.modo = m.equipo ? (m.equipo.dueno ? "dueno" : "miembro") : "solo";
  $("deqTitulo").textContent = m.equipo ? `${m.nombre} · en equipo` : `Compartir ${m.nombre}`;
  if (!m.equipo) {
    cuerpo.innerHTML = `
      <p>Tus compañeros ven y editan los apuntes de <b>${escapar(m.nombre)}</b>, y tú los suyos. Va cifrado de punta a punta: ni el servidor puede leerlo.</p>
      <ul class="eq-lista">
        <li>${icono("i-equipo")}<span><b>Se comparte:</b> los apuntes, pendientes y entregas de esta materia (con fotos y hojas a mano), su horario y su profesor.</span></li>
        <li>${icono("i-candado")}<span><b>Sigue siendo solo tuyo:</b> si ya entregaste, tus recordatorios, tarjetas de repaso, notas de voz, calificaciones y el color.</span></li>
      </ul>
      ${hayServidor()
        ? `<div class="fila-botones eq-acciones"><button type="button" class="boton" data-equipo="crear">${icono("i-equipo")}Compartir con mi equipo</button></div>`
        : `<p class="nota eq-aviso">Para compartir hace falta conectar tu servidor de Cloudflare (ver el README, «Tu servidor de Cloudflare»).</p>`}`;
    return;
  }
  const enlace = enlaceDe(m.equipo);
  cuerpo.innerHTML = `
    <p class="eq-estado" role="status">${icono("i-sync")}<span>${escapar(textoEstado(m))}</span></p>
    <label class="campo">Enlace para invitar
      <input class="ed-enlace-campo eq-enlace" readonly value="${escapar(enlace)}">
    </label>
    <p class="nota">Quien tenga este enlace entra al equipo y puede leer y editar. Pásalo solo a tus compañeros.</p>
    <div class="fila-botones eq-acciones">
      <button type="button" class="boton suave" data-equipo="copiar">Copiar enlace</button>
      ${navigator.share ? `<button type="button" class="boton suave" data-equipo="mandar">Mandar…</button>` : ""}
      <button type="button" class="boton suave" data-equipo="ahora">${icono("i-sync")}Revisar ahora</button>
    </div>
    <p class="nota">Los cambios llegan al abrir Ucoral y cada 5 minutos con Ucoral abierta. Si dos personas cambian el mismo apunte a la vez, se quedan las dos versiones.</p>
    <div class="fila-botones eq-salir">
      ${m.equipo.dueno
        ? `<button type="button" class="boton peligro-suave" data-equipo="terminar">Dejar de compartir</button>`
        : `<button type="button" class="boton peligro-suave" data-equipo="salir">Salir del equipo</button>`}
    </div>`;
}

export function abrirEquipo(m) {
  abierta = { m };
  $("dlgEquipo").showModal();
  pintarDialogo();
  if (m.equipo && hayServidor() && Date.now() - ultima > 30000) sincronizarEquipos();
}

// Al abrir Ucoral con un enlace de invitación, o al pegarlo en Ajustes
export async function abrirInvitacion(inv) {
  abierta = { inv };
  const cuerpo = $("deqCuerpo");
  $("deqTitulo").textContent = "Te invitaron a un equipo";
  cuerpo.innerHTML = `<p class="eq-estado" role="status">${icono("i-sync")}<span>Buscando la materia…</span></p>`;
  if (!$("dlgEquipo").open) $("dlgEquipo").showModal();
  try {
    const info = await verInvitacion(inv);
    if (abierta.inv !== inv) return;
    if (info.ya) {
      abierta = { m: info.ya };
      pintarDialogo();
      return dep.avisar(`Ya estás en el equipo de «${info.ya.nombre}».`);
    }
    abierta.info = info;
    const d = info.materia, color = limpiarMateria({ nombre: d.nombre, color: d.color }).color;
    cuerpo.innerHTML = `
      <p>Te invitaron a la materia</p>
      <h3 class="eq-materia"><span class="punto" style="--c:var(--m-${color})"></span>${escapar(limpiarMateria(d).nombre)}</h3>
      <p class="nota">${[d.profesor ? escapar(String(d.profesor).slice(0, 80)) : "", info.apuntes === 1 ? "1 apunte" : `${info.apuntes} apuntes`].filter(Boolean).join(" · ")}</p>
      <p>Al unirte, sus apuntes llegan a tu Ucoral y lo que escribas en esta materia lo ve tu equipo. Si ya entregaste, tus recordatorios, tarjetas y calificaciones siguen siendo solo tuyos.</p>
      <div class="fila-botones eq-acciones"><button type="button" class="boton suave" data-equipo="cerrar">Ahora no</button><button type="button" class="boton" data-equipo="unirme">${icono("i-equipo")}Unirme</button></div>`;
    cuerpo.querySelector('[data-equipo="unirme"]').focus();
  } catch (e) {
    if (abierta.inv !== inv) return;
    const texto = e.message === "termino" ? "Este enlace ya no sirve: quien compartió la materia dejó de compartirla."
      : e.message === "sin-servidor" ? "Este Ucoral no tiene servidor para equipos (ver el README, «Tu servidor de Cloudflare»)."
        : e.message === "viejo" ? ERRORES.viejo : "No pude abrir el enlace. Revisa tu conexión e inténtalo otra vez.";
    cuerpo.innerHTML = `<p class="eq-aviso">${texto}</p><div class="fila-botones eq-acciones"><button type="button" class="boton suave" data-equipo="cerrar">Cerrar</button></div>`;
  }
}

async function accion(que, boton) {
  if (que === "cerrar") return $("dlgEquipo").close();
  if (que === "unirme") {
    const { inv, info } = abierta;
    boton.disabled = true;
    try {
      const m = await unirse(inv, info);
      $("dlgEquipo").close();
      dep.irAMateria(m);
      dep.avisar(`Ya estás en el equipo de «${m.nombre}».`);
    } catch (e) { boton.disabled = false; dep.avisar("No pude unirte. Revisa tu conexión e inténtalo otra vez."); }
    return;
  }
  const m = materiaViva(abierta.m);
  if (que === "crear") {
    boton.disabled = true;
    try { await compartirMateria(m); dep.alCambiar(); pintarDialogo(); dep.avisar("Listo: copia el enlace y pásalo a tus compañeros."); }
    catch (e) { boton.disabled = false; dep.avisar(e.message === "viejo" ? ERRORES.viejo : "No pude compartirla. Revisa tu conexión e inténtalo otra vez."); }
    return;
  }
  if (!m.equipo) return;
  if (que === "copiar") {
    try { await navigator.clipboard.writeText(enlaceDe(m.equipo)); dep.avisar("Enlace copiado."); }
    catch { $("deqCuerpo").querySelector(".eq-enlace").select(); dep.avisar("Selecciona el enlace y cópialo."); }
  }
  if (que === "mandar") navigator.share({ title: `Equipo de ${m.nombre} en Ucoral`, url: enlaceDe(m.equipo) }).catch(() => {});
  if (que === "ahora") { boton.disabled = true; await sincronizarEquipos(); boton.disabled = false; }
  if (que === "salir" || que === "terminar") {
    const ok = que === "salir"
      ? await dep.confirmar("¿Salir del equipo?", `Los apuntes de «${m.nombre}» se quedan contigo, pero ya no verás los cambios de tu equipo ni ellos los tuyos.`, "Salir del equipo")
      : await dep.confirmar(`¿Dejar de compartir «${m.nombre}»?`, "El enlace deja de servir para todos y se borra del servidor. Cada quien se queda con los apuntes que ya tenía.", "Dejar de compartir");
    if (!ok) return;
    try {
      if (que === "salir") await salir(m); else await dejarDeCompartir(m);
      $("dlgEquipo").close();
      dep.alCambiar();
      dep.avisar(que === "salir" ? `Saliste del equipo de «${m.nombre}».` : `Dejaste de compartir «${m.nombre}».`);
    } catch (e) { dep.avisar("No pude hacerlo. Revisa tu conexión e inténtalo otra vez."); }
  }
}

// deps: notas(), materias() (Map), bajas(), abierta() (id del apunte abierto), agregarNotas(ns), guardarNotas(ns),
//       agregarMateria(m), guardarMateria(m), alCambiar(), irAMateria(m), avisar(...), confirmar(...)
export function iniciarEquipo(deps) {
  dep = deps;
  $("deqCuerpo").addEventListener("click", e => {
    const b = e.target.closest("[data-equipo]");
    if (b) accion(b.dataset.equipo, b);
  });
  $("dlgEquipo").addEventListener("close", () => { abierta = null; });
  const unirmeConEnlace = () => {
    const inv = leerInvitacion($("ajEquipoEnlace").value);
    if (!inv) return dep.avisar("Ese no parece un enlace de equipo de Ucoral.");
    $("ajEquipoEnlace").value = "";
    $("dlgAjustes").close();
    abrirInvitacion(inv);
  };
  $("ajEquipoUnirme").addEventListener("click", unirmeConEnlace);
  $("ajEquipoEnlace").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); unirmeConEnlace(); } });
  if (!hayServidor()) return;
  setInterval(() => { if (document.visibilityState === "visible") sincronizarEquipos(); }, CADA);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - ultima > 60000) avisarEquipo(500);
    if (document.visibilityState === "hidden") avisarEquipo(0);   // lo que acabas de escribir sale antes de que cierres
  });
  window.addEventListener("online", () => avisarEquipo(1000));
  avisarEquipo(1500);
}
