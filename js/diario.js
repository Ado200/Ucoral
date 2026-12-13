// Diario: una entrada por día, con cómo estuvo, un calendario, la racha y la gráfica del mes.
// Cada entrada es un apunte de tipo «diario» con id «diario-AAAA-MM-DD»: así se guarda y se sincroniza
// como todo lo demás, y si escribes el mismo día desde dos aparatos se junta en una sola entrada.
// PIN: protege la pantalla del diario. No cifra nada; en el aparato solo se guarda un resumen (hash) del PIN.
// Con PIN, también se puede abrir con la huella o la cara del aparato (js/huella.js); el PIN siempre sigue sirviendo.
import { escapar, nuevaNota } from "./datos.js";
import { huellaDisponible, lectorConocido, nombreHuella, huellaActiva, huellaNativa, activarHuella, usarHuella, quitarHuella } from "./huella.js";

const ANIMOS = [
  { emoji: "😣", nombre: "Muy mal" }, { emoji: "😕", nombre: "Mal" }, { emoji: "😐", nombre: "Regular" },
  { emoji: "🙂", nombre: "Bien" }, { emoji: "😄", nombre: "Muy bien" }
];
const PREGUNTAS = [
  "¿Qué aprendiste hoy?", "¿Qué fue lo mejor del día?", "¿Qué te preocupa y qué puedes hacer al respecto?",
  "¿Qué te dio energía hoy?", "¿Qué quieres recordar de hoy dentro de un año?", "¿Qué te gustaría hacer distinto mañana?"
];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const LETRAS = ["L", "M", "M", "J", "V", "S", "D"];
const CLAVE_PIN = "ucoral.diario.pin";
const ITERACIONES = 150000;

const pad = n => String(n).padStart(2, "0");
const claveDe = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoyClave = () => claveDe(new Date());
const partes = clave => { const [a, m, d] = clave.split("-").map(Number); return { a, m: m - 1, d }; };
const sumarDias = (clave, dias) => { const { a, m, d } = partes(clave); return claveDe(new Date(a, m, d + dias)); };
const mayuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const fechaLarga = clave => {
  const { a, m, d } = partes(clave);
  return mayuscula(new Date(a, m, d).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }));
};
const conContenido = n => !!(n && ((n.cuerpo || "").trim() || n.animo));
const mapaDe = notas => new Map(notas.filter(n => n.tipo === "diario" && !n.borrada && n.dia).map(n => [n.dia, n]));

// Lo que se ve en la pantalla (no se guarda): día elegido, mes de la cuadrícula y pregunta guía
const ahora = new Date();
const est = { dia: hoyClave(), mes: { a: ahora.getFullYear(), m: ahora.getMonth() }, pregunta: 0 };
// Lo escrito que todavía no se guarda, y los deps de la app (notas, guardar, repintar)
let pendiente = null, temporizador = null, ayudas = null;
// PIN: «abierto» dura solo mientras la pantalla esté abierta; al recargar, al bloquear o al ocultar la app vuelve a pedirlo
let abierto = false, errorPin = "", formulario = null;
// Huella: pidiendo = el aparato la está pidiendo; yaPedida = en la app ya se pidió sola en este bloqueo;
// ocultaMientras = la app se ocultó mientras el aparato la pedía.
// avisoProteccion: lo que pasó al poner el PIN o la huella (se ve en «Protección»)
let pidiendo = false, yaPedida = false, ocultaMientras = false, avisoProteccion = "";

const buscar = clave => ayudas.notas().find(n => n.tipo === "diario" && n.dia === clave && !n.borrada);

// ---------- PIN ----------
const aBase64 = bytes => btoa(String.fromCharCode(...bytes));
const deBase64 = texto => Uint8Array.from(atob(texto), c => c.charCodeAt(0));

function leerPin() {
  try { return JSON.parse(localStorage.getItem(CLAVE_PIN) || "null"); } catch (e) { return null; }
}
const hayPin = () => !!leerPin();

async function resumenPin(pin, sal, iteraciones) {
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: sal, iterations: iteraciones, hash: "SHA-256" }, llave, 256);
  return aBase64(new Uint8Array(bits));
}

