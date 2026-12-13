// Progreso: cuánto estudiaste, tu racha, tus entregas, tus tarjetas y tus calificaciones, con gráficas.
// Todo se calcula aquí, en el aparato, con lo que Ucoral ya guarda (el cronómetro de «Estudiar», las entregas,
// las tarjetas y las calificaciones de cada materia): no se guarda nada nuevo y nada sale de tu aparato.
import { escapar, grupoEntrega, promedio, inicioDia } from "./datos.js";
import { claveDia, inicioSemana, diasDeEstudio, racha, duracion } from "./calculos.js";

const DIAS_MATERIA = 30;
const LETRAS = ["D", "L", "M", "M", "J", "V", "S"];               // por getDay()
const PASOS = [5, 10, 15, 30, 60, 120, 180, 240, 300, 360, 480, 600, 720];

// El mismo momento, n días antes (con el calendario: no se mueve con el horario de verano)
const diasAntes = (ms, n) => { const d = new Date(ms); d.setDate(d.getDate() - n); return d.getTime(); };
const suma = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const icono = id => `<svg class="ic" aria-hidden="true"><use href="#${id}"/></svg>`;
const fechaLarga = ms => new Date(ms).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
const fechaCorta = ms => new Date(ms).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
const numero = (v, escala) => escala === 100 ? String(Math.round(v)) : v.toFixed(1);

// Duración corta para ejes y etiquetas: «45 min», «2 h», «1 h 30»
export const corta = min => min < 60 ? `${min} min` : min % 60 ? `${Math.floor(min / 60)} h ${min % 60}` : `${min / 60} h`;

// Escala del eje: el paso redondo más chico que deja a lo más 4 rayas
export function escala(max) {
  if (!(max > 0)) return { paso: 0, tope: 0 };
  const paso = PASOS.find(p => Math.ceil(max / p) <= 4) || Math.ceil(max / 240) * 60;
  return { paso, tope: paso * Math.ceil(max / paso) };
}

// Los números de la pantalla. Las materias archivadas no cuentan (igual que en «Hoy»).
export function estadisticas({ materias = [], notas = [], ahora = Date.now() } = {}) {
  const activas = materias.filter(m => !m.archivada);
  const archivadas = new Set(materias.filter(m => m.archivada).map(m => m.id));
  const vivas = notas.filter(n => !n.borrada && n.tipo !== "diario" && !archivadas.has(n.materia));
  const sesiones = activas.flatMap(m => m.sesiones || []).filter(s => s.f <= ahora);
  const lunes = inicioSemana(ahora), lunesPasado = diasAntes(lunes, 7);
  const minutos = (desde, hasta) => suma(sesiones.filter(s => s.f >= desde && s.f < hasta), s => s.min);

  // La semana pasada y esta, de lunes a domingo; los días que faltan van vacíos
  const porDia = new Map();
  sesiones.forEach(s => { const k = claveDia(s.f); porDia.set(k, (porDia.get(k) || 0) + s.min); });
  const hoy = claveDia(ahora);
  const dias = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(lunesPasado); d.setDate(d.getDate() + i); d.setHours(12, 0, 0, 0);
    const clave = claveDia(d.getTime());
    return { clave, fecha: d.getTime(), min: porDia.get(clave) || 0, hoy: clave === hoy, futuro: clave > hoy };
  });

  const desde = inicioDia(ahora, -(DIAS_MATERIA - 1));
  const porMateria = activas
    .map(m => ({ id: m.id, nombre: m.nombre, color: m.color, min: suma((m.sesiones || []).filter(s => s.f >= desde && s.f <= ahora), s => s.min) }))
    .filter(x => x.min > 0)
    .sort((a, b) => b.min - a.min || a.nombre.localeCompare(b.nombre, "es"));

  const calificaciones = activas.map(m => {
    const prom = promedio(m.calificaciones);
    if (prom === null) return null;
    const esc = m.escala === 100 ? 100 : 10;
    return { id: m.id, nombre: m.nombre, color: m.color, prom, escala: esc, aprobar: esc * 0.6, cuantas: (m.calificaciones || []).filter(c => c.valor !== null && c.valor !== undefined).length };
  }).filter(Boolean).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const entregas = vivas.filter(n => n.tipo === "entrega");
  const grupos = entregas.map(n => grupoEntrega(n, ahora));
  const cuenta = (...gs) => grupos.filter(g => gs.includes(g)).length;
  const tarjetas = vivas.flatMap(n => n.tarjetas || []);
  const nuevas = xs => xs.filter(x => x.creada >= lunes && x.creada <= ahora).length;
  const audios = vivas.flatMap(n => n.audios || []).filter(a => a.creada >= lunes && a.creada <= ahora);

  return {
    lunes,
    semana: { min: minutos(lunes, ahora + 1), antes: minutos(lunesPasado, diasAntes(ahora, 7) + 1) },
    racha: racha(diasDeEstudio(sesiones), ahora),
    hayEstudio: sesiones.length > 0,
    dias, porMateria, calificaciones,
    entregas: { semana: cuenta("hoy", "manana", "semana"), vencidas: cuenta("vencidas") },
    tarjetas: { porRepasar: tarjetas.filter(t => t.due <= ahora).length, total: tarjetas.length },
    hechas: {
      apuntes: nuevas(vivas.filter(n => n.tipo === "apunte")),
      hojas: vivas.flatMap(n => n.hojas || []).filter(h => h.creada >= lunes && h.creada <= ahora && (h.trazos || []).length).length,
      voz: audios.length, vozMin: Math.round(suma(audios, a => a.dur || 0) / 60),
      tarjetas: nuevas(tarjetas),
      entregas: nuevas(entregas),
      pendientes: nuevas(vivas.filter(n => n.tipo === "pendientes")),
      ideas: nuevas(vivas.filter(n => n.tipo === "idea"))
    }
  };
}

