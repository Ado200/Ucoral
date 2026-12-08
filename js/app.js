// Ucoral · la app: lista, filtros, búsqueda, editor, materias, papelera, ajustes y copia de seguridad.
import { Almacen } from "./almacen.js";
import { iniciarCuenta, cambio as cambioNube, cargarBajas, guardarBajas } from "./cuenta.js";
import {
  TIPOS, COLORES, nuevaNota, nuevaMateria, normalizar, limpiarEtiqueta, estaVacia, coincide, resaltar, escapar,
  fechaCorta, ordenar, nuevoId, DIAS_PAPELERA
} from "./datos.js";

export const VERSION = "2.0.0";
const $ = id => document.getElementById(id);
const icono = (id, clase = "ic") => `<svg class="${clase}" aria-hidden="true"><use href="#${id}"/></svg>`;

const estado = {
  notas: [],                 // todos los apuntes, incluso los de la papelera
  materias: new Map(),       // id → materia
  vista: "todo",             // todo · pendientes · idea · papelera
  materia: null,             // id de la materia elegida
  etiqueta: null,            // etiqueta elegida
  consulta: "",
  bajas: {}                  // id → fecha de lo borrado para siempre (para que otro aparato no lo reviva)
};

// ---------- Guardado ----------
const guardarNota = n => Almacen.guardar("notas", n).then(cambioNube).catch(errorDeGuardado);
const guardarMateria = m => Almacen.guardar("materias", m).then(cambioNube).catch(errorDeGuardado);

// Borrar para siempre deja una «baja» para que la nube y tus otros aparatos también lo borren
async function borrarDeVerdad(almacen, ids) {
  ids = [].concat(ids);
  if (!ids.length) return;
  const ahora = Date.now();
  ids.forEach(id => { estado.bajas[id] = ahora; });
  await Almacen.borrarVarias(almacen, ids).catch(errorDeGuardado);
  await guardarBajas(estado.bajas).catch(errorDeGuardado);
  cambioNube();
}
function errorDeGuardado(e) {
  console.error(e);
  avisar("No se pudo guardar. Revisa que tu navegador tenga espacio libre.");
}

async function cargar() {
  const [notas, materias] = await Promise.all([Almacen.todas("notas"), Almacen.todas("materias")]);
  estado.notas = notas.map(normalizar);
  estado.materias = new Map(materias.map(m => [m.id, { ...m, editada: m.editada || m.creada || 0 }]));
  estado.bajas = await cargarBajas();
  // La papelera se vacía sola después de 30 días
  const limite = Date.now() - DIAS_PAPELERA * 864e5;
  const viejas = estado.notas.filter(n => n.borrada && n.borrada < limite).map(n => n.id);
  estado.notas = estado.notas.filter(n => !viejas.includes(n.id));
  await borrarDeVerdad("notas", viejas);
}

