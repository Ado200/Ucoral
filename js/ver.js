// Vista de solo lectura de una nota compartida (ver.html). La llave viene en el enlace, después del #.
import { abrirEnlace } from "./compartir.js";
import { escapar } from "./datos.js";
import { esImagenSegura } from "./trazos.js";

const caja = document.getElementById("nota");
const mostrar = html => { caja.innerHTML = html; };

abrirEnlace(location.hash.slice(1)).then(n => {
  if (!n) return mostrar("<h1>Este enlace ya no existe</h1><p>Quien compartió la nota lo quitó. Pídele que te mande uno nuevo.</p>");
  document.title = `${n.titulo || "Nota"} · Ucoral`;
  const items = (n.items || []).filter(i => i.texto.trim());
  mostrar(`<h1>${escapar(n.titulo || "Sin título")}</h1>
    ${n.materia ? `<p class="pie">${escapar(n.materia)}</p>` : ""}
    ${n.cuerpo ? `<p class="texto">${escapar(n.cuerpo)}</p>` : ""}
    ${items.length ? `<ul>${items.map(i => `<li>${i.hecho ? "☑" : "☐"} ${escapar(i.texto)}</li>`).join("")}</ul>` : ""}
    ${(n.fotos || []).filter(esImagenSegura).map(f => `<img src="${escapar(f)}" alt="">`).join("")}`);
}).catch(() => mostrar("<h1>No pude abrir la nota</h1><p>Revisa tu conexión e inténtalo otra vez.</p>"));