// ---------- Pantalla ----------
const tabla = (titulo, columnas, filas) => `<details class="tb-tabla"><summary>Ver como tabla</summary>
  <table><caption class="sr">${titulo}</caption><thead><tr>${columnas.map(c => `<th scope="col">${c}</th>`).join("")}</tr></thead>
  <tbody>${filas.map(f => `<tr>${f.map((c, i) => i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`).join("")}</tr>`).join("")}</tbody></table></details>`;

function cifras(e) {
  const { min, antes } = e.semana, dif = min - antes;
  const cambio = !min && !antes ? (e.hayEstudio ? "Aún no estudias esta semana" : "Toca «Empezar» para medir cuánto estudias")
    : dif === 0 ? "Igual que la semana pasada a estas alturas"
    : `<span class="tb-cambio ${dif > 0 ? "sube" : "baja"}"><span aria-hidden="true">${dif > 0 ? "▲" : "▼"}</span> ${duracion(Math.abs(dif))} ${dif > 0 ? "más" : "menos"}</span> que la semana pasada a estas alturas`;
  const r = e.racha, { semana, vencidas } = e.entregas, { porRepasar, total } = e.tarjetas;
  const estadoEntregas = vencidas ? `<span class="tb-estado peligro">${icono("i-alerta")}${plural(vencidas, "vencida", "vencidas")}</span>` : semana ? "Nada vencido" : "Nada por entregar";
  const tarjetas = `<span class="tb-etiqueta">Tarjetas por repasar</span><span class="tb-numero">${porRepasar}</span><span class="tb-detalle">${total ? `de ${total} en total${porRepasar ? " · toca para repasar" : ""}` : "Crea tarjetas desde tus apuntes"}</span>`;
  return `<section class="tb-cifras" aria-label="Resumen">
    <div class="tb-cifra heroe"><span class="tb-etiqueta">Estudio esta semana</span><span class="tb-numero">${duracion(min)}</span><span class="tb-detalle">${cambio}</span></div>
    <div class="tb-cifra"><span class="tb-etiqueta">Racha</span><span class="tb-numero">${plural(r, "día", "días")}</span><span class="tb-detalle">${r ? "Puedes descansar 2 días por semana sin perderla" : "Estudia hoy para empezar una"}</span></div>
    <button type="button" class="tb-cifra" data-vista-ir="entregas"><span class="tb-etiqueta">Entregas esta semana</span><span class="tb-numero">${semana}</span><span class="tb-detalle">${estadoEntregas}</span></button>
    ${porRepasar ? `<button type="button" class="tb-cifra" data-repasar>${tarjetas}</button>` : `<div class="tb-cifra">${tarjetas}</div>`}
  </section>`;
}

function graficaDias(e) {
  if (!e.hayEstudio) return "";
  const max = Math.max(0, ...e.dias.map(d => d.min));
  const { paso, tope } = escala(max);
  const iMax = max ? e.dias.findIndex(d => d.min === max) : -1;
  const iFoco = Math.max(0, e.dias.findIndex(d => d.hoy));
  const rayas = paso ? Array.from({ length: tope / paso }, (_, k) => (k + 1) * paso) : [];
  const columnas = e.dias.map((d, i) => {
    const entre = i === 7 ? '<span class="tb-entre" aria-hidden="true"></span>' : "";
    const letra = `<span class="tb-letra" aria-hidden="true">${LETRAS[new Date(d.fecha).getDay()]}</span>`;
    if (d.futuro) return `${entre}<div class="tb-col futuro">${letra}</div>`;
    const texto = `${fechaLarga(d.fecha)}${d.hoy ? " (hoy)" : ""}`;
    return `${entre}<div class="tb-col${d.hoy ? " tb-hoy" : ""}" role="img" tabindex="${i === iFoco ? 0 : -1}" aria-label="${texto}: ${duracion(d.min)}" data-tip-valor="${duracion(d.min)}" data-tip-texto="${texto}" style="--v:${tope ? d.min / tope : 0}">
      <span class="tb-barra${d.min ? "" : " cero"}"></span>${i === iMax ? `<span class="tb-valor">${corta(d.min)}</span>` : ""}${letra}</div>`;
  }).join("");
  const mejor = iMax >= 0 ? ` El día que más estudiaste fue el ${fechaLarga(e.dias[iMax].fecha)}: ${duracion(max)}.` : "";
  if (!max) return `<section class="tarjeta tb-seccion" aria-labelledby="tbDiasT"><div class="tb-titulo"><h3 id="tbDiasT">Estudio por día</h3></div><p class="tb-vacio">No estudiaste ni la semana pasada ni esta. Toca «Empezar» y aquí verás tus minutos de cada día.</p></section>`;
  return `<section class="tarjeta tb-seccion" aria-labelledby="tbDiasT">
    <div class="tb-titulo"><h3 id="tbDiasT">Estudio por día</h3><p class="tb-sub">La semana pasada y esta, en minutos.${mejor}</p></div>
    <div class="tb-plot">
      <div class="tb-ejes" aria-hidden="true">${rayas.map(v => `<span class="tb-raya" style="--v:${v / tope}"><span>${corta(v)}</span></span>`).join("")}</div>
      <div class="tb-columnas" role="group" aria-label="Minutos de estudio por día. Usa las flechas para cambiar de día.">${columnas}</div>
    </div>
    <div class="tb-semanas" aria-hidden="true"><span>Semana pasada</span><span>Esta semana</span></div>
    ${tabla("Minutos de estudio por día", ["Día", "Estudio"], e.dias.filter(d => !d.futuro).map(d => [fechaCorta(d.fecha) + (d.hoy ? " (hoy)" : ""), duracion(d.min)]))}
  </section>`;
}

function barrasMaterias(e) {
  if (!e.hayEstudio) return "";
  const total = suma(e.porMateria, x => x.min), max = e.porMateria[0] ? e.porMateria[0].min : 0;
  const filas = e.porMateria.map(x => {
    const parte = Math.round(x.min / total * 100);
    return `<div class="tb-fila" data-tip-valor="${duracion(x.min)}" data-tip-texto="${escapar(x.nombre)} · ${parte}% de tu estudio">
      <span class="tb-nombre"><span class="punto" style="--c:var(--m-${x.color})"></span>${escapar(x.nombre)}</span>
      <span class="tb-pista"><span class="tb-barra-h" style="--v:${x.min / max}"></span><span class="tb-punta">${corta(x.min)}</span></span>
    </div>`;
  }).join("");
  return `<section class="tarjeta tb-seccion" aria-labelledby="tbMatT">
    <div class="tb-titulo"><h3 id="tbMatT">Por materia</h3><p class="tb-sub">Últimos ${DIAS_MATERIA} días${total ? ` · ${duracion(total)} en total` : ""}</p></div>
    ${filas ? `<div class="tb-barras">${filas}</div>${tabla("Estudio por materia, últimos 30 días", ["Materia", "Estudio", "Parte"], e.porMateria.map(x => [escapar(x.nombre), duracion(x.min), Math.round(x.min / total * 100) + "%"]))}`
      : `<p class="tb-vacio">No estudiaste en los últimos ${DIAS_MATERIA} días.</p>`}
  </section>`;
}

function medidores(e) {
  const cs = e.calificaciones;
  if (!cs.length) return `<section class="tarjeta tb-seccion"><div class="tb-titulo"><h3>Calificaciones</h3></div><p class="tb-vacio">Anota tus calificaciones en cada materia («Editar») y aquí verás su promedio junto a lo que necesitas para aprobar.</p></section>`;
  const escalas = new Set(cs.map(c => c.escala));
  const minimo = escalas.size > 1 ? "60 %" : escalas.has(100) ? "60" : "6";
  const filas = cs.map(c => {
    const bajo = c.prom < c.aprobar, v = numero(c.prom, c.escala);
    return `<div class="tb-medidor${bajo ? " bajo" : ""}" data-tip-valor="${v} de ${c.escala}" data-tip-texto="${escapar(c.nombre)} · ${plural(c.cuantas, "calificación", "calificaciones")}">
      <span class="tb-nombre"><span class="punto" style="--c:var(--m-${c.color})"></span>${escapar(c.nombre)}${bajo ? `<span class="tb-estado peligro">${icono("i-alerta")}Debajo de ${numero(c.aprobar, c.escala).replace(/\.0$/, "")}</span>` : ""}</span>
      <span class="tb-cifra-medidor">${v}</span>
      <span class="tb-riel" style="--v:${Math.min(1, c.prom / c.escala)}; --a:${c.aprobar / c.escala}"><span class="tb-lleno"></span><span class="tb-minimo"></span></span>
    </div>`;
  }).join("");
  return `<section class="tarjeta tb-seccion" aria-labelledby="tbCalT">
    <div class="tb-titulo"><h3 id="tbCalT">Calificaciones</h3><p class="tb-sub">Promedio de cada materia. La raya marca lo mínimo para aprobar (${minimo}).</p></div>
    <div class="tb-medidores">${filas}</div>
    ${tabla("Promedio de cada materia", ["Materia", "Promedio", "Para aprobar"], cs.map(c => [escapar(c.nombre), `${numero(c.prom, c.escala)} de ${c.escala}`, numero(c.aprobar, c.escala).replace(/\.0$/, "")]))}
  </section>`;
}

function hechas(e) {
  const h = e.hechas;
  const cosas = [
    [h.apuntes, "apunte nuevo", "apuntes nuevos"], [h.hojas, "hoja a mano", "hojas a mano"],
    [h.voz, "nota de voz", "notas de voz", h.vozMin ? ` (${duracion(h.vozMin)})` : ""],
    [h.tarjetas, "tarjeta de repaso", "tarjetas de repaso"], [h.entregas, "entrega anotada", "entregas anotadas"],
    [h.pendientes, "lista de pendientes", "listas de pendientes"], [h.ideas, "idea", "ideas"]
  ].filter(([n]) => n > 0);
  return `<section class="tarjeta tb-seccion" aria-labelledby="tbHechoT">
    <div class="tb-titulo"><h3 id="tbHechoT">Lo que hiciste esta semana</h3></div>
    ${cosas.length ? `<ul class="tb-hechos">${cosas.map(([n, uno, varios, extra = ""]) => `<li><b>${n}</b> ${n === 1 ? uno : varios}${extra}</li>`).join("")}</ul>` : `<p class="tb-vacio">Todavía nada. Lo que anotes esta semana aparece aquí.</p>`}
  </section>`;
}

// «Del 7 al 13 de diciembre» o, si la semana cambia de mes, «Del 30 de noviembre al 6 de diciembre»
export function rangoSemana(lunes) {
  const ini = new Date(lunes), fin = new Date(lunes); fin.setDate(fin.getDate() + 6);
  const mes = d => d.toLocaleDateString("es-MX", { month: "long" });
  return ini.getMonth() === fin.getMonth() ? `Del ${ini.getDate()} al ${fin.getDate()} de ${mes(fin)}` : `Del ${ini.getDate()} de ${mes(ini)} al ${fin.getDate()} de ${mes(fin)}`;
}

// Pantalla completa (la pinta pintarLista en app.js). «estudiar» es la línea del cronómetro de «Hoy».
export function vistaProgreso(e, { estudiar = "" } = {}) {
  return `<div class="tablero">
    <header class="tb-cabecera"><h2>Tu semana</h2><p class="tb-rango">${rangoSemana(e.lunes)}</p></header>
    ${estudiar ? `<section class="tarjeta tb-seccion tb-estudiar">${estudiar}</section>` : `<p class="tb-vacio tb-estudiar">Crea una materia para medir cuánto estudias.</p>`}
    ${cifras(e)}
    ${graficaDias(e)}
    ${barrasMaterias(e)}
    ${medidores(e)}
    ${hechas(e)}
    <p class="tb-nota">Todo esto se calcula en tu aparato con lo que ya anotaste. Nada sale de aquí.</p>
    <div class="tb-tip" role="tooltip" hidden><b></b><span></span></div>
  </div>`;
}

// Globito con el valor exacto al pasar el ratón, al tocar o al llegar con el teclado. Los textos van con
// textContent (los nombres de las materias los escribe la persona). Las flechas cambian de día en la gráfica.
export function enlazarProgreso(caja) {
  const tablero = caja.querySelector(".tablero"), tip = caja.querySelector(".tb-tip");
  if (!tablero || !tip) return;
  const mostrar = el => {
    tip.querySelector("b").textContent = el.dataset.tipValor;
    tip.querySelector("span").textContent = el.dataset.tipTexto;
    tip.hidden = false;
    const base = tablero.getBoundingClientRect(), marca = (el.querySelector(".tb-barra, .tb-barra-h, .tb-lleno") || el).getBoundingClientRect();
    const x = Math.max(0, Math.min(marca.left + marca.width / 2 - base.left - tip.offsetWidth / 2, base.width - tip.offsetWidth));
    const y = Math.max(0, marca.top - base.top - tip.offsetHeight - 8);
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    tablero.querySelectorAll(".tb-activo").forEach(x => x.classList.remove("tb-activo"));
    el.classList.add("tb-activo");
  };
  const ocultar = () => { tip.hidden = true; tablero.querySelectorAll(".tb-activo").forEach(x => x.classList.remove("tb-activo")); };
  const marca = t => t.closest && t.closest("[data-tip-valor]");
  tablero.addEventListener("pointerover", e => { if (e.pointerType === "mouse" && marca(e.target)) mostrar(marca(e.target)); });
  tablero.addEventListener("pointerout", e => { const m = marca(e.target); if (e.pointerType === "mouse" && m && !m.contains(e.relatedTarget)) ocultar(); });
  tablero.addEventListener("click", e => { const m = marca(e.target); if (m) mostrar(m); else ocultar(); });
  tablero.addEventListener("focusin", e => { const m = marca(e.target); if (m) mostrar(m); });
  tablero.addEventListener("focusout", ocultar);
  const grupo = tablero.querySelector(".tb-columnas");
  if (!grupo) return;
  const cols = [...grupo.querySelectorAll("[data-tip-valor]")];
  grupo.addEventListener("keydown", e => {
    const i = cols.indexOf(document.activeElement);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: cols.length - 1 }[e.key];
    if (i < 0 || j === undefined || j < 0 || j >= cols.length) return;
    e.preventDefault();
    cols.forEach((c, k) => { c.tabIndex = k === j ? 0 : -1; });
    cols[j].focus();
  });
}
