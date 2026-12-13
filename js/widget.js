// El widget «Hoy» de la pantalla de inicio (solo en la app de Android). La app le pasa tu día con horas fijas
// (cuándo empieza y termina cada clase, cuándo se vence cada entrega y cuándo toca cada tarjeta), y el teléfono
// lo dibuja: así sabe qué clase sigue o qué se venció aunque la app esté cerrada. Nunca lleva el Diario ni el
// texto de tus apuntes, y no sale del teléfono. El dibujo y los botones están en scripts/android/ (Java).
import { clasesDeLaSemana, letraSemana } from "./datos.js";
import { esNativa } from "./nativo.js";

const DIAS = 8, MAX_CLASES = 40, MAX_VENCIDAS = 20, MAX_PROXIMAS = 20, MAX_TARJETAS = 400;
const enDia = (d, hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime(); };

// Lo que necesita el widget, sin pantalla (se prueba en Node).
// semana: la referencia de semana A/B que guarda la app ({ lunes, letra }) o null.
export function datosWidget({ notas = [], materias = new Map(), semana = null } = {}, ahora = Date.now()) {
  const mapa = materias instanceof Map ? materias : new Map(materias.map(m => [m.id, m]));
  const archivada = n => !!(mapa.get(n.materia) || {}).archivada;

  // Las clases de hoy (las que no han terminado) y de los próximos 7 días, con su hora de verdad
  const lista = clasesDeLaSemana([...mapa.values()]), clases = [];
  const hoy = new Date(ahora);
  for (let k = 0; k < DIAS; k++) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + k), letra = letraSemana(semana, d.getTime());
    for (const c of lista) {
      if (c.dia !== d.getDay() || (c.semana && letra && c.semana !== letra)) continue;
      const i = enDia(d, c.inicio), f = enDia(d, c.fin);
      if (f > ahora) clases.push({ i, f, n: c.materia.nombre, s: c.salon || "" });
    }
  }
  clases.sort((a, b) => a.i - b.i || a.f - b.f);

  // Entregas sin entregar con fecha: las vencidas más recientes y las que siguen
  const entregas = notas.filter(n => n.tipo === "entrega" && !n.borrada && n.avance !== "entregada" && n.fecha && !archivada(n))
    .sort((a, b) => a.fecha - b.fecha)
    .map(n => ({ t: n.fecha, n: String(n.titulo || "").trim() || "Sin título", m: (mapa.get(n.materia) || {}).nombre || "" }));
  const vencidas = entregas.filter(e => e.t < ahora), proximas = entregas.filter(e => e.t >= ahora);

  // Cuándo toca cada tarjeta, juntas por minuto: [[cuándo, cuántas], …]. Las que ya tocan van juntas en 0.
  const porMinuto = new Map();
  for (const n of notas) {
    if (n.borrada || archivada(n) || n.tipo === "diario") continue;   // del Diario, ni la cuenta
    for (const t of n.tarjetas || []) {
      const due = Number(t.due) || 0, k = due <= ahora ? 0 : Math.ceil(due / 60000) * 60000;
      porMinuto.set(k, (porMinuto.get(k) || 0) + 1);
    }
  }

  return {
    v: 1, hecho: ahora, horario: lista.length > 0,
    c: clases.slice(0, MAX_CLASES),
    e: [...vencidas.slice(-MAX_VENCIDAS), ...proximas.slice(0, MAX_PROXIMAS)],
    ev: Math.max(0, vencidas.length - MAX_VENCIDAS),   // vencidas que no caben en la lista (solo cuentan)
    r: [...porMinuto].sort((a, b) => a[0] - b[0]).slice(0, MAX_TARJETAS)
  };
}

// ---------- En la app ----------
const plugin = () => window.Capacitor?.Plugins?.UcoralWidget;
const $ = id => document.getElementById(id);
let leer = null, avisar = () => {}, temporizador = null, enviado = "";

// Se llama cada vez que la app se vuelve a dibujar; espera un poco para no mandar lo mismo muchas veces
export function avisarWidget(ya = false) {
  if (!leer) return;
  clearTimeout(temporizador);
  temporizador = setTimeout(enviar, ya ? 0 : 1500);
}

async function enviar() {
  const p = plugin();
  if (!p || !leer) return;
  const { hecho, ...resto } = datosWidget(leer());
  const clave = JSON.stringify(resto);
  if (clave === enviado) return;   // nada cambió para el widget
  try { await p.actualizar({ datos: JSON.stringify({ hecho, ...resto }) }); enviado = clave; }
  catch (e) { console.warn("Widget:", e); }
}

// datos: () => ({ notas, materias, semana }). hacer(accion): lo que se tocó en el widget
// ("hoy", "apunte", "voz", "repasar", "entregas" u "horario"). Llega también si tocaste el widget con la app cerrada.
export function iniciarWidget({ datos, hacer, avisar: aviso }) {
  const p = plugin();
  if (!esNativa() || !p) return false;
  leer = datos;
  if (aviso) avisar = aviso;
  p.addListener("accion", e => { if (e && e.accion) hacer(e.accion); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") avisarWidget(true);
    else if ($("dlgAjustes")?.open) pintarAjusteWidget();   // volviste de ponerlo en tu pantalla de inicio
  });
  $("btnWidget")?.addEventListener("click", fijar);
  avisarWidget();
  return true;
}

// Ajustes → «Widget de tu pantalla de inicio» (solo en la app de Android)
export async function pintarAjusteWidget() {
  const caja = $("ajWidget"), p = plugin();
  if (!caja) return;
  caja.hidden = !(esNativa() && p);
  if (caja.hidden) return;
  let e = { puestos: 0, puedeFijar: false };
  try { e = { ...e, ...await p.estado() }; } catch { /* sin respuesta: se explica cómo ponerlo a mano */ }
  const puesto = e.puestos > 0;
  $("ajWidgetTexto").textContent = puesto
    ? "Ya está en tu pantalla de inicio: tu próxima clase, tus entregas y tus tarjetas, con botones para un apunte o una nota de voz."
    : "Ve tu próxima clase, tus entregas y tus tarjetas sin abrir Ucoral, con botones para un apunte o una nota de voz.";
  $("btnWidget").hidden = puesto || !e.puedeFijar;
  $("ajWidgetNota").hidden = puesto;
}

async function fijar() {
  const p = plugin();
  if (!p) return;
  let r = { pedido: false };
  try { r = await p.fijar(); } catch { /* el teléfono no dejó */ }
  avisar(r.pedido ? "Confirma en la ventana de tu teléfono para ponerlo." : "Tu teléfono no deja ponerlo desde aquí: hazlo desde tu pantalla de inicio.");
}