async function ponerPin(pin) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const guardado = { sal: aBase64(sal), it: ITERACIONES, hash: await resumenPin(pin, sal, ITERACIONES) };
  localStorage.setItem(CLAVE_PIN, JSON.stringify(guardado));
}

async function pinCorrecto(pin) {
  const guardado = leerPin();
  if (!guardado) return true;
  return (await resumenPin(pin, deBase64(guardado.sal), guardado.it || ITERACIONES)) === guardado.hash;
}

// Sin PIN no hay huella (el PIN es lo que siempre abre el diario)
function quitarPin() {
  localStorage.removeItem(CLAVE_PIN);
  quitarHuella();
  avisoProteccion = "";
}

// ---------- Huella ----------
const conHuella = () => hayPin() && huellaActiva();
const iconoHuella = '<svg class="ic" aria-hidden="true"><use href="#i-huella"/></svg>';

// Se pregunta al cargar si el aparato tiene lector; si el diario está a la vista, se vuelve a pintar con la respuesta
huellaDisponible().then(d => { if (d && document.querySelector("#lista .diario")) ayudas?.repintar(); });

// Mientras el aparato pide la huella, su ventana puede ocultar un momento la app: eso no cuenta como «cambiar de app»
async function conLector(accion) {
  pidiendo = true; ocultaMientras = false;
  try { return await accion(); } catch (e) { return { ok: false, texto: "No se pudo usar la huella. Usa tu PIN." }; } finally { pidiendo = false; }
}

async function abrirConHuella() {
  if (pidiendo) return;
  errorPin = "";
  document.querySelector("[data-diario-huella-abrir]")?.setAttribute("disabled", "");
  const r = await conLector(usarHuella);
  if (r.ok) { abierto = true; errorPin = ""; } else errorPin = r.texto;
  ayudas?.repintar();
}

// En la app de Android, el diario bloqueado pide la huella solo (una vez por bloqueo y con la app a la vista).
// En el navegador se espera a que toques el botón: Safari y otros solo la piden después de un toque.
function pedirSola() {
  if (yaPedida || pidiendo || abierto || !conHuella() || !huellaNativa() || document.visibilityState !== "visible") return;
  if (!document.querySelector("[data-diario-huella-abrir]")) return;
  yaPedida = true;
  abrirConHuella();
}

// Intenta una acción de PIN; si el navegador no puede (sin cifrado disponible), lo dice en la pantalla
async function intentarPin(accion) {
  try { return await accion(); } catch (e) { errorPin = "Este navegador no pudo revisar el PIN."; return null; }
}

function pantallaBloqueo() {
  const huella = conHuella(), nombre = escapar(nombreHuella());
  return `<div class="diario">
    <header class="diario-cabecera"><div><p class="diario-kicker">Diario</p><h2>Diario bloqueado</h2></div></header>
    <section class="tarjeta">
      <p class="diario-resumen">${huella ? `Usa ${nombre}${nombre.includes(" o ") ? "," : ""} o escribe tu PIN` : "Escribe tu PIN"} para ver tus entradas. Es una protección de la pantalla: no cifra lo que hay en el aparato.</p>
      ${huella ? `<button type="button" class="boton diario-huella" data-diario-huella-abrir${pidiendo ? " disabled" : ""}>${iconoHuella}Abrir con ${nombre}</button>` : ""}
      <form id="diario-desbloquear" class="diario-form" autocomplete="off">
        <label class="campo">${huella ? "O escribe tu PIN" : "PIN"}<input id="diario-pin" type="password" inputmode="numeric" maxlength="8" required></label>
        <p class="diario-estado" role="alert">${escapar(errorPin)}</p>
        <button type="submit" class="boton${huella ? " suave" : ""}">Desbloquear</button>
      </form>
      <button type="button" class="boton-texto" data-diario-olvide>Olvidé mi PIN</button>
    </section>
  </div>`;
}

const formularioNuevoPin = () => `<form id="diario-nuevo-pin" class="diario-form" autocomplete="off">
  <label class="campo">PIN nuevo (de 4 a 8 números)<input id="diario-pin1" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" required></label>
  <label class="campo">Escríbelo otra vez<input id="diario-pin2" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" required></label>
  <p class="diario-estado" role="alert">${escapar(errorPin)}</p>
  <div class="fila-botones"><button type="button" class="boton suave" data-diario-cancelar>Cancelar</button><button type="submit" class="boton">Guardar PIN</button></div>
</form>`;

