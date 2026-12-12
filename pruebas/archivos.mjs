// Revisa que el modo sin conexión tenga todo: cada archivo que usa la app está en la lista de sw.js, y cada archivo
// de esa lista existe. Sirve para no olvidar sumar una hoja o un módulo nuevo a sw.js (pasó con rico.js y calculos.js).
// Uso: node pruebas/archivos.mjs
import { readFile, access } from "node:fs/promises";
import { join, dirname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const leer = f => readFile(join(RAIZ, f), "utf8");
const sw = await leer("sw.js");
const lista = JSON.parse("[" + sw.match(/const ARCHIVOS = \[([\s\S]*?)\];/)[1].replace(/\/\/.*$/gm, "").replace(/,\s*$/, "") + "]");
const enLista = new Set(lista.map(f => normalize(f)));

let fallos = 0, total = 0;
const ok = (cond, msj) => { total++; if (cond) console.log("✓ " + msj); else { fallos++; console.log("✗ " + msj); } };

// 1. Todo lo de la lista existe (si falta uno, la app no se puede instalar sin conexión)
const faltan = [];
for (const f of lista) if (f !== "./") await access(join(RAIZ, f)).catch(() => faltan.push(f));
ok(!faltan.length, "Cada archivo de la lista de sw.js existe" + (faltan.length ? ": faltan " + faltan.join(", ") : ""));

// 2. Lo que cargan las páginas y los módulos está en la lista
const usados = new Set();
for (const pagina of ["index.html", "ver.html"]) {
  const html = await leer(pagina);
  for (const [, ruta] of html.matchAll(/<(?:link[^>]+href|script[^>]+src)="([^"]+)"/g)) if (!/^https?:/.test(ruta)) usados.add(normalize(ruta));
}
const pendientes = [...usados].filter(f => f.endsWith(".js"));
const vistos = new Set();
while (pendientes.length) {
  const f = pendientes.pop();
  if (vistos.has(f)) continue;
  vistos.add(f);
  const codigo = await leer(f).catch(() => "");
  // import … from "./x.js", import("./x.js") y new URL("./x.js", import.meta.url) — sin lo que viene de internet ni de vendor/pdfjs
  for (const [, ruta] of codigo.matchAll(/(?:from\s+|import\s*\(\s*|new URL\(\s*)"(\.{1,2}\/[^"]+\.(?:js|mjs|css))"/g)) {
    const destino = normalize(join(dirname(f), ruta));
    if (destino.includes("vendor/pdfjs/")) continue;   // el lector de PDF se guarda al usarse (pesa casi 2 MB)
    usados.add(destino);
    if (destino.endsWith(".js")) pendientes.push(destino);
  }
}
const conImport = [];
for (const css of [...usados].filter(f => f.endsWith(".css"))) {
  const hoja = await leer(css).catch(() => "");
  for (const [, ruta] of hoja.matchAll(/url\(\s*["']?(\.{1,2}\/[^"')]+)["']?\s*\)/g)) usados.add(normalize(join(dirname(css), ruta)));
  if (/@import/.test(hoja)) conImport.push(css);
}
ok(!conImport.length, "Ninguna hoja usa @import (cada hoja va en index.html; @import la hace esperar a otra descarga)" + (conImport.length ? ": " + conImport.join(", ") : ""));
const sinGuardar = [...usados].filter(f => !enLista.has(f)).sort();
ok(!sinGuardar.length, `Los ${usados.size} archivos que usa la app están en la lista de sw.js` + (sinGuardar.length ? ": faltan " + sinGuardar.join(", ") : ""));

// 3. Las hojas de index.html van en el mismo orden en la lista (así es fácil comparar)
const hojas = [...(await leer("index.html")).matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
ok(JSON.stringify(hojas) === JSON.stringify(lista.filter(f => f.endsWith(".css"))), "Las hojas de estilo están en el mismo orden en index.html y en sw.js");

console.log(fallos ? `\n${fallos} de ${total} comprobaciones fallaron.` : `\nTodo en orden (${total} comprobaciones).`);
process.exit(fallos ? 1 : 0);