const materiasOrdenadas = () => [...estado.materias.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
const colorDe = idMateria => { const m = estado.materias.get(idMateria); return m ? `var(--m-${m.color})` : ""; };

// ---------- Filtros ----------
function visibles() {
  const papelera = estado.vista === "papelera";
  return estado.notas.filter(n => {
    if (papelera ? !n.borrada : n.borrada) return false;
    if (!papelera && estado.vista !== "todo" && n.tipo !== estado.vista) return false;
    if (estado.materia && n.materia !== estado.materia) return false;
    if (estado.etiqueta && !n.etiquetas.includes(estado.etiqueta)) return false;
    return coincide(n, estado.consulta, estado.materias);
  }).sort(papelera ? (a, b) => b.borrada - a.borrada : ordenar);
}

function pintarFiltros() {
  const vivas = estado.notas.filter(n => !n.borrada);
  const enPapelera = estado.notas.length - vivas.length;
  const cuenta = f => vivas.filter(f).length;
  const chip = (attrs, contenido, actual, clase = "") => `<button type="button" class="chip${clase}" ${attrs} aria-current="${actual}">${contenido}</button>`;
  const vistas = [
    ["todo", "i-todo", "Todo", vivas.length],
    ["pendientes", "i-pendientes", "Pendientes", cuenta(n => n.tipo === "pendientes")],
    ["idea", "i-idea", "Ideas", cuenta(n => n.tipo === "idea")]
  ];
  let html = "<h2>Ver</h2>" + vistas.map(([v, ic, nombre, c]) =>
    chip(`data-vista="${v}"`, `${icono(ic)}${nombre}<span class="cuenta">${c}</span>`, estado.vista === v && !estado.materia)).join("");
  html += '<span class="separador" aria-hidden="true"></span><h2>Materias</h2>';
  html += materiasOrdenadas().map(m =>
    chip(`data-materia="${m.id}"`, `<span class="punto" style="--c:var(--m-${m.color})"></span>${escapar(m.nombre)}<span class="cuenta">${cuenta(n => n.materia === m.id)}</span>`,
      estado.materia === m.id)).join("");
  html += `<button type="button" class="chip agregar" data-accion="nueva-materia">${icono("i-mas")}Materia</button>`;
  const etiquetas = contarEtiquetas(vivas);
  if (etiquetas.length) {
    html += '<span class="separador solo-compu" aria-hidden="true"></span><h2 class="solo-compu">Etiquetas</h2>';
    html += etiquetas.slice(0, 12).map(([e, c]) => chip(`data-etiqueta="${escapar(e)}"`, `#${escapar(e)}<span class="cuenta">${c}</span>`, estado.etiqueta === e, " solo-compu")).join("");
  }
  html += '<span class="separador" aria-hidden="true"></span>';
  html += chip('data-vista="papelera"', `${icono("i-papelera")}Papelera${enPapelera ? `<span class="cuenta">${enPapelera}</span>` : ""}`, estado.vista === "papelera");
  $("filtros").innerHTML = html;
}

function contarEtiquetas(notas) {
  const c = new Map();
  notas.forEach(n => n.etiquetas.forEach(e => c.set(e, (c.get(e) || 0) + 1)));
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
}

function pintarFiltroActivo() {
  const partes = [];
  if (estado.materia && estado.materias.has(estado.materia)) {
    partes.push(`<button type="button" class="boton-texto" data-accion="editar-materia" data-id="${estado.materia}">${icono("i-editar")}<span class="sr">Editar materia</span></button>`);
  }
  if (estado.etiqueta) partes.push(`<button type="button" class="chip" data-quitar="etiqueta" aria-label="Quitar filtro #${escapar(estado.etiqueta)}">#${escapar(estado.etiqueta)} ${icono("i-cerrar")}</button>`);
  if (estado.consulta.trim()) partes.push(`<span>Resultados para «${escapar(estado.consulta.trim())}»</span>`);
  const caja = $("filtroActivo");
  caja.hidden = !partes.length;
  caja.innerHTML = partes.join("");
}

// ---------- Lista ----------
function tarjeta(n) {
  const t = TIPOS[n.tipo] || TIPOS.apunte;
  const m = estado.materias.get(n.materia);
  const q = estado.consulta;
  const papelera = !!n.borrada;
  const titulo = n.titulo.trim() || (n.tipo === "idea" ? "" : t.nombre + " sin título");
  let cuerpo = "";
  if (t.lista) {
    const items = n.items.filter(i => i.texto.trim());
    const hechos = items.filter(i => i.hecho).length;
    const muestra = items.slice(0, 5);
    cuerpo = `<ul class="mini-lista">${muestra.map(i => `<li><label><input type="checkbox" data-item="${i.id}" ${i.hecho ? "checked" : ""} ${papelera ? "disabled" : ""}><span class="${i.hecho ? "hecho" : ""}">${resaltar(i.texto, q)}</span></label></li>`).join("")}</ul>`;
    if (items.length > muestra.length) cuerpo += `<p class="mas-items">y ${items.length - muestra.length} más</p>`;
    if (items.length) cuerpo += `<div class="progreso"><span class="barrita"><i style="width:${Math.round(hechos / items.length * 100)}%"></i></span><span>${hechos} de ${items.length}</span></div>`;
  } else if (n.cuerpo.trim()) {
    cuerpo = `<p class="extracto">${resaltar(n.cuerpo.trim().slice(0, 600), q)}</p>`;
  }
  const cabeza = `<div class="tarjeta-cabeza">${icono(t.icono)}${m ? `<span class="materia"><span class="punto" style="--c:var(--m-${m.color})"></span>${resaltar(m.nombre, q)}</span>` : `<span>${t.nombre}</span>`}${n.fijada && !papelera ? `<span class="fijada" title="Fijada">${icono("i-fijar")}<span class="sr">Fijada</span></span>` : ""}</div>`;
  const etiquetas = n.etiquetas.length ? `<div class="etiquetas">${n.etiquetas.map(e => `<button type="button" class="etiqueta" data-etiqueta="${escapar(e)}">#${resaltar(e, q)}</button>`).join("")}</div>` : "";
  const abrir = papelera
    ? `<h3>${resaltar(titulo || "Idea", q)}</h3>`
    : `<h3><button type="button" class="tarjeta-abrir" data-abrir="${n.id}">${titulo ? resaltar(titulo, q) : `<span class="sr">Abrir idea</span>`}</button></h3>`;
  const pie = papelera
    ? `<div class="tarjeta-pie">En la papelera desde ${fechaCorta(n.borrada)}</div><div class="tarjeta-acciones"><button type="button" class="boton suave" data-restaurar="${n.id}">${icono("i-restaurar")}Restaurar</button><button type="button" class="boton peligro-suave" data-eliminar="${n.id}">Borrar para siempre</button></div>`
    : `<div class="tarjeta-pie">${fechaCorta(n.editada)}</div>`;
  return `<article class="tarjeta ${n.tipo}" data-id="${n.id}" style="${m ? `--c:var(--m-${m.color})` : ""}">${cabeza}${abrir}${cuerpo}${etiquetas}${pie}</article>`;
}

function vacio() {
  const hayAlgo = estado.notas.some(n => !n.borrada);
  const dibujo = `<img class="dibujo" src="iconos/ucoral.svg" alt="">`;
  if (estado.vista === "papelera") return `<div class="vacio">${dibujo}<h2>La papelera está vacía</h2><p>Lo que mandes aquí se borra solo después de ${DIAS_PAPELERA} días.</p></div>`;
  if (estado.consulta.trim()) return `<div class="vacio"><h2>No encontré nada</h2><p>Prueba con otra palabra. Busco en títulos, textos, pendientes, materias y etiquetas, sin importar acentos.</p></div>`;
  if (!hayAlgo) return `<div class="vacio">${dibujo}<h2>Bienvenido a Ucoral</h2><p>Aquí van tus apuntes, pendientes e ideas de la uni. Empieza creando tus materias y tu primer apunte.</p><div class="fila-botones"><button type="button" class="boton suave" data-accion="nueva-materia">${icono("i-materia")}Agregar materia</button><button type="button" class="boton" data-nuevo="apunte">${icono("i-apunte")}Primer apunte</button></div></div>`;
  const m = estado.materias.get(estado.materia);
  if (m) return `<div class="vacio"><h2>${escapar(m.nombre)} está vacía</h2><p>Los apuntes que crees aquí quedan en esta materia.</p><div class="fila-botones"><button type="button" class="boton" data-nuevo="apunte">${icono("i-apunte")}Nuevo apunte</button></div></div>`;
  const nombres = { pendientes: "pendientes", idea: "ideas" };
  return `<div class="vacio"><h2>Aún no hay ${nombres[estado.vista] || "nada aquí"}</h2><p>Toca + para crear.</p></div>`;
}

function pintarLista() {
  const notas = visibles();
  const caja = $("lista");
  if (!notas.length) { caja.innerHTML = vacio(); return; }
  const fijadas = estado.vista === "papelera" ? [] : notas.filter(n => n.fijada);
  const otras = notas.filter(n => !fijadas.includes(n));
  let html = "";
  if (fijadas.length) html += `<h2 class="seccion-titulo">Fijadas</h2><div class="rejilla">${fijadas.map(tarjeta).join("")}</div>`;
  if (otras.length) {
    if (fijadas.length) html += `<h2 class="seccion-titulo">Lo demás</h2>`;
    html += `<div class="rejilla">${otras.map(tarjeta).join("")}</div>`;
  }
  if (estado.vista === "papelera" && notas.length) html = `<div class="fila-botones" style="margin-bottom:14px"><button type="button" class="boton peligro-suave" data-accion="vaciar">${icono("i-papelera")}Vaciar papelera</button></div>` + html;
  caja.innerHTML = html;
}

function pintar() {
  pintarFiltros();
  pintarFiltroActivo();
  pintarLista();
}

// ---------- Crear ----------
function crear(tipo, extra = {}) {
  const n = nuevaNota(tipo, { materia: estado.materia, etiquetas: estado.etiqueta ? [estado.etiqueta] : [], ...extra });
  estado.notas.push(n);
  return n;
}

function alternarMenu(abrir) {
  const menu = $("menuNuevo"), fab = $("fab");
  abrir = abrir ?? menu.hidden;
  menu.hidden = !abrir;
  fab.setAttribute("aria-expanded", String(abrir));
  if (abrir) menu.querySelector("button").focus();
}

// ---------- Editor ----------
let actual = null, esNueva = false, temporizador = null;

function abrirEditor(n, nueva = false) {
  actual = n; esNueva = nueva;
  const t = TIPOS[n.tipo] || TIPOS.apunte;
  $("edTipo").innerHTML = icono(t.icono) + t.nombre;
  $("edTitulo").value = n.titulo;
  $("edTitulo").placeholder = n.tipo === "idea" ? "Título (opcional)" : "Título";
  $("edTexto").value = n.cuerpo;
  $("edTexto").placeholder = t.vacio;
  $("edTexto").hidden = !t.texto;
  $("edItems").hidden = $("edAgregarItem").hidden = !t.lista;
  $("edFijar").setAttribute("aria-pressed", String(n.fijada));
  $("edFijar").setAttribute("aria-label", n.fijada ? "Quitar de fijadas" : "Fijar arriba");
  $("edEstado").textContent = "";
  pintarSelectMateria();
  pintarEtiquetasEditor();
  pintarItemsEditor();
  pintarFechaEditor();
  $("editor").showModal();
  const foco = nueva ? (n.tipo === "pendientes" ? $("edTitulo") : (n.tipo === "idea" ? $("edTexto") : $("edTitulo"))) : null;
  if (foco) foco.focus(); else $("edCerrar").focus();
}

function pintarFechaEditor() {
  $("edFecha").textContent = actual ? "Creado " + fechaCorta(actual.creada) + " · editado " + fechaCorta(actual.editada) : "";
}

function pintarSelectMateria() {
  const sel = $("edMateria");
  sel.innerHTML = `<option value="">Sin materia</option>` +
    materiasOrdenadas().map(m => `<option value="${m.id}">${escapar(m.nombre)}</option>`).join("") +
    `<option value="__nueva">+ Nueva materia…</option>`;
  sel.value = actual.materia && estado.materias.has(actual.materia) ? actual.materia : "";
}

function pintarEtiquetasEditor() {
  const caja = $("edEtiquetas"), entrada = $("edEtiqueta");
  caja.querySelectorAll(".etiqueta").forEach(e => e.remove());
  actual.etiquetas.forEach(e => {
    const s = document.createElement("span");
    s.className = "etiqueta";
    s.innerHTML = `#${escapar(e)}<button type="button" data-quitar-etiqueta="${escapar(e)}" aria-label="Quitar etiqueta ${escapar(e)}">${icono("i-cerrar")}</button>`;
    caja.insertBefore(s, entrada);
  });
}

function pintarItemsEditor(enfocar) {
  const ul = $("edItems");
  ul.innerHTML = actual.items.map((i, k) => `<li data-item="${i.id}">
      <input type="checkbox" ${i.hecho ? "checked" : ""} aria-label="Hecho">
      <input type="text" value="${escapar(i.texto)}" placeholder="Pendiente ${k + 1}" aria-label="Pendiente ${k + 1}" class="${i.hecho ? "hecho" : ""}" maxlength="300" enterkeyhint="next">
      <button type="button" class="icono" data-quitar-item aria-label="Quitar pendiente">${icono("i-cerrar")}</button>
    </li>`).join("");
  if (enfocar) {
    const campo = ul.querySelector(`li[data-item="${enfocar.id}"] input[type="text"]`);
    if (campo) { campo.focus(); const p = enfocar.alFinal ? campo.value.length : 0; campo.setSelectionRange(p, p); }
  }
}

function cambio() {
  actual.editada = Date.now();
  $("edEstado").textContent = "Guardando…";
  clearTimeout(temporizador);
  temporizador = setTimeout(guardarActual, 350);
}

async function guardarActual() {
  clearTimeout(temporizador);
  if (!actual) return;
  if (estaVacia(actual) && esNueva) { $("edEstado").textContent = ""; return; }
  await guardarNota(actual);
  $("edEstado").textContent = "Guardado";
  pintarFechaEditor();
}

async function cerrarEditor() {
  if (!actual) return;
  const n = actual;
  clearTimeout(temporizador);
  n.items = n.items.filter((i, k, todos) => i.texto.trim() || todos.length === 1);
  actual = null;
  if ($("editor").open) $("editor").close();
  const vacia = estaVacia(n);
  // Un apunte vacío no se guarda
  if (vacia) estado.notas = estado.notas.filter(x => x !== n);
  pintar();
  if (vacia) {
    if (!esNueva) avisar("El apunte estaba vacío y se quitó.");
    await borrarDeVerdad("notas", n.id);
  } else await guardarNota(n);
}

function agregarItem(despuesDe) {
  const item = { id: nuevoId(), texto: "", hecho: false };
  const k = despuesDe ? actual.items.findIndex(i => i.id === despuesDe) + 1 : actual.items.length;
  actual.items.splice(k, 0, item);
  pintarItemsEditor({ id: item.id });
  cambio();
}

function agregarEtiquetas(texto) {
  const nuevas = String(texto).split(/,+/).map(limpiarEtiqueta).filter(Boolean);
  let cambio_ = false;
  for (const e of nuevas) if (!actual.etiquetas.includes(e)) { actual.etiquetas.push(e); cambio_ = true; }
  $("edEtiqueta").value = "";
  if (cambio_) { pintarEtiquetasEditor(); cambio(); }
}

// ---------- Papelera ----------
function aPapelera(n) {
  n.borrada = Date.now();
  pintar();
  guardarNota(n);
  avisar("Se fue a la papelera.", "Deshacer", () => { n.borrada = null; pintar(); guardarNota(n); });
}

function restaurar(n) {
  n.borrada = null;
  pintar();
  guardarNota(n);
  avisar("Lo regresé a tus apuntes.");
}

async function eliminar(n) {
  const ok = await confirmar("¿Borrar para siempre?", `«${n.titulo.trim() || TIPOS[n.tipo].nombre}» se borrará y no se podrá recuperar.`, "Borrar para siempre");
  if (!ok) return;
  estado.notas = estado.notas.filter(x => x !== n);
  pintar();
  await borrarDeVerdad("notas", n.id);
}

async function vaciarPapelera() {
  const enPapelera = estado.notas.filter(n => n.borrada);
  const ok = await confirmar("¿Vaciar la papelera?", `Se borrarán para siempre ${enPapelera.length === 1 ? "1 apunte" : enPapelera.length + " apuntes"}. No se puede deshacer.`, "Vaciar papelera");
  if (!ok) return;
  estado.notas = estado.notas.filter(n => !n.borrada);
  pintar();
  await borrarDeVerdad("notas", enPapelera.map(n => n.id));
}

// ---------- Materias ----------
let materiaEditando = null, alGuardarMateria = null;

function abrirMateria(m = null, alGuardar = null) {
  materiaEditando = m; alGuardarMateria = alGuardar;
  $("dmTitulo").textContent = m ? "Editar materia" : "Nueva materia";
  $("dmNombre").value = m ? m.nombre : "";
  $("dmBorrar").hidden = !m;
  const usado = new Set([...estado.materias.values()].map(x => x.color));
  const elegido = m ? m.color : (COLORES.find(c => !usado.has(c.id)) || COLORES[0]).id;
  $("dmColores").innerHTML = COLORES.map(c => `<label class="color"><input type="radio" name="color" value="${c.id}" ${c.id === elegido ? "checked" : ""}><span><span class="punto" style="--c:var(--m-${c.id})"></span>${c.nombre}</span></label>`).join("");
  $("dlgMateria").showModal();
  $("dmNombre").focus();
}

async function guardarMateriaDesdeDialogo() {
  const nombre = $("dmNombre").value.trim();
  if (!nombre) return;
  const color = ($("dmColores").querySelector("input:checked") || {}).value || "coral";
  let m = materiaEditando;
  if (m) { m.nombre = nombre.slice(0, 60); m.color = color; m.editada = Date.now(); }
  else { m = nuevaMateria(nombre, color); estado.materias.set(m.id, m); }
  const despues = alGuardarMateria;
  materiaEditando = alGuardarMateria = null;
  if (despues) despues(m); else { estado.materia = m.id; estado.vista = "todo"; pintar(); }
  await guardarMateria(m);
}

async function borrarMateria(m) {
  const cuantas = estado.notas.filter(n => n.materia === m.id).length;
  const ok = await confirmar(`¿Borrar «${m.nombre}»?`, cuantas
    ? `Tus ${cuantas === 1 ? "apunte" : cuantas + " apuntes"} de esta materia no se borran: quedan sin materia.`
    : "La materia no tiene apuntes.", "Borrar materia");
  if (!ok) return false;
  estado.materias.delete(m.id);
  const sueltas = estado.notas.filter(n => n.materia === m.id);
  const ahora = Date.now();
  sueltas.forEach(n => { n.materia = null; n.editada = ahora; });
  if (sueltas.length) await Almacen.guardarVarias("notas", sueltas);
  await borrarDeVerdad("materias", m.id);
  if (estado.materia === m.id) estado.materia = null;
  pintar();
  return true;
}

// ---------- Ventanas de confirmar y avisos ----------
function confirmar(titulo, texto, boton) {
  const d = $("dlgConfirmar");
  $("dcTitulo").textContent = titulo;
  $("dcTexto").textContent = texto;
  $("dcSi").textContent = boton;
  d.returnValue = "";
  d.showModal();
  return new Promise(resolver => d.addEventListener("close", () => resolver(d.returnValue === "si"), { once: true }));
}

let avisoTiempo = null;
function avisar(texto, accion, alTocar) {
  const caja = $("aviso"), b = $("avisoAccion");
  $("avisoTexto").textContent = texto;
  b.hidden = !accion;
  b.textContent = accion || "";
  b.onclick = alTocar ? () => { caja.hidden = true; alTocar(); } : null;
  caja.hidden = false;
  clearTimeout(avisoTiempo);
  avisoTiempo = setTimeout(() => { caja.hidden = true; }, accion ? 6000 : 3500);
}

// ---------- Ajustes, tema y copia de seguridad ----------
function aplicarTema(t) {
  if (t === "claro" || t === "oscuro") document.documentElement.dataset.tema = t;
  else delete document.documentElement.dataset.tema;
  try { localStorage.setItem("ucoral.tema", t); } catch (e) { /* sin espacio */ }
}

function exportar() {
  const copia = { app: "ucoral", version: 1, fecha: new Date().toISOString(), materias: [...estado.materias.values()], notas: estado.notas };
  const blob = new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "ucoral-copia-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  avisar("Copia descargada.");
}

async function importar(archivo) {
  let datos;
  try { datos = JSON.parse(await archivo.text()); } catch (e) { avisar("Ese archivo no es una copia de Ucoral."); return; }
  if (!datos || datos.app !== "ucoral" || !Array.isArray(datos.notas)) { avisar("Ese archivo no es una copia de Ucoral."); return; }
  let nuevas = 0, actualizadas = 0;
  for (const m of datos.materias || []) {
    if (!m || !m.id || !m.nombre) continue;
    if (!estado.materias.has(m.id)) { const limpia = { id: m.id, nombre: String(m.nombre).slice(0, 60), color: COLORES.some(c => c.id === m.color) ? m.color : "roca", creada: m.creada || Date.now(), editada: m.editada || m.creada || Date.now() }; estado.materias.set(limpia.id, limpia); await guardarMateria(limpia); }
  }
  const porId = new Map(estado.notas.map(n => [n.id, n]));
  const aGuardar = [];
  for (const crudo of datos.notas) {
    if (!crudo || !crudo.id) continue;
    const n = normalizar(crudo);
    const ya = porId.get(n.id);
    if (!ya) { estado.notas.push(n); aGuardar.push(n); nuevas++; }
    else if (n.editada > ya.editada) { Object.assign(ya, n); aGuardar.push(ya); actualizadas++; }
  }
  if (aGuardar.length) { await Almacen.guardarVarias("notas", aGuardar); cambioNube(); }
  pintar();
  avisar(nuevas || actualizadas ? `Listo: ${nuevas} nuevos y ${actualizadas} actualizados.` : "Ya tenías todo lo de esa copia.");
}

// ---------- Eventos ----------
function conectar() {
  // Filtros
  $("filtros").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.accion === "nueva-materia") return abrirMateria();
    if (b.dataset.vista) { estado.vista = b.dataset.vista; estado.materia = null; }
    else if (b.dataset.materia) { estado.materia = estado.materia === b.dataset.materia ? null : b.dataset.materia; if (estado.vista === "papelera") estado.vista = "todo"; }
    else if (b.dataset.etiqueta) { estado.etiqueta = estado.etiqueta === b.dataset.etiqueta ? null : b.dataset.etiqueta; if (estado.vista === "papelera") estado.vista = "todo"; }
    pintar();
  });

  $("filtroActivo").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.quitar === "etiqueta") { estado.etiqueta = null; pintar(); }
    if (b.dataset.accion === "editar-materia") abrirMateria(estado.materias.get(b.dataset.id));
  });

  // Lista
  $("lista").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    const porId = id => estado.notas.find(n => n.id === id);
    if (b.dataset.abrir) return abrirEditor(porId(b.dataset.abrir));
    if (b.dataset.etiqueta) { estado.etiqueta = b.dataset.etiqueta; if (estado.vista === "papelera") estado.vista = "todo"; pintar(); return; }
    if (b.dataset.restaurar) return restaurar(porId(b.dataset.restaurar));
    if (b.dataset.eliminar) return eliminar(porId(b.dataset.eliminar));
    if (b.dataset.accion === "vaciar") return vaciarPapelera();
    if (b.dataset.accion === "nueva-materia") return abrirMateria();
    if (b.dataset.nuevo) return abrirEditor(crear(b.dataset.nuevo), true);
  });
  $("lista").addEventListener("change", e => {
    const c = e.target.closest("input[data-item]");
    if (!c) return;
    const n = estado.notas.find(x => x.id === c.closest(".tarjeta").dataset.id);
    const i = n && n.items.find(x => x.id === c.dataset.item);
    if (!i) return;
    i.hecho = c.checked;
    n.editada = Date.now();
    guardarNota(n);
    pintar();
  });

  // Búsqueda
  let tBusca = null;
  $("buscar").addEventListener("input", e => {
    clearTimeout(tBusca);
    tBusca = setTimeout(() => { estado.consulta = e.target.value; pintarFiltroActivo(); pintarLista(); }, 80);
  });

  // Idea rápida
  $("rapida").addEventListener("submit", async e => {
    e.preventDefault();
    const texto = $("rapidaTexto").value.trim();
    if (!texto) return;
    const n = crear("idea", { cuerpo: texto });
    $("rapidaTexto").value = "";
    if (estado.vista === "papelera" || estado.vista === "pendientes") estado.vista = "todo";
    pintar();
    avisar("Idea guardada.");
    await guardarNota(n);
  });

  // Crear
  $("fab").addEventListener("click", () => alternarMenu());
  $("menuNuevo").addEventListener("click", e => {
    const b = e.target.closest("[data-nuevo]");
    if (!b) return;
    alternarMenu(false);
    abrirEditor(crear(b.dataset.nuevo), true);
  });
  document.addEventListener("click", e => {
    if (!$("menuNuevo").hidden && !e.target.closest(".fab-zona")) alternarMenu(false);
  });

  // Editor
  $("edCerrar").addEventListener("click", cerrarEditor);
  $("editor").addEventListener("cancel", e => { e.preventDefault(); cerrarEditor(); });
  $("editor").addEventListener("click", e => { if (e.target === $("editor")) cerrarEditor(); });
  $("edTitulo").addEventListener("input", e => { actual.titulo = e.target.value; cambio(); });
  $("edTitulo").addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (actual.tipo === "pendientes") { const primero = $("edItems").querySelector('input[type="text"]'); primero ? primero.focus() : agregarItem(); }
    else $("edTexto").focus();
  });
  $("edTexto").addEventListener("input", e => { actual.cuerpo = e.target.value; cambio(); });
  $("edFijar").addEventListener("click", () => {
    actual.fijada = !actual.fijada;
    $("edFijar").setAttribute("aria-pressed", String(actual.fijada));
    $("edFijar").setAttribute("aria-label", actual.fijada ? "Quitar de fijadas" : "Fijar arriba");
    cambio();
  });
  $("edBorrar").addEventListener("click", async () => {
    const n = actual;
    clearTimeout(temporizador);
    actual = null;
    $("editor").close();
    if (estaVacia(n)) { estado.notas = estado.notas.filter(x => x !== n); pintar(); await borrarDeVerdad("notas", n.id); return; }
    aPapelera(n);
  });
  $("edMateria").addEventListener("change", e => {
    if (e.target.value === "__nueva") {
      e.target.value = actual.materia || "";
      abrirMateria(null, m => { actual.materia = m.id; pintarSelectMateria(); cambio(); pintarFiltros(); });
      return;
    }
    actual.materia = e.target.value || null;
    cambio();
  });
  $("edEtiqueta").addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); agregarEtiquetas(e.target.value); }
    else if (e.key === "Backspace" && !e.target.value && actual.etiquetas.length) { actual.etiquetas.pop(); pintarEtiquetasEditor(); cambio(); }
  });
  $("edEtiqueta").addEventListener("blur", e => { if (actual && e.target.value.trim()) agregarEtiquetas(e.target.value); });
  $("edEtiquetas").addEventListener("click", e => {
    const b = e.target.closest("[data-quitar-etiqueta]");
    if (!b) return;
    actual.etiquetas = actual.etiquetas.filter(x => x !== b.dataset.quitarEtiqueta);
    pintarEtiquetasEditor();
    cambio();
    $("edEtiqueta").focus();
  });
  $("edAgregarItem").addEventListener("click", () => agregarItem());
  $("edItems").addEventListener("input", e => {
    const li = e.target.closest("li");
    const i = actual.items.find(x => x.id === li.dataset.item);
    if (e.target.type === "checkbox") { i.hecho = e.target.checked; li.querySelector('input[type="text"]').classList.toggle("hecho", i.hecho); }
    else i.texto = e.target.value;
    cambio();
  });
  $("edItems").addEventListener("keydown", e => {
    if (e.target.type !== "text") return;
    const li = e.target.closest("li");
    const k = actual.items.findIndex(x => x.id === li.dataset.item);
    if (e.key === "Enter") { e.preventDefault(); agregarItem(li.dataset.item); }
    else if (e.key === "Backspace" && !e.target.value && actual.items.length > 1) {
      e.preventDefault();
      actual.items.splice(k, 1);
      const anterior = actual.items[Math.max(0, k - 1)];
      pintarItemsEditor({ id: anterior.id, alFinal: true });
      cambio();
    }
  });
  $("edItems").addEventListener("click", e => {
    const b = e.target.closest("[data-quitar-item]");
    if (!b) return;
    const id = b.closest("li").dataset.item;
    actual.items = actual.items.filter(x => x.id !== id);
    if (!actual.items.length) actual.items.push({ id: nuevoId(), texto: "", hecho: false });
    pintarItemsEditor();
    cambio();
  });

  // Materia
  $("formMateria").addEventListener("submit", e => {
    e.preventDefault();
    if (!$("dmNombre").value.trim()) { $("dmNombre").focus(); return; }
    $("dlgMateria").close();
    guardarMateriaDesdeDialogo();
  });
  $("dlgMateria").querySelector("[data-cerrar]").addEventListener("click", () => { $("dlgMateria").close(); materiaEditando = alGuardarMateria = null; });
  $("dmBorrar").addEventListener("click", async () => {
    const m = materiaEditando;
    $("dlgMateria").close();
    materiaEditando = null;
    await borrarMateria(m);
  });

  // Ajustes
  $("btnAjustes").addEventListener("click", () => {
    const t = localStorage.getItem("ucoral.tema") || "auto";
    $("dlgAjustes").querySelectorAll('input[name="tema"]').forEach(r => { r.checked = r.value === t; });
    $("dlgAjustes").showModal();
  });
  $("dlgAjustes").addEventListener("change", e => { if (e.target.name === "tema") aplicarTema(e.target.value); });
  $("btnExportar").addEventListener("click", exportar);
  $("archivoImportar").addEventListener("change", async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (f) { $("dlgAjustes").close(); await importar(f); }
  });

  // Atajos de teclado: «/» busca y «n» crea un apunte
  document.addEventListener("keydown", e => {
    if (document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      if (e.key === "Escape" && document.activeElement === $("buscar") && $("buscar").value) { $("buscar").value = ""; estado.consulta = ""; pintar(); }
      return;
    }
    if (e.key === "/") { e.preventDefault(); $("buscar").focus(); }
    else if (e.key === "n") { e.preventDefault(); abrirEditor(crear("apunte"), true); }
    else if (e.key === "Escape" && !$("menuNuevo").hidden) { alternarMenu(false); $("fab").focus(); }
  });

  // Guardar antes de salir
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && actual) guardarActual(); });

  // Instalar como app
  let invitacion = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); invitacion = e; $("btnInstalar").hidden = false; });
  $("btnInstalar").addEventListener("click", async () => {
    if (!invitacion) return;
    invitacion.prompt();
    await invitacion.userChoice.catch(() => {});
    invitacion = null;
    $("btnInstalar").hidden = true;
  });
  window.addEventListener("appinstalled", () => { $("btnInstalar").hidden = true; avisar("Ucoral quedó instalada."); });
}