const formularioQuitarPin = () => `<form id="diario-quitar-pin" class="diario-form" autocomplete="off">
  <label class="campo">PIN actual<input id="diario-pin-actual" type="password" inputmode="numeric" maxlength="8" required></label>
  <p class="diario-estado" role="alert">${escapar(errorPin)}</p>
  <div class="fila-botones"><button type="button" class="boton suave" data-diario-cancelar>Cancelar</button><button type="submit" class="boton peligro-suave">Quitar PIN</button></div>
</form>`;

// Sección de protección al final del diario
function bloqueoHTML() {
  const lector = lectorConocido(), nombre = escapar(nombreHuella());
  if (!hayPin()) {
    return `<section class="tarjeta diario-proteccion">
      <h3>Protección</h3>
      <p class="diario-resumen">Pon un PIN para que el diario se pida antes de abrirse.${lector ? ` Después podrás abrirlo también con ${nombre}.` : ""} Se vuelve a pedir si recargas, si bloqueas o si cambias de app.</p>
      ${formulario === "crear" ? formularioNuevoPin() : '<button type="button" class="boton suave" data-diario-pin="crear">Poner PIN</button>'}
    </section>`;
  }
  const activa = huellaActiva();
  // Con la huella puesta se puede dejar de usar aunque el lector ya no esté; ponerla, solo si hay lector
  const botonHuella = activa ? `<button type="button" class="boton-texto" data-diario-huella="quitar">Dejar de usar ${nombre}</button>`
    : lector ? `<button type="button" class="boton suave" data-diario-huella="poner">${iconoHuella}Abrir también con ${nombre}</button>` : "";
  const nota = activa ? (huellaNativa() ? " Solo con las huellas (o la cara) registradas en este teléfono; su PIN o patrón no lo abren."
    : " Lo revisa tu aparato: según cómo lo tengas, con tu huella, tu cara o su PIN. Ucoral solo guarda un número para reconocerlo.") : "";
  return `<section class="tarjeta diario-proteccion">
    <h3>Protección</h3>
    <p class="diario-resumen">${activa ? `El diario tiene PIN y se abre con ${nombre}.${nota}` : "El diario tiene PIN."}</p>
    ${formulario === "quitar" ? formularioQuitarPin() : `<div class="fila-botones"><button type="button" class="boton suave" data-diario-bloquear>Bloquear ahora</button>${botonHuella}<button type="button" class="boton-texto peligro-texto" data-diario-pin="quitar">Quitar PIN</button></div>`}
    ${avisoProteccion ? `<p class="diario-nota-proteccion" role="status">${escapar(avisoProteccion)}</p>` : ""}
  </section>`;
}

// ---------- Diario ----------
function racha(mapa) {
  let c = conContenido(mapa.get(hoyClave())) ? hoyClave() : sumarDias(hoyClave(), -1);
  let dias = 0;
  while (conContenido(mapa.get(c))) { dias++; c = sumarDias(c, -1); }
  return dias;
}

function celdas(mapa) {
  const { a, m } = est.mes, hoy = hoyClave();
  // La semana empieza en lunes
  let html = '<span class="dia-vacio" aria-hidden="true"></span>'.repeat((new Date(a, m, 1).getDay() + 6) % 7);
  for (let d = 1; d <= new Date(a, m + 1, 0).getDate(); d++) {
    const clave = claveDe(new Date(a, m, d)), n = mapa.get(clave);
    const elegido = clave === est.dia, escrito = conContenido(n);
    const clases = ["dia", clave === hoy && "hoy", elegido && "elegido", escrito && "escrito"].filter(Boolean).join(" ");
    html += `<button type="button" class="${clases}" data-diario-dia="${clave}" aria-pressed="${elegido}" aria-label="${d} de ${MESES[m]}${escrito ? ", con entrada" : ""}"${clave > hoy ? " disabled" : ""}><span class="num">${d}</span>${n && n.animo ? `<span class="emoji-dia" aria-hidden="true">${ANIMOS[n.animo - 1].emoji}</span>` : ""}</button>`;
  }
  return html;
}

