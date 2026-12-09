// Barra inferior (móvil): Hoy · Entregas · [+] · Horario · Diario.
// Cada pestaña pulsa el filtro que ya existe en #filtros. El + es el botón #fab de siempre.
const barra = document.getElementById("barraInferior");
const filtros = document.getElementById("filtros");
const badge = document.getElementById("biBadge");
const vistaDe = { hoy: "todo", entregas: "entregas", horario: "horario", diario: "diario" };

// Marca la pestaña de la vista activa y muestra cuántas entregas quedan esta semana
function sincronizar() {
  const activa = filtros.querySelector('[data-vista][aria-current="true"]')?.dataset.vista;
  barra.querySelectorAll("[data-ir]").forEach(b => {
    if (vistaDe[b.dataset.ir] === activa) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const cuenta = parseInt(filtros.querySelector('[data-vista="entregas"] .cuenta')?.textContent, 10) || 0;
  badge.textContent = cuenta > 0 ? String(cuenta) : "";
  badge.hidden = cuenta <= 0;
}

barra.addEventListener("click", e => {
  const boton = e.target.closest("[data-ir]");
  if (!boton) return;
  filtros.querySelector(`[data-vista="${vistaDe[boton.dataset.ir]}"]`)?.click();
  setTimeout(sincronizar, 0);
});

new MutationObserver(sincronizar).observe(filtros, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"] });
sincronizar();