// ---------- Puente con la cuenta (js/cuenta.js) ----------
const puente = {
  // Lo que se sube a la nube: un apunte vacío recién creado no cuenta
  datos: () => ({ notas: estado.notas.filter(n => !estaVacia(n)), materias: [...estado.materias.values()], bajas: { ...estado.bajas } }),

  // Aplica lo que resultó de juntar este aparato con la nube
  async aplicar(unido) {
    const abierta = actual ? actual.id : null;
    let cambio = false;
    const locales = new Map(estado.notas.map(n => [n.id, n]));
    const notas = [], guardar = [];
    for (const crudo of unido.notas) {
      const ya = locales.get(crudo.id);
      if (ya && (crudo.id === abierta || (crudo.editada || 0) <= (ya.editada || 0))) { notas.push(ya); continue; }
      const n = normalizar(crudo);
      notas.push(n); guardar.push(n);
    }
    const quedan = new Set(notas.map(n => n.id));
    for (const n of estado.notas) if (!quedan.has(n.id) && (n.id === abierta || estaVacia(n))) notas.push(n);
    const idsNuevos = new Set(notas.map(n => n.id));
    const quitar = estado.notas.filter(n => !idsNuevos.has(n.id)).map(n => n.id);
    if (guardar.length || quitar.length) {
      cambio = true;
      estado.notas = notas;
      if (guardar.length) await Almacen.guardarVarias("notas", guardar);
      if (quitar.length) await Almacen.borrarVarias("notas", quitar);
    }
    const materias = new Map(), guardarM = [];
    for (const m of unido.materias) {
      const ya = estado.materias.get(m.id);
      if (ya && (m.editada || 0) <= (ya.editada || 0)) { materias.set(ya.id, ya); continue; }
      const limpia = { id: m.id, nombre: String(m.nombre || "Materia").slice(0, 60), color: COLORES.some(c => c.id === m.color) ? m.color : "roca", creada: m.creada || 0, editada: m.editada || 0 };
      materias.set(limpia.id, limpia); guardarM.push(limpia);
    }
    const quitarM = [...estado.materias.keys()].filter(id => !materias.has(id));
    if (guardarM.length || quitarM.length) {
      cambio = true;
      estado.materias = materias;
      if (guardarM.length) await Almacen.guardarVarias("materias", guardarM);
      if (quitarM.length) await Almacen.borrarVarias("materias", quitarM);
      if (estado.materia && !materias.has(estado.materia)) estado.materia = null;
      if (actual) pintarSelectMateria();
    }
    estado.bajas = unido.bajas;
    await guardarBajas(estado.bajas);
    if (cambio) pintar();
  },

  async borrarTodo() {
    estado.notas = []; estado.materias = new Map(); estado.bajas = {};
    estado.materia = null; estado.etiqueta = null; estado.vista = "todo";
    await Promise.all([Almacen.vaciar("notas"), Almacen.vaciar("materias"), Almacen.borrar("meta", "bajas")]);
    pintar();
  },

  avisar: (...a) => avisar(...a),
  confirmar: (...a) => confirmar(...a)
};

// ---------- Arranque ----------
async function iniciar() {
  $("version").textContent = "versión " + VERSION;
  conectar();
  try { await cargar(); } catch (e) { console.error(e); avisar("No pude abrir tus apuntes guardados en este navegador."); }
  pintar();
  // Atajos del ícono instalado: «Nuevo apunte» y «Nuevos pendientes»
  const pedido = new URLSearchParams(location.search).get("nuevo");
  if (pedido && TIPOS[pedido]) { history.replaceState(null, "", location.pathname); abrirEditor(crear(pedido), true); }
  document.documentElement.dataset.listo = "1";
  iniciarCuenta(puente).catch(e => console.warn("Cuenta:", e));
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("Sin modo sin conexión:", e));
  }
}

window.Ucoral = { estado, VERSION };
iniciar();