function grafica(mapa) {
  const { a, m } = est.mes, hoy = hoyClave();
  let html = "";
  for (let d = 1; d <= new Date(a, m + 1, 0).getDate(); d++) {
    const clave = claveDe(new Date(a, m, d)), n = mapa.get(clave);
    const animo = n && n.animo;
    const alto = clave > hoy ? 0 : animo ? animo * 20 : conContenido(n) ? 8 : 0;
    html += `<span class="barra" style="--alto:${alto}%" title="${d} de ${MESES[m]}${animo ? ": " + ANIMOS[animo - 1].nombre : ""}"></span>`;
  }
  return html;
}

function resumen(mapa) {
  const prefijo = `${est.mes.a}-${pad(est.mes.m + 1)}-`;
  const delMes = [...mapa.values()].filter(n => n.dia.startsWith(prefijo));
  const conAnimo = delMes.filter(n => n.animo);
  const escritos = delMes.filter(conContenido).length;
  const prom = conAnimo.reduce((s, n) => s + n.animo, 0) / (conAnimo.length || 1);
  const texto = conAnimo.length
    ? `Promedio del mes: <b>${ANIMOS[Math.round(prom) - 1].nombre}</b> · ${conAnimo.length} ${conAnimo.length === 1 ? "día" : "días"} con ánimo`
    : "Marca cómo estuvo tu día y aquí verás el promedio del mes.";
  return { escritos, texto };
}

function haceUnAno(mapa) {
  const { a, m, d } = partes(est.dia), clave = claveDe(new Date(a - 1, m, d)), n = mapa.get(clave);
  if (!conContenido(n)) return "";
  const texto = (n.cuerpo || "").trim();
  return `<section class="tarjeta diario-recuerdo"><h3>Hace un año escribiste…</h3>${texto ? `<p>${escapar(texto.length > 180 ? texto.slice(0, 180) + "…" : texto)}</p>` : ""}<p class="diario-pie">${fechaLarga(clave)}${n.animo ? ` · ${ANIMOS[n.animo - 1].emoji}` : ""}</p></section>`;
}

function editor(n) {
  const botones = ANIMOS.map((x, i) => `<button type="button" class="animo" data-diario-animo="${i + 1}" aria-pressed="${!!n && n.animo === i + 1}" aria-label="${x.nombre}" title="${x.nombre}"><span aria-hidden="true">${x.emoji}</span></button>`).join("");
  return `<section class="tarjeta diario-editor">
    <p class="diario-pregunta" id="diario-como">¿Cómo estuvo tu día?</p>
    <div class="animos" role="group" aria-labelledby="diario-como">${botones}</div>
    <div class="guia"><p class="guia-texto">${PREGUNTAS[est.pregunta % PREGUNTAS.length]}</p><button type="button" class="boton-texto" data-diario-otra>Otra pregunta</button></div>
    <label class="sr" for="diario-texto">Tu entrada de este día</label>
    <textarea id="diario-texto" class="diario-texto" rows="7" placeholder="Escribe lo que quieras. Solo lo lees tú.">${escapar(n ? n.cuerpo || "" : "")}</textarea>
    <p class="diario-estado" aria-live="polite">${conContenido(n) ? "Guardado" : ""}</p>
  </section>`;
}

