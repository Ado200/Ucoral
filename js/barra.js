// Barra inferior (móvil): Hoy · Entregas · + · Horario · Diario.
// No cambia las vistas: cada botón pulsa el filtro que ya existe en #filtros.
const barra = document.getElementById("barraInferior");
const filtros = document.getElementById("filtros");
const fab = document.getElementById("fab");
const badge = document.getElementById("biBadge");
const vistaDe = { hoy: "todo", entregas: "entregas", horario: "horario", diario: "diario" };

// Marca la pestaña de la vista activa y muestra cuántas entregas quedan esta semana
function sincronizar() {
  const activa = filtros.querySelector('[data-vista][aria-current="true"]')?.dataset.vista;
  barra.querySelectorAll("[data-ir]").forEach(b => {
    const ir = b.dataset.ir;
    if (ir === "crear") b.setAttribute("aria-expanded", fab.getAttribute("aria-expanded") || "false");
    else if (vistaDe[ir] === activa) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const cuenta = parseInt(filtros.querySelector('[data-vista="entregas"] .cuenta')?.textContent, 10) || 0;
  badge.textContent = cuenta > 0 ? String(cuenta) : "";
  badge.hidden = cuenta <= 0;
}

barra.addEventListener("click", e => {
  const boton = e.target.closest("[data-ir]");
  if (!boton) return;
  // El clic no sigue hacia arriba: si no, el cierre global del menú (app.js) lo cerraría al instante
  if (boton.dataset.ir === "crear") { e.stopPropagation(); fab.click(); }
  else filtros.querySelector(`[data-vista="${vistaDe[boton.dataset.ir]}"]`)?.click();
  setTimeout(sincronizar, 0);
});

new MutationObserver(sincronizar).observe(filtros, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"] });
new MutationObserver(sincronizar).observe(fab, { attributes: true, attributeFilter: ["aria-expanded"] });
sincronizar();
