// Cifrado en el aparato: tus apuntes salen hacia Drive ya cifrados con tu frase secreta.
// Ni Google ni Ucoral pueden leerlos. AES-GCM de 256 bits, con la clave derivada de la frase (PBKDF2-SHA-256).
const codificar = new TextEncoder(), decodificar = new TextDecoder();
export const ITERACIONES = 310000;

export function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function deBase64(texto) {
  const s = atob(texto), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

export const nuevaSal = () => aBase64(crypto.getRandomValues(new Uint8Array(16)));

// La clave no se puede exportar: se queda guardada en este aparato sin que nadie pueda sacarla
export async function derivarClave(frase, sal, iteraciones = ITERACIONES) {
  const base = await crypto.subtle.importKey("raw", codificar.encode(String(frase).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: deBase64(sal), iterations: iteraciones, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

export async function cifrar(clave, objeto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, codificar.encode(JSON.stringify(objeto)));
  return { iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) };
}

// Si la frase no es la correcta, falla (AES-GCM comprueba que nada se alteró)
export async function descifrar(clave, { iv, datos }) {
  const plano = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deBase64(iv) }, clave, deBase64(datos));
  return JSON.parse(decodificar.decode(plano));
}
