// Copia de seguridad: el archivo con tus apuntes, materias y notas de voz, revisado al crearlo y al abrirlo. No toca la pantalla.
// - «verificacion»: cuántos apuntes, materias y notas de voz trae y una huella SHA-256 de todo (cada nota de voz entra por
//   su propia huella, una por una). Al abrir la copia se vuelve a calcular: si no coincide, la copia está dañada y no se carga.
// - Copia cifrada: lo mismo, cifrado con una contraseña (AES-GCM de 256 bits; la clave sale de la contraseña con
//   PBKDF2-SHA-256, como en la nube). «prueba» es un texto conocido cifrado aparte: así se distingue una contraseña
//   equivocada de un archivo dañado.
import { nuevaSal, derivarClave, cifrar, descifrar, ITERACIONES } from "./cifrado.js";

const codificar = new TextEncoder();
async function sha256(texto) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", codificar.encode(texto)));
  return [...h].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Las notas de voz: [[id, dataURL], …] al crear la copia, o un objeto id → dataURL, como quedan en el archivo.
// Cada una va una sola vez: las dos versiones de un apunte que se cambió en dos aparatos comparten la misma.
const pares = g => [...new Map(Array.isArray(g) ? g : Object.entries(g || {}))];

export async function verificacionDe({ materias, notas, grabaciones }) {
  const voz = [];
  for (const [id, texto] of [...pares(grabaciones)].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) voz.push(id + ":" + await sha256(String(texto)));
  return {
    apuntes: notas.length, materias: materias.length, notasDeVoz: voz.length,
    sha256: await sha256(JSON.stringify(materias) + "\n" + JSON.stringify(notas) + "\n" + voz.join("\n"))
  };
}

// El archivo en partes (para un Blob): las notas de voz van una por una, sin juntar todo en un solo texto
export async function partesDeCopia({ materias, notas, grabaciones, fecha = new Date().toISOString() }) {
  const verificacion = await verificacionDe({ materias, notas, grabaciones });
  const copia = { app: "ucoral", version: 1, fecha, verificacion, materias, notas };
  const partes = [JSON.stringify(copia, null, 2).replace(/\n}$/, "")];
  const g = pares(grabaciones);
  if (g.length) partes.push(',\n  "grabaciones": {\n    ', ...g.map(([id, texto], i) => (i ? ",\n    " : "") + JSON.stringify(id) + ": " + JSON.stringify(texto)), "\n  }");
  partes.push("\n}\n");
  return { partes, verificacion };
}
export const textoDeCopia = async datos => (await partesDeCopia(datos)).partes.join("");

export async function cifrarCopia({ materias, notas, grabaciones, fecha = new Date().toISOString() }, contrasena) {
  const verificacion = await verificacionDe({ materias, notas, grabaciones });
  const sal = nuevaSal();
  const clave = await derivarClave(contrasena, sal, ITERACIONES);
  const contenido = { app: "ucoral", version: 1, fecha, verificacion, materias, notas, grabaciones: Object.fromEntries(pares(grabaciones)) };
  return { app: "ucoral", formato: "copia-cifrada", version: 1, fecha, sal, iteraciones: ITERACIONES, prueba: await cifrar(clave, "ucoral"), ...await cifrar(clave, contenido) };
}

// Abre una copia (cifrada o no) y la revisa. pedirContrasena(intento, fecha) da la contraseña, o null para no abrirla.
// Responde { ok, cifrada, verificada, datos, resumen } o { ok: false, motivo: "no-es-copia" | "danada" | "cancelada" }.
export async function abrirCopia(texto, pedirContrasena = async () => null) {
  let datos;
  try { datos = JSON.parse(texto); } catch (e) { return { ok: false, motivo: "no-es-copia" }; }
  if (!datos || datos.app !== "ucoral") return { ok: false, motivo: "no-es-copia" };
  const cifrada = datos.formato === "copia-cifrada";
  if (cifrada) {
    const sobre = datos;
    if (!sobre.sal || !sobre.prueba || !sobre.iv || !sobre.datos) return { ok: false, motivo: "danada", cifrada };
    for (let intento = 1; ; intento++) {
      const contrasena = await pedirContrasena(intento, sobre.fecha || null);
      if (contrasena === null || contrasena === undefined) return { ok: false, motivo: "cancelada", cifrada };
      let clave;
      try { clave = await derivarClave(contrasena, sobre.sal, sobre.iteraciones || ITERACIONES); } catch (e) { return { ok: false, motivo: "danada", cifrada }; }
      try { if (await descifrar(clave, sobre.prueba) !== "ucoral") continue; } catch (e) { continue; }   // contraseña equivocada
      try { datos = await descifrar(clave, sobre); } catch (e) { return { ok: false, motivo: "danada", cifrada }; }
      break;
    }
    if (!datos || datos.app !== "ucoral") return { ok: false, motivo: "danada", cifrada };
  }
  if (!Array.isArray(datos.notas)) return { ok: false, motivo: "no-es-copia" };
  const materias = Array.isArray(datos.materias) ? datos.materias : [];
  const resumen = { apuntes: datos.notas.length, materias: materias.length, notasDeVoz: Object.keys(datos.grabaciones || {}).length, fecha: datos.fecha || null };
  if (!datos.verificacion) return { ok: true, cifrada, verificada: false, datos, resumen };
  const v = await verificacionDe({ materias, notas: datos.notas, grabaciones: datos.grabaciones });
  const w = datos.verificacion;
  if (v.sha256 !== w.sha256 || v.apuntes !== w.apuntes || v.materias !== w.materias || v.notasDeVoz !== w.notasDeVoz) return { ok: false, motivo: "danada", cifrada, resumen };
  return { ok: true, cifrada, verificada: true, datos, resumen };
}