// Pantalla completa del diario (la pinta pintarLista en app.js)
export function vistaDiario(notas) {
  if (hayPin() && !abierto) return pantallaBloqueo();
  const mapa = mapaDe(notas), hoy = hoyClave(), t = new Date(), { a, m } = est.mes;
  const { escritos, texto } = resumen(mapa), dias = racha(mapa);
  const sinMesSiguiente = a > t.getFullYear() || (a === t.getFullYear() && m >= t.getMonth());
  return `<div class="diario">
    <header class="diario-cabecera">
      <div><p class="diario-kicker">Diario</p><h2>${est.dia === hoy ? "Hoy" : fechaLarga(est.dia)}</h2></div>
      ${est.dia === hoy ? "" : '<button type="button" class="boton suave" data-diario-hoy>Ir a hoy</button>'}
    </header>
    ${haceUnAno(mapa)}
    ${editor(mapa.get(est.dia))}
    <section class="tarjeta">
      <div class="cal-cabecera">
        <button type="button" class="boton-texto" data-diario-mes="-1" aria-label="Mes anterior">‹</button>
        <h3>${mayuscula(MESES[m])} ${a}</h3>
        <button type="button" class="boton-texto" data-diario-mes="1" aria-label="Mes siguiente"${sinMesSiguiente ? " disabled" : ""}>›</button>
      </div>
      <div class="cal-semana" aria-hidden="true">${LETRAS.map(l => `<span>${l}</span>`).join("")}</div>
      <div class="cal-grid">${celdas(mapa)}</div>
      <p class="diario-racha">Racha: <b>${dias}</b> ${dias === 1 ? "día" : "días"} seguidos · ${escritos} ${escritos === 1 ? "entrada" : "entradas"} este mes</p>
    </section>
    <section class="tarjeta">
      <h3>Ánimo del mes</h3>
      <p class="diario-resumen">${texto}</p>
      <div class="diario-grafica" role="img" aria-label="Ánimo de cada día de ${MESES[m]}">${grafica(mapa)}</div>
    </section>
    ${bloqueoHTML()}
  </div>`;
}

// Guarda lo escrito en un día: si no existe, crea su entrada con un id fijo (un día = una entrada)
function guardarEntrada(clave, cambios) {
  const lista = ayudas.notas();
  const previa = buscar(clave);
  const base = previa || nuevaNota("diario", { id: `diario-${clave}`, dia: clave, animo: null });
  const n = { ...base, ...cambios, editada: Date.now() };
  if (!previa && !conContenido(n)) return Promise.resolve(null); // no crees entradas vacías
  const i = lista.findIndex(x => x.id === n.id);
  if (i >= 0) lista[i] = n; else lista.push(n);
  return Promise.resolve(ayudas.guardar(n)).then(() => n);
}

// Pasa a guardar el texto pendiente (al pausar, al cambiar de día o de mes, o al tocar un ánimo)
async function vaciar() {
  clearTimeout(temporizador);
  if (!pendiente || !ayudas) return;
  const { clave, cuerpo } = pendiente;
  pendiente = null;
  const n = await guardarEntrada(clave, { cuerpo });
  const caja = document.getElementById("lista");
  if (!n || !caja) return;
  if (est.dia === clave) { const marca = caja.querySelector(".diario-estado"); if (marca) marca.textContent = "Guardado"; }
  caja.querySelector(`[data-diario-dia="${clave}"]`)?.classList.toggle("escrito", conContenido(n));
}

async function irA(clave) {
  await vaciar();
  const p = partes(clave);
  est.dia = clave;
  est.mes = { a: p.a, m: p.m };
  ayudas.repintar();
}

