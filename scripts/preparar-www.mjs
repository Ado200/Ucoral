// Copia los archivos de la app a www/, la carpeta que Capacitor mete en la app de Android.
// Uso: npm run preparar   (npm run sincronizar lo hace y además copia todo al proyecto de Android)
import { cp, rm, mkdir, access } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const DESTINO = join(RAIZ, "www");
// Solo lo que la app necesita: ni pruebas, ni documentación, ni el servidor de compartir
const ARCHIVOS = ["index.html", "ver.html", "manifest.webmanifest", "sw.js", "css", "js", "iconos", "fuentes"];

await rm(DESTINO, { recursive: true, force: true });
await mkdir(DESTINO, { recursive: true });
for (const f of ARCHIVOS) {
  const origen = join(RAIZ, f);
  try { await access(origen); } catch { console.warn("No existe, se salta:", f); continue; }
  await cp(origen, join(DESTINO, f), { recursive: true });
}
console.log("Listo: la app quedó en www/ (" + ARCHIVOS.join(", ") + ").");