// Conecta los botones y el texto de la pantalla recién pintada
export function enlazarDiario(caja, { notas, guardar, repintar }) {
  ayudas = { notas, guardar, repintar };

  // PIN: desbloquear, bloquear, poner, cambiar y quitar
  caja.querySelector("#diario-desbloquear")?.addEventListener("submit", async e => {
    e.preventDefault();
    const ok = await intentarPin(() => pinCorrecto(caja.querySelector("#diario-pin").value));
    if (ok) { abierto = true; errorPin = ""; } else if (ok === false) errorPin = "Ese PIN no es el correcto.";
    repintar();
  });
  caja.querySelector("[data-diario-olvide]")?.addEventListener("click", () => {
    if (!window.confirm("¿Quitar el PIN? Tus entradas no se borran; el diario dejará de pedirlo.")) return;
    quitarPin();
    abierto = true; errorPin = "";
    repintar();
  });
  caja.querySelector("[data-diario-bloquear]")?.addEventListener("click", async () => {
    await vaciar();
    abierto = false; errorPin = ""; avisoProteccion = "";
    yaPedida = true;   // lo bloqueaste tú: no se pide la huella en ese mismo momento
    repintar();
  });
  // Huella: abrir con ella, ponerla y dejar de usarla
  caja.querySelector("[data-diario-huella-abrir]")?.addEventListener("click", abrirConHuella);
  caja.querySelectorAll("[data-diario-huella]").forEach(b => b.addEventListener("click", async () => {
    if (b.dataset.diarioHuella === "quitar") {
      quitarHuella();
      avisoProteccion = "Listo: el diario ya solo se abre con tu PIN.";
      return repintar();
    }
    if (pidiendo) return;
    b.disabled = true;
    const r = await conLector(activarHuella);
    avisoProteccion = r.ok ? `Listo: la próxima vez ábrelo con ${nombreHuella()}.` : r.texto;
    // Si saliste de la app mientras la pedía (y no se puso), el diario se cierra como siempre al cambiar de app
    if (!r.ok && ocultaMientras && hayPin()) { abierto = false; errorPin = ""; avisoProteccion = ""; }
    repintar();
  }));
  caja.querySelectorAll("[data-diario-pin]").forEach(b => b.addEventListener("click", () => {
    formulario = b.dataset.diarioPin; errorPin = "";
    repintar();
  }));
  caja.querySelector("[data-diario-cancelar]")?.addEventListener("click", () => {
    formulario = null; errorPin = "";
    repintar();
  });
  caja.querySelector("#diario-nuevo-pin")?.addEventListener("submit", async e => {
    e.preventDefault();
    const uno = caja.querySelector("#diario-pin1").value, dos = caja.querySelector("#diario-pin2").value;
    if (uno !== dos) { errorPin = "Los dos PIN no coinciden."; return repintar(); }
    const ok = await intentarPin(() => ponerPin(uno).then(() => true));
    // Lo acabas de poner: el diario sigue abierto (y ahí mismo puedes sumar la huella)
    if (ok) { formulario = null; errorPin = ""; abierto = true; avisoProteccion = "Listo: el diario pedirá tu PIN al recargar, al bloquearlo o al cambiar de app."; }
    repintar();
  });
  caja.querySelector("#diario-quitar-pin")?.addEventListener("submit", async e => {
    e.preventDefault();
    const ok = await intentarPin(() => pinCorrecto(caja.querySelector("#diario-pin-actual").value));
    if (ok) { quitarPin(); formulario = null; errorPin = ""; }
    else if (ok === false) errorPin = "Ese PIN no es el correcto.";
    repintar();
  });

  caja.querySelectorAll("[data-diario-animo]").forEach(b => b.addEventListener("click", async () => {
    await vaciar();
    const valor = Number(b.dataset.diarioAnimo), n = buscar(est.dia);
    await guardarEntrada(est.dia, { animo: n && n.animo === valor ? null : valor }); // tocar otra vez lo quita
    repintar();
  }));
  caja.querySelectorAll("[data-diario-dia]").forEach(b => b.addEventListener("click", () => irA(b.dataset.diarioDia)));
  caja.querySelector("[data-diario-hoy]")?.addEventListener("click", () => irA(hoyClave()));
  caja.querySelectorAll("[data-diario-mes]").forEach(b => b.addEventListener("click", async () => {
    await vaciar();
    const nuevo = new Date(est.mes.a, est.mes.m + Number(b.dataset.diarioMes), 1);
    est.mes = { a: nuevo.getFullYear(), m: nuevo.getMonth() };
    repintar();
  }));
  caja.querySelector("[data-diario-otra]")?.addEventListener("click", () => {
    est.pregunta++;
    caja.querySelector(".guia-texto").textContent = PREGUNTAS[est.pregunta % PREGUNTAS.length];
  });
  const area = caja.querySelector("#diario-texto");
  area?.addEventListener("input", () => {
    pendiente = { clave: est.dia, cuerpo: area.value };
    const marca = caja.querySelector(".diario-estado");
    if (marca) marca.textContent = "Guardando…";
    clearTimeout(temporizador);
    temporizador = setTimeout(vaciar, 700);
  });
  // Diario bloqueado a la vista: en la app de Android se pide la huella sola
  pedirSola();
}

// Al ocultar la app, el diario vuelve a pedir el PIN (o la huella).
// Mientras el aparato pide la huella no se toca nada: su ventana puede ocultar un momento la app.
document.addEventListener("visibilitychange", () => {
  if (pidiendo) { if (document.hidden) ocultaMientras = true; return; }
  if (document.hidden) {
    yaPedida = false;
    if (abierto && hayPin()) {
      abierto = false; errorPin = ""; avisoProteccion = "";
      ayudas?.repintar();
    }
  } else pedirSola();
});
