// Ucoral · la app: lista, filtros, búsqueda, editor, materias, papelera, ajustes y copia de seguridad.
import { Almacen } from "./almacen.js";
import { iniciarCuenta, cambio as cambioNube, cargarBajas, guardarBajas } from "./cuenta.js";
import { iniciarRecordatorios, revisar as revisarRecordatorios, reprogramar as reprogramarRecordatorios, permiso as permisoAvisos, pedirPermiso as pedirPermisoAvisos, textoAviso, opcionesAviso } from "./recordatorios.js";
import { pushPosible, pushConfigurado, pushActivo, activarPush, desactivarPush, horasCambiaron } from "./push.js";
import {
  TIPOS, COLORES, nuevaNota, nuevaMateria, normalizar, limpiarEtiqueta, estaVacia, coincide, resaltar, escapar,
  fechaCorta, ordenar, nuevoId, DIAS_PAPELERA, CLASES_ENTREGA, AVANCES, DIAS, DIAS_CORTOS, limpiarMateria, promedio, resumenCalificaciones,
  cuandoRecordar, grupoEntrega, GRUPOS, fechaLimite, faltan, minutos, textoHora, clasesDeLaSemana, claseAhora, letraSemana, inicioDia, sinAcentos, PLANTILLAS, terminos
} from "./datos.js";
import { necesitas, parsearIcs, duracion, siguienteFecha, repasar, oracionAlrededor, planearExamen, racha, minutosDesde, inicioSemana, diasDeEstudio, anotarSesion, enlacesDe, resolverEnlace, coincideTitulo, normTitulo } from "./calculos.js";
import { leerPalabras, parsearHorario, reducirFoto } from "./horario-foto.js";
import { leer, detener, descargarVoz, vozDescargada, VOZ } from "./voz.js";
import { vistaDiario, enlazarDiario } from "./diario.js";
import { estadisticas, vistaProgreso, enlazarProgreso } from "./progreso.js";
import { iniciarCaptura, leerCompartido, pintarFotos, pintarAjusteDictado } from "./captura.js";
import { iniciarGrabadora, pintarAudios, grabarEn, formatoTiempo, grabacionesParaCopia, restaurarGrabaciones, limpiarGrabacionesSueltas } from "./grabadora.js";
import { iniciarEscaner, abrirEscaner, elegirFotoParaEscanear, renglonesAPendientes } from "./escaner.js";
import { iniciarMano, abrirMano, guardarMano, leerEnFondo, puedeLeerseYa, seEstaLeyendo } from "./mano.js";
import { imagenDeHoja, cajasQueCoinciden, descripcionDeHoja } from "./trazos.js";
import { iniciarCompartir, pintarCompartir } from "./compartir.js";
import { limpiarRecibido } from "./con-clave.js";
import { iniciarResumen, abrirTarjetas } from "./resumen.js";
import { iniciarWidget, avisarWidget, pintarAjusteWidget } from "./widget.js";
import { pintarAjusteApoyo } from "./apoyo.js";
import { partesDeCopia, cifrarCopia, abrirCopia } from "./copia.js";
import { iniciarExportar, abrirExportar } from "./exportar.js";
import { guardarArchivo } from "./guardar.js";
import { iniciarEquipo, abrirEquipo, abrirInvitacion, leerInvitacion, avisarEquipo, salir as salirDelEquipo } from "./equipo.js";
import { iniciarAvisosNativos, avisarCambio as avisarCambioNativo, esNativa, avisosExactos, pedirAvisosExactos } from "./nativo.js";

export const VERSION = "8.19.0";
const $ = id => document.getElementById(id);
const icono = (id, clase = "ic") => `<svg class="${clase}" aria-hidden="true"><use href="#${id}"/></svg>`;

const estado = {
  notas: [],                 // todos los apuntes, incluso los de la papelera
  materias: new Map(),       // id → materia
  vista: "todo",             // todo · entregas · horario · pendientes · idea · papelera
  verArchivadas: false,      // mostrar las materias archivadas en los filtros
  materia: null,             // id de la materia elegida
  etiqueta: null,            // etiqueta elegida
  consulta: "",
  bajas: {}                  // id → fecha de lo borrado para siempre (para que otro aparato no lo reviva)
};

// ---------- Guardado ----------
// Los recordatorios se vuelven a programar con cada cambio: en el teléfono (app de Android) y en la web
const avisarCambio = () => { avisarCambioNativo(); reprogramarRecordatorios(); };
const guardarNota = n => Almacen.guardar("notas", n).then(cambioNube).then(avisarCambio).catch(errorDeGuardado);
const guardarMateria = m => Almacen.guardar("materias", m).then(cambioNube).catch(errorDeGuardado);

// Borrar para siempre deja una «baja» para que la nube y tus otros aparatos también lo borren
async function borrarDeVerdad(almacen, ids) {
  ids = [].concat(ids);
  if (!ids.length) return;
  const ahora = Date.now();
  ids.forEach(id => { estado.bajas[id] = ahora; });
  await Almacen.borrarVarias(almacen, ids).catch(errorDeGuardado);
  await guardarBajas(estado.bajas).catch(errorDeGuardado);
  if (almacen === "notas") limpiarGrabacionesSueltas(estado.notas);   // sus notas de voz también se van
  cambioNube();
}
function errorDeGuardado(e) {
  console.error(e);
  avisar("No se pudo guardar. Revisa que tu navegador tenga espacio libre.");
}

async function cargar() {
  const [notas, materias] = await Promise.all([Almacen.todas("notas"), Almacen.todas("materias")]);
  estado.notas = notas.map(normalizar);
  estado.materias = new Map(materias.map(m => [m.id, limpiarMateria(m)]));
  estado.bajas = await cargarBajas();
  // La papelera se vacía sola después de 30 días
  const limite = Date.now() - DIAS_PAPELERA * 864e5;
  const viejas = estado.notas.filter(n => n.borrada && n.borrada < limite).map(n => n.id);
  estado.notas = estado.notas.filter(n => !viejas.includes(n.id));
  await borrarDeVerdad("notas", viejas);
}

const materiasOrdenadas = () => [...estado.materias.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
const esArchivada = n => { const m = estado.materias.get(n.materia); return !!(m && m.archivada); };
// Lo que cuenta en las listas: ni la papelera ni lo de materias archivadas
const vivas = () => estado.notas.filter(n => !n.borrada && !esArchivada(n) && n.tipo !== "diario");
// Tarjetas de repaso: viven dentro de cada apunte; se muestran cuando llega su fecha
const tarjetasDue = () => estado.notas.filter(n => !n.borrada && !esArchivada(n)).flatMap(n => (n.tarjetas || []).filter(t => t.due <= Date.now()).map(t => ({ t, n }))).sort((a, b) => a.t.due - b.t.due);
const entregasPorHacer = () => vivas().filter(n => n.tipo === "entrega" && ["vencidas", "hoy", "manana", "semana"].includes(grupoEntrega(n)));

// ---------- Filtros ----------
function visibles() {
  const papelera = estado.vista === "papelera";
  return estado.notas.filter(n => {
    if (papelera ? !n.borrada : n.borrada) return false;
    if (n.tipo === "diario") return false;
    if (!papelera && estado.vista === "entregas" && n.tipo !== "entrega") return false;
    if (!papelera && !["todo", "entregas"].includes(estado.vista) && n.tipo !== estado.vista) return false;
    if (estado.materia && n.materia !== estado.materia) return false;
    if (!papelera && !estado.materia && esArchivada(n)) return false;
    if (estado.etiqueta && !n.etiquetas.includes(estado.etiqueta)) return false;
    return coincide(n, estado.consulta, estado.materias);
  }).sort(papelera ? (a, b) => b.borrada - a.borrada : ordenar);
}

function pintarFiltros() {
  const lasVivas = vivas();
  const enPapelera = estado.notas.filter(n => n.borrada).length;
  const cuenta = f => lasVivas.filter(f).length;
  const porHacer = entregasPorHacer().length;
  const chip = (attrs, contenido, actual, clase = "") => `<button type="button" class="chip${clase}" ${attrs} aria-current="${actual}">${contenido}</button>`;
  const vistas = [
    ["todo", "i-todo", "Todo", lasVivas.length],
    ["entregas", "i-entrega", "Entregas", porHacer, porHacer ? `${porHacer === 1 ? "1 entrega" : porHacer + " entregas"} esta semana` : ""],
    ["horario", "i-horario", "Horario", ""],
    ["pendientes", "i-pendientes", "Pendientes", cuenta(n => n.tipo === "pendientes")],
    ["idea", "i-idea", "Ideas", cuenta(n => n.tipo === "idea")],
    ["diario", "i-apunte", "Diario", ""],
    ["progreso", "i-progreso", "Progreso", ""]
  ];
  let html = "<h2>Ver</h2>" + vistas.map(([v, ic, nombre, c, titulo]) =>
    chip(`data-vista="${v}"${titulo ? ` title="${titulo}"` : ""}`, `${icono(ic)}${nombre}${c !== "" ? `<span class="cuenta${v === "entregas" && c ? " urgente" : ""}">${c}${titulo ? `<span class="sr"> ${titulo}</span>` : ""}</span>` : ""}`, estado.vista === v && !estado.materia)).join("");
  html += '<span class="separador" aria-hidden="true"></span><h2>Materias</h2>';
  const chipMateria = m => chip(`data-materia="${m.id}"`, `<span class="punto" style="--c:var(--m-${m.color})"></span>${escapar(m.nombre)}<span class="cuenta">${estado.notas.filter(n => !n.borrada && n.materia === m.id).length}</span>`, estado.materia === m.id, m.archivada ? " archivada" : "");
  const todas = materiasOrdenadas();
  html += todas.filter(m => !m.archivada).map(chipMateria).join("");
  html += `<button type="button" class="chip agregar" data-accion="nueva-materia">${icono("i-mas")}Materia</button>`;
  const archivadas = todas.filter(m => m.archivada);
  if (archivadas.length) {
    html += `<button type="button" class="chip agregar" data-accion="ver-archivadas" aria-expanded="${estado.verArchivadas}">${icono("i-archivo")}Archivadas<span class="cuenta">${archivadas.length}</span></button>`;
    if (estado.verArchivadas || archivadas.some(m => m.id === estado.materia)) html += archivadas.map(chipMateria).join("");
  }
  const etiquetas = contarEtiquetas(lasVivas);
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
    cuerpo = `<ul class="mini-lista">${muestra.map(i => `<li><label><input type="checkbox" data-item="${i.id}" ${i.hecho ? "checked" : ""} ${papelera ? "disabled" : ""}><span class="${i.hecho ? "hecho" : ""}">${resaltar(i.texto, q)}</span>${i.fecha && !i.hecho ? `<em class="item-fecha-txt">${fechaCorta(i.fecha)}</em>` : ""}</label></li>`).join("")}</ul>`;
    if (items.length > muestra.length) cuerpo += `<p class="mas-items">y ${items.length - muestra.length} más</p>`;
    if (items.length) cuerpo += `<div class="progreso"><span class="barrita"><i style="width:${Math.round(hechos / items.length * 100)}%"></i></span><span>${hechos} de ${items.length}</span></div>`;
  }
  if (n.cuerpo.trim() && (!t.lista || n.tipo === "entrega")) {
    cuerpo = `<p class="extracto">${resaltar(n.cuerpo.trim().slice(0, n.tipo === "entrega" ? 200 : 600), q)}</p>` + cuerpo;
  }
  if (n.tipo === "entrega") cuerpo = lineaEntrega(n, papelera) + cuerpo;
  cuerpo += vistaHojas(n, q);
  const nombreTipo = n.tipo === "entrega" ? CLASES_ENTREGA[n.clase] : t.nombre;
  const cabeza = `<div class="tarjeta-cabeza">${icono(t.icono)}${m ? `<span class="materia"><span class="punto" style="--c:var(--m-${m.color})"></span>${resaltar(m.nombre, q)}</span>` : `<span>${nombreTipo}</span>`}${n.fijada && !papelera ? `<span class="fijada" title="Fijada">${icono("i-fijar")}<span class="sr">Fijada</span></span>` : ""}</div>`;
  const etiquetas = n.etiquetas.length ? `<div class="etiquetas">${n.etiquetas.map(e => `<button type="button" class="etiqueta" data-etiqueta="${escapar(e)}">#${resaltar(e, q)}</button>`).join("")}</div>` : "";
  const abrir = papelera
    ? `<h3>${resaltar(titulo || "Idea", q)}</h3>`
    : `<h3><button type="button" class="tarjeta-abrir" data-abrir="${n.id}">${titulo ? resaltar(titulo, q) : `<span class="sr">Abrir idea</span>`}</button></h3>`;
  const pie = papelera
    ? `<div class="tarjeta-pie">En la papelera desde ${fechaCorta(n.borrada)}</div><div class="tarjeta-acciones"><button type="button" class="boton suave" data-restaurar="${n.id}">${icono("i-restaurar")}Restaurar</button><button type="button" class="boton peligro-suave" data-eliminar="${n.id}">Borrar para siempre</button></div>`
    : `<div class="tarjeta-pie">${pieRecordar(n)}${pieAudio(n)}<span>${fechaCorta(n.editada)}</span></div>`;
  return `<article class="tarjeta ${n.tipo}${n.tipo === "entrega" ? " " + grupoEntrega(n) : ""}" data-id="${n.id}" style="${m ? `--c:var(--m-${m.color})` : ""}">${cabeza}${abrir}${cuerpo}${etiquetas}${pie}</article>`;
}

// La primera hoja a mano del apunte (o la que tiene lo que buscaste, con eso resaltado en tu letra)
function vistaHojas(n, q) {
  const hojas = (n.hojas || []).filter(h => h.trazos.length);
  if (!hojas.length) return "";
  const ts = terminos(q);
  let h = hojas[0], res = [];
  if (ts.length) for (const x of hojas) { const c = cajasQueCoinciden(x, ts); if (c.length) { h = x; res = c; break; } }
  const src = imagenDeHoja(h, { maxAlto: 360, resaltes: res });
  return src ? `<img class="tarjeta-hoja" src="${src}" alt="${escapar(descripcionDeHoja(h, hojas.indexOf(h)))}" loading="lazy" decoding="async">` : "";
}

// Fecha límite, cuánto falta y en qué va (con texto, no solo color)
function lineaEntrega(n, papelera) {
  const g = grupoEntrega(n);
  let cuando = "";
  if (n.fecha) {
    const urgente = g === "vencidas";
    cuando = `<span class="limite${urgente ? " vencida" : ""}${g === "hoy" ? " hoy" : ""}">${icono(urgente ? "i-alerta" : "i-reloj")}<span>${fechaLimite(n.fecha)}${n.avance !== "entregada" ? ` <b>· ${faltan(n.fecha)}</b>` : ""}</span></span>`;
  } else cuando = `<span class="limite">${icono("i-reloj")}<span>Sin fecha límite</span></span>`;
  const pildora = `<span class="pildora clase-entrega">${CLASES_ENTREGA[n.clase]}</span><span class="pildora ${n.avance}">${AVANCES[n.avance]}</span>`;
  const boton = papelera ? "" : n.avance === "entregada"
    ? `<button type="button" class="boton-texto chico" data-entregar="${n.id}">Marcar sin entregar</button>`
    : `<button type="button" class="boton suave chico" data-entregar="${n.id}">Ya la entregué</button>`;
  return `<div class="entrega-linea">${cuando}<div class="entrega-acciones">${pildora}${boton}</div></div>`;
}

function pieAudio(n) {
  const audios = n.audios || [];
  if (!audios.length) return "";
  const total = audios.reduce((s, a) => s + (a.dur || 0), 0);
  return `<span class="audio-pie">${icono("i-micro")}<span class="sr">Nota de voz: </span>${formatoTiempo(total)}</span>`;
}

function pieRecordar(n) {
  const t = cuandoRecordar(n);
  if (!t || t < Date.now()) return "";
  return `<span class="recordar-pie">${icono("i-campana")}<span class="sr">Recordatorio: </span>${fechaLimite(t)}</span>`;
}

function vacio() {
  const hayAlgo = estado.notas.some(n => !n.borrada);
  const dibujo = `<img class="dibujo" src="iconos/ucoral.svg" alt="">`;
  if (estado.vista === "papelera") return `<div class="vacio">${dibujo}<h2>La papelera está vacía</h2><p>Lo que mandes aquí se borra solo después de ${DIAS_PAPELERA} días.</p></div>`;
  if (estado.consulta.trim()) return `<div class="vacio"><h2>No encontré nada</h2><p>Prueba con otra palabra. Busco en títulos, textos, pendientes, materias y etiquetas, sin importar acentos.</p></div>`;
  if (!hayAlgo) return `<div class="vacio">${dibujo}<h2>Bienvenido a Ucoral</h2><p>Aquí van tus apuntes, pendientes e ideas de la uni. Empieza creando tus materias y tu primer apunte.</p><div class="fila-botones"><button type="button" class="boton suave" data-accion="nueva-materia">${icono("i-materia")}Agregar materia</button><button type="button" class="boton" data-nuevo="apunte">${icono("i-apunte")}Primer apunte</button></div></div>`;
  const m = estado.materias.get(estado.materia);
  if (m) return `<div class="vacio"><h2>${escapar(m.nombre)} está vacía</h2><p>Los apuntes que crees aquí quedan en esta materia.</p><div class="fila-botones"><button type="button" class="boton" data-nuevo="apunte">${icono("i-apunte")}Nuevo apunte</button></div></div>`;
  if (estado.vista === "entregas") return `<div class="vacio">${dibujo}<h2>No tienes entregas</h2><p>Anota tus tareas, exámenes y proyectos con su fecha límite. Te digo qué se vence primero y te aviso antes.</p><div class="fila-botones"><button type="button" class="boton" data-nuevo="entrega">${icono("i-entrega")}Nueva entrega</button></div></div>`;
  const nombres = { pendientes: "pendientes", idea: "ideas" };
  return `<div class="vacio"><h2>Aún no hay ${nombres[estado.vista] || "nada aquí"}</h2><p>Toca + para crear.</p></div>`;
}

function pintarLista() {
  const caja = $("lista");
  if (estado.vista === "horario" && !estado.materia) { caja.innerHTML = horario(); return; }
  if (estado.vista === "diario") { caja.innerHTML = vistaDiario(estado.notas); enlazarDiario(caja, { notas: () => estado.notas, guardar: guardarNota, repintar: pintarLista }); return; }
  if (estado.vista === "progreso") {
    caja.innerHTML = vistaProgreso(estadisticas({ materias: [...estado.materias.values()], notas: estado.notas }), { estudiar: lineaEstudio(false) });
    enlazarProgreso(caja);
    return;
  }
  const notas = visibles();
  const sinFiltro = !estado.consulta.trim() && !estado.etiqueta;
  const m = estado.materias.get(estado.materia);
  const arriba = m && estado.vista !== "papelera" ? panelMateria(m) : (estado.vista === "todo" && sinFiltro ? panelHoy() : "");
  if (!notas.length) { caja.innerHTML = arriba + vacio(); return; }
  if (estado.vista === "entregas") { caja.innerHTML = arriba + listaEntregas(notas); return; }
  const fijadas = estado.vista === "papelera" ? [] : notas.filter(n => n.fijada);
  const otras = notas.filter(n => !fijadas.includes(n));
  let html = "";
  if (fijadas.length) html += `<h2 class="seccion-titulo">Fijadas</h2><div class="rejilla">${fijadas.map(tarjeta).join("")}</div>`;
  if (otras.length) {
    if (fijadas.length) html += `<h2 class="seccion-titulo">Lo demás</h2>`;
    html += `<div class="rejilla">${otras.map(tarjeta).join("")}</div>`;
  }
  if (estado.vista === "papelera" && notas.length) html = `<div class="fila-botones" style="margin-bottom:14px"><button type="button" class="boton peligro-suave" data-accion="vaciar">${icono("i-papelera")}Vaciar papelera</button></div>` + html;
  caja.innerHTML = arriba + html;
}

// «Próximas»: entregas por grupo, lo más urgente primero
function listaEntregas(notas) {
  const grupos = new Map(GRUPOS.map(([g]) => [g, []]));
  notas.forEach(n => grupos.get(grupoEntrega(n)).push(n));
  let html = "";
  for (const [g, nombre] of GRUPOS) {
    let lista = grupos.get(g);
    if (!lista.length) continue;
    lista.sort(g === "entregadas" ? (a, b) => (b.fecha || 0) - (a.fecha || 0) : g === "sinFecha" ? ordenar : (a, b) => a.fecha - b.fecha);
    const contenido = `<div class="rejilla entregas-rejilla">${lista.map(tarjeta).join("")}</div>`;
    if (g === "entregadas") html += `<details class="grupo-entregadas"><summary class="seccion-titulo">${nombre} <span class="cuenta">${lista.length}</span></summary>${contenido}</details>`;
    else html += `<h2 class="seccion-titulo${g === "vencidas" ? " urgente" : ""}">${nombre} <span class="cuenta">${lista.length}</span></h2>${contenido}`;
  }
  return html;
}

// ---------- Hoy, materia y horario ----------
const lugar = c => c.salon ? ` · ${escapar(c.salon)}` : "";
const rango = c => `${textoHora(c.inicio)}–${textoHora(c.fin)}`;

// Semana A/B: en este aparato se guarda qué letra tiene la semana del lunes de referencia
const SEMANA_KEY = "ucoral.semanaAB";
const refSemana = () => { try { return JSON.parse(localStorage.getItem(SEMANA_KEY)) || null; } catch { return null; } };
const letraActual = () => letraSemana(refSemana());
// Cambia solo la semana actual; si todavía no hay letra, empieza en A
function alternarSemana() {
  const d = new Date(), lunes = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const iso = `${lunes.getFullYear()}-${String(lunes.getMonth() + 1).padStart(2, "0")}-${String(lunes.getDate()).padStart(2, "0")}`;
  localStorage.setItem(SEMANA_KEY, JSON.stringify({ lunes: iso, letra: letraActual() === "A" ? "B" : "A" }));
  pintar();
}

// ---------- Tarjetas de repaso desde tus apuntes ----------
// Marcas una frase del texto; la tarjeta muestra la oración con esa frase oculta y, al voltear, aparece completa.
// La frase se toma del editor con formato (el campo de texto de abajo está escondido); sin frase marcada,
// la app sugiere tarjetas de todo el apunte y tú eliges cuáles se quedan.
function hacerTarjeta() {
  const area = $("edTexto"), s = window.ucoralRico?.seleccion?.();
  const r = s ? oracionAlrededor(area.value, s.ini, s.fin) : oracionAlrededor(area.value, area.selectionStart, area.selectionEnd);
  if (!r) return abrirTarjetas();
  if ((actual.tarjetas || []).some(t => t.oculto === r.frase)) return avisar("Ya hay una tarjeta con esa frase.");
  actual.tarjetas = [...(actual.tarjetas || []), { id: nuevoId(), oculto: r.frase, oracion: r.oracion, creada: Date.now(), ef: 2.5, n: 0, iv: 0, due: Date.now() }];
  cambio();
  avisar("Tarjeta creada. Aparecerá en Hoy para repasar.");
}
let colaRepaso = [], tarjetaRepaso = null, hechasRepaso = 0, totalRepaso = 0;
function abrirRepaso() {
  colaRepaso = tarjetasDue();
  if (!colaRepaso.length) return avisar("No hay tarjetas para repasar ahora.");
  hechasRepaso = 0; totalRepaso = colaRepaso.length;
  $("dlgRepaso").showModal();
  mostrarRepaso();
}
function mostrarRepaso() {
  tarjetaRepaso = colaRepaso[0] || null;
  if (!tarjetaRepaso) { $("dlgRepaso").close(); return avisar(`Repasaste ${hechasRepaso} ${hechasRepaso === 1 ? "tarjeta" : "tarjetas"}.`); }
  const t = tarjetaRepaso.t;
  $("drProgreso").textContent = `${hechasRepaso + 1} de ${totalRepaso}`;
  $("drFrente").innerHTML = escapar(t.oracion).replace(escapar(t.oculto), () => '<span class="dr-hueco">[…]</span>');
  $("drDorso").innerHTML = escapar(t.oracion).replace(escapar(t.oculto), () => `<mark>${escapar(t.oculto)}</mark>`);
  $("drDorso").hidden = true; $("drVer").hidden = false; $("drCalidad").hidden = true;
}
function calificarRepaso(calidad) {
  const { t, n } = tarjetaRepaso;
  Object.assign(t, repasar(t, calidad));
  n.editada = Date.now();
  guardarNota(n);
  colaRepaso.shift();
  if (calidad === 1) colaRepaso.push(tarjetaRepaso); else hechasRepaso++;
  mostrarRepaso();
}
$("edTarjeta").addEventListener("click", hacerTarjeta);
$("edEnlazar").addEventListener("click", abrirEnlazar);
$("edAnotarPdf").addEventListener("click", () => {
  if (!actual) return;
  $("pdfArchivo").value = ""; $("pdfNav").hidden = true; $("pdfTexto").hidden = true; $("pdfSubrayar").hidden = true;
  $("pdfAviso").textContent = "Elige un PDF de tu aparato. No se sube a ningún lado.";
  pdfDoc = null; pintarSubrayados(); $("dlgPdf").showModal();
});
$("pdfArchivo").addEventListener("change", async e => { const f = e.target.files[0]; if (!f) return; try { await abrirPdf(f); } catch { $("pdfAviso").textContent = "No pude abrir ese PDF. Prueba con otro archivo."; } });
$("pdfAnt").addEventListener("click", () => mostrarPagina(pdfPagina - 1).catch(() => {}));
$("pdfSig").addEventListener("click", () => mostrarPagina(pdfPagina + 1).catch(() => {}));
$("pdfSubrayar").addEventListener("click", subrayarSeleccion);
$("pdfLista").addEventListener("click", e => {
  const t = e.target.closest("[data-sub-tarjeta]"), q = e.target.closest("[data-sub-quitar]");
  if (t) tarjetaDesdeSubrayado(t.dataset.subTarjeta);
  if (q) { actual.subrayados = (actual.subrayados || []).filter(x => x.id !== q.dataset.subQuitar); cambio(); pintarSubrayados(); }
});
$("dlgPdf").querySelector("[data-cerrar]").addEventListener("click", () => $("dlgPdf").close());
$("dlgPdf").addEventListener("close", () => { if (pdfDoc) pdfDoc.destroy().catch(() => {}); pdfDoc = null; seleccionPdf = ""; });   // libera la memoria del PDF
$("enBuscar").addEventListener("input", pintarEnlazarLista);
$("enLista").addEventListener("click", e => { const b = e.target.closest("[data-enlazar]"); const n = b && estado.notas.find(x => x.id === b.dataset.enlazar); if (n) insertarEnlace(n); });
$("dlgEnlazar").querySelector("[data-cerrar]").addEventListener("click", () => $("dlgEnlazar").close());
$("edEnlaces").addEventListener("click", e => { const b = e.target.closest("[data-abrir-nota]"); if (b) abrirNotaEnlazada(b.dataset.abrirNota); });
$("edPlantilla").addEventListener("change", e => {
  const p = PLANTILLAS[e.target.value];
  e.target.value = "";
  if (!p || !actual) return;
  if ($("edTexto").value.trim()) return avisar("Tu apunte ya tiene texto; la plantilla solo se pone en un apunte vacío.");
  $("edTexto").value = p.texto; actual.cuerpo = p.texto; window.ucoralRico?.cargar(actual); cambio();
});
$("drVer").addEventListener("click", () => { $("drDorso").hidden = false; $("drVer").hidden = true; $("drCalidad").hidden = false; });
$("drCalidad").addEventListener("click", e => { const b = e.target.closest("[data-calidad]"); if (b) calificarRepaso(Number(b.dataset.calidad)); });
$("dlgRepaso").addEventListener("close", () => { colaRepaso = []; tarjetaRepaso = null; pintar(); });
$("dlgRepaso").querySelector("[data-cerrar]").addEventListener("click", () => $("dlgRepaso").close());

// ---------- Cronómetro de estudio y racha ----------
const CRONO_KEY = "ucoral.cronometro";
const cronoActivo = () => { try { return JSON.parse(localStorage.getItem(CRONO_KEY)) || null; } catch { return null; } };
const notasDeMateria = materiaId => estado.notas.filter(n => !n.borrada && n.materia === materiaId && n.tipo !== "diario").slice(0, 60);
const opcionesNotas = materiaId => `<option value="">Solo la materia</option>` + notasDeMateria(materiaId).map(n => `<option value="${n.id}">${escapar(n.titulo.trim() || "Sin título")}</option>`).join("");
function llenarNotasCrono() { const mat = $("cronoMateria"), sel = $("cronoNota"); if (mat && sel) sel.innerHTML = opcionesNotas(mat.value); }
function iniciarCrono() {
  const mat = $("cronoMateria");
  if (!mat || !mat.value || cronoActivo()) return;
  const nota = $("cronoNota") ? $("cronoNota").value : "";
  localStorage.setItem(CRONO_KEY, JSON.stringify({ inicio: Date.now(), materia: mat.value, nota: nota || null }));
  pintar();
}
async function pararCrono() {
  const c = cronoActivo();
  if (!c) return;
  localStorage.removeItem(CRONO_KEY);
  const min = Math.min(180, Math.round((Date.now() - c.inicio) / 60000));   // tope de 3 h por sesión
  if (min < 1) return pintar();
  const m = estado.materias.get(c.materia);
  if (m) { m.sesiones = [...(m.sesiones || []), { f: c.inicio, min }].slice(-400); m.editada = Date.now(); await guardarMateria(m); }
  const n = c.nota ? estado.notas.find(x => x.id === c.nota && !x.borrada) : null;
  if (n) { Object.assign(n, anotarSesion(n, c.inicio, min)); n.editada = Date.now(); await guardarNota(n); }
  avisar(`Anotados ${duracion(min)}${n ? ` en «${n.titulo.trim() || "Sin título"}»` : ""}.`);
  pintar();
}
// «resumen»: en «Hoy» va debajo cuánto llevas esta semana y la racha; en «Progreso» ya están en grande
function lineaEstudio(resumen = true) {
  const materias = [...estado.materias.values()].filter(m => !m.archivada);
  if (!materias.length) return "";
  const c = cronoActivo(), mc = c && estado.materias.get(c.materia), nc = c && c.nota ? estado.notas.find(x => x.id === c.nota && !x.borrada) : null;
  const ahora = c
    ? `<span class="hoy-etiqueta">Estudiando</span><b>${escapar(mc ? mc.nombre : "Materia")}</b><span>${nc ? `${escapar(nc.titulo.trim() || "Sin título")} · ` : ""}${duracion(Math.max(1, Math.round((Date.now() - c.inicio) / 60000)))} · <button type="button" class="boton-texto" data-crono-parar>Parar</button></span>`
    : `<span class="hoy-etiqueta">Estudiar</span><span class="crono-fila"><select id="cronoMateria" aria-label="Materia a estudiar">${materias.map(x => `<option value="${x.id}">${escapar(x.nombre)}</option>`).join("")}</select><select id="cronoNota" aria-label="Tarea a estudiar">${opcionesNotas(materias[0].id)}</select><button type="button" class="boton suave" data-crono-empezar>Empezar</button></span>`;
  if (!resumen) return `<div class="hoy-estudio">${ahora}</div>`;
  const sesiones = materias.flatMap(x => x.sesiones || []);
  const semana = minutosDesde(sesiones, inicioSemana());
  const r = racha(diasDeEstudio(sesiones));
  const extra = [semana ? `Esta semana: ${duracion(semana)}` : "", r ? `Racha: ${r} ${r === 1 ? "día" : "días"}` : ""].filter(Boolean).join(" · ");
  const ver = `<button type="button" class="boton-texto" data-vista-ir="progreso">Ver tu progreso</button>`;
  return `<div class="hoy-estudio">${ahora}<span class="hoy-sig">${extra ? `${extra} · ` : ""}${ver}</span></div>`;
}
function panelHoy() {
  const materias = [...estado.materias.values()];
  const { hoy, ahora, sigue, minutosAhora } = claseAhora(materias, Date.now(), letraActual());
  const hayHorario = clasesDeLaSemana(materias).length > 0;
  const porHacer = entregasPorHacer();
  const repasos = tarjetasDue().length;
  const fecha = new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
  const titulo = `<h2 class="hoy-fecha">${fecha.charAt(0).toUpperCase() + fecha.slice(1)}</h2>`;
  const repasar = repasos ? `<button type="button" class="boton ancho hoy-repasar" data-repasar>Repasar ${repasos} ${repasos === 1 ? "tarjeta" : "tarjetas"}</button>` : "";
  // Sin horario ni entregas, Hoy solo sale si hay tarjetas que repasar (las que haces desde tus apuntes)
  if (!hayHorario && !porHacer.length && !vivas().some(n => n.tipo === "entrega")) return repasos ? `<section class="hoy" aria-label="Hoy">${titulo}${repasar}${lineaEstudio()}</section>` : "";
  let clase;
  if (ahora) clase = `<span class="hoy-etiqueta">Ahora</span><b><span class="punto" style="--c:var(--m-${ahora.materia.color})"></span> ${escapar(ahora.materia.nombre)}</b><span>hasta ${textoHora(ahora.fin)} · faltan ${duracion(minutos(ahora.fin) - minutosAhora)}${lugar(ahora)}</span>`;
  else if (sigue) {
    const falta = minutos(sigue.inicio) - minutosAhora;
    clase = `<span class="hoy-etiqueta">Sigue</span><b><span class="punto" style="--c:var(--m-${sigue.materia.color})"></span> ${escapar(sigue.materia.nombre)}</b><span>${textoHora(sigue.inicio)}${lugar(sigue)} · en ${falta < 60 ? falta + " min" : Math.floor(falta / 60) + " h" + (falta % 60 ? " " + (falta % 60) + " min" : "")}</span>`;
  } else if (hoy.length) clase = `<span class="hoy-etiqueta">Clases</span><b>Ya acabaste por hoy</b>`;
  else if (hayHorario) clase = `<span class="hoy-etiqueta">Clases</span><b>Hoy no tienes clases</b>`;
  else clase = `<span class="hoy-etiqueta">Clases</span><b>Sin horario</b><span>Agrégalo en cada materia</span>`;
  const cuenta = g => porHacer.filter(n => grupoEntrega(n) === g).length;
  const partes = [["vencidas", "vencida", "vencidas"], ["hoy", "para hoy", "para hoy"], ["manana", "para mañana", "para mañana"], ["semana", "esta semana", "esta semana"]]
    .map(([g, uno, varios]) => { const c = cuenta(g); return c ? `<span class="${g === "vencidas" ? "vencida" : ""}">${c} ${c === 1 ? uno : varios}</span>` : ""; }).filter(Boolean);
  const entregas = partes.length ? partes.join(" · ") : "Nada que entregar esta semana";
  const proxima = porHacer.filter(n => n.fecha && n.fecha >= Date.now()).sort((a, b) => a.fecha - b.fecha)[0];
  const subtarea = vivas().filter(n => n.avance !== "entregada" && !(estado.materias.get(n.materia) || {}).archivada)
    .flatMap(n => (n.items || []).filter(i => !i.hecho && i.fecha && i.texto.trim()).map(i => ({ i, n })))
    .sort((a, b) => a.i.fecha - b.i.fecha)[0];
  const subSig = subtarea ? `<span class="hoy-sig">Subtarea: ${escapar(subtarea.i.texto)} · ${faltan(subtarea.i.fecha)}</span>` : "";
  const sig = proxima ? `<span class="hoy-sig">Siguiente: ${escapar(proxima.titulo || "Sin título")} · ${faltan(proxima.fecha)}</span>` : "";
  return `<section class="hoy" aria-label="Hoy">
    ${titulo}
    <div class="hoy-tarjetas">
      <button type="button" class="hoy-tarjeta" data-vista-ir="horario">${icono("i-horario")}<span class="hoy-texto">${clase}</span></button>
      <button type="button" class="hoy-tarjeta" data-vista-ir="entregas">${icono("i-entrega")}<span class="hoy-texto"><span class="hoy-etiqueta">Entregas</span><b>${entregas}</b>${sig}${subSig}</span></button>
    </div>
    ${materias.some(m => !m.archivada && (m.clases || []).some(c => c.semana)) ? `<div class="hoy-semana"><button type="button" class="boton-texto" data-semana-cambiar>${letraActual() ? `Esta semana es la ${letraActual()} · cambiar` : "Elegir si esta semana es A o B"}</button></div>` : ""}
    ${repasar}
    ${lineaEstudio()}
  </section>`;
}

function resumenClases(m) {
  // Junta los días con la misma hora: «Lun y Mié 7:00–9:00 · A-12»
  const grupos = new Map();
  for (const c of m.clases) {
    const k = c.inicio + c.fin + c.salon;
    if (!grupos.has(k)) grupos.set(k, { ...c, dias: [] });
    grupos.get(k).dias.push(c.dia);
  }
  return [...grupos.values()].map(g => {
    const dias = g.dias.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DIAS_CORTOS[d]);
    return `${dias.length > 1 ? dias.slice(0, -1).join(", ") + " y " + dias.at(-1) : dias[0]} ${rango(g)}${lugar(g)}`;
  });
}

function panelMateria(m) {
  const prom = promedio(m.calificaciones, m.categorias);
  const clases = resumenClases(m);
  const datos = [];
  if (m.profesor) datos.push(`<span>${escapar(m.profesor)}</span>`);
  clases.forEach(c => datos.push(`<span>${icono("i-reloj")}${c}</span>`));
  if (prom !== null) datos.push(`<span>Promedio <b>${prom.toFixed(1)}</b></span>`);
  const e = m.escala === 100 ? 100 : 10;
  const fmtMeta = v => e === 100 ? String(Math.round(v)) : String(+v.toFixed(1));
  const aprobar = e === 100 ? 60 : 6;
  const tieneMeta = m.meta !== null && m.meta !== undefined;
  const metaFinal = tieneMeta ? m.meta : (e === 100 ? 80 : 8);
  const metas = [[aprobar, `Para aprobar (${fmtMeta(aprobar)})`], [metaFinal, tieneMeta ? `Tu meta (${fmtMeta(metaFinal)})` : `Para ${fmtMeta(metaFinal)}`]]
    .map(([meta, etiqueta]) => { const r = necesitas(m.calificaciones, meta, e, m.categorias); return r.texto ? `<span class="pm-meta">${etiqueta}: ${r.texto}</span>` : ""; }).join("");
  const subtareas = estado.notas.filter(n => n.materia === m.id && !n.borrada).flatMap(n => (n.items || []).filter(i => i.texto.trim()));
  if (subtareas.length) datos.push(`<span>Subtareas <b>${subtareas.filter(i => i.hecho).length} de ${subtareas.length}</b></span>`);
  if (metas) datos.push(metas);
  return `<section class="panel-materia" style="--c:var(--m-${m.color})" aria-label="${escapar(m.nombre)}">
    <div class="pm-cabeza"><h2><span class="punto"></span>${escapar(m.nombre)}${m.archivada ? ` <span class="pildora">Archivada</span>` : ""}${m.equipo ? ` <span class="pildora pm-equipo">${icono("i-equipo")}En equipo</span>` : ""}</h2>
    <div class="pm-botones"><button type="button" class="boton suave chico" data-accion="equipo-materia" data-id="${m.id}">${icono("i-equipo")}${m.equipo ? "Equipo" : "Compartir"}</button>
    <button type="button" class="boton suave chico" data-accion="exportar-materia" data-id="${m.id}">${icono("i-bajar")}Exportar</button>
    <button type="button" class="boton suave chico" data-accion="editar-materia" data-id="${m.id}">${icono("i-editar")}Editar</button></div></div>
    ${datos.length ? `<p class="pm-datos">${datos.join("")}</p>` : `<p class="pm-datos"><span>Agrega su horario, profesor y calificaciones con «Editar».</span></p>`}
  </section>`;
}

const anchoCompu = matchMedia("(min-width: 700px)");

function horario() {
  const materias = materiasOrdenadas();
  const clases = clasesDeLaSemana(materias);
  if (!clases.length) {
    const activas = materias.filter(m => !m.archivada);
    return `<div class="vacio"><img class="dibujo" src="iconos/ucoral.svg" alt=""><h2>Arma tu horario</h2><p>${activas.length ? "Elige una materia y agrégale sus clases: día, hora y salón." : "Primero crea tus materias; luego les agregas sus clases."}</p><div class="fila-botones">${activas.map(m => `<button type="button" class="boton suave" data-accion="editar-materia" data-id="${m.id}"><span class="punto" style="--c:var(--m-${m.color})"></span>${escapar(m.nombre)}</button>`).join("")}<button type="button" class="boton${activas.length ? " suave" : ""}" data-accion="nueva-materia">${icono("i-mas")}Nueva materia</button></div></div>`;
  }
  const hoy = new Date().getDay();
  const ahoraMin = new Date().getHours() * 60 + new Date().getMinutes();
  const editar = `<div class="fila-botones horario-editar"><span class="nota">Para cambiar una clase, edita su materia:</span>${materias.filter(m => !m.archivada).map(m => `<button type="button" class="chip" data-accion="editar-materia" data-id="${m.id}"><span class="punto" style="--c:var(--m-${m.color})"></span>${escapar(m.nombre)}</button>`).join("")}</div>`;
  const bloque = (c, estilo = "") => `<button type="button" class="clase${c.dia === hoy && minutos(c.inicio) <= ahoraMin && ahoraMin < minutos(c.fin) ? " ahora" : ""}" data-materia-ir="${c.materia.id}" style="--c:var(--m-${c.materia.color});${estilo}"><b>${escapar(c.materia.nombre)}</b><span>${rango(c)}</span>${c.salon ? `<span>${escapar(c.salon)}</span>` : ""}${c.semana ? `<span>Semana ${c.semana}</span>` : ""}</button>`;
  // Lunes primero; sábado y domingo solo si hay clases
  const dias = [1, 2, 3, 4, 5, 6, 0].filter(d => d <= 5 && d >= 1 || clases.some(c => c.dia === d));
  if (!anchoCompu.matches) {
    // Celular: lista por día, empezando por hoy
    const orden = [...dias.filter(d => ((d + 6) % 7) >= ((hoy + 6) % 7)), ...dias.filter(d => ((d + 6) % 7) < ((hoy + 6) % 7))];
    return `<div class="horario-dias">${orden.map(d => {
      const delDia = clases.filter(c => c.dia === d);
      return `<section class="horario-dia${d === hoy ? " es-hoy" : ""}"><h2 class="seccion-titulo">${d === hoy ? "Hoy · " : ""}${DIAS[d]}</h2>${delDia.length ? delDia.map(c => bloque(c)).join("") : `<p class="nota">Sin clases</p>`}</section>`;
    }).join("")}</div>${editar}`;
  }
  // Computadora: cuadrícula de la semana
  const desde = Math.floor(Math.min(...clases.map(c => minutos(c.inicio))) / 60) * 60;
  const hasta = Math.ceil(Math.max(...clases.map(c => minutos(c.fin))) / 60) * 60;
  const PX = 1.1, alto = (hasta - desde) * PX;
  let horas = "";
  for (let h = desde; h < hasta; h += 60) horas += `<span style="top:${(h - desde) * PX}px">${textoHora(String(h / 60).padStart(2, "0") + ":00")}</span>`;
  const columnas = dias.map(d => {
    const linea = d === hoy && ahoraMin >= desde && ahoraMin <= hasta ? `<i class="ahora-linea" style="top:${(ahoraMin - desde) * PX}px" title="Ahora"></i>` : "";
    return `<div class="col-dia${d === hoy ? " es-hoy" : ""}"><h3>${DIAS_CORTOS[d]}${d === hoy ? ' <span class="sr">(hoy)</span>' : ""}</h3><div class="col-cuerpo" style="height:${alto}px">${clases.filter(c => c.dia === d).map(c => bloque(c, `top:${(minutos(c.inicio) - desde) * PX}px;height:${(minutos(c.fin) - minutos(c.inicio)) * PX - 3}px`)).join("")}${linea}</div></div>`;
  }).join("");
  return `<div class="horario-rejilla" style="--dias:${dias.length}"><div class="col-horas"><h3><span class="sr">Hora</span></h3><div class="col-cuerpo" style="height:${alto}px">${horas}</div></div>${columnas}</div>${editar}`;
}

function pintar() {
  avisarCambio();
  avisarWidget();
  pintarFiltros();
  pintarFiltroActivo();
  pintarLista();
}

// ---------- Crear ----------
function crear(tipo, extra = {}) {
  // Una entrega nueva trae recordatorio un día antes (se puede cambiar)
  const porTipo = tipo === "entrega" ? { antes: 1440 } : {};
  const m = estado.materias.get(estado.materia);
  const n = nuevaNota(tipo, { materia: m && !m.archivada ? m.id : null, etiquetas: estado.etiqueta ? [estado.etiqueta] : [], ...porTipo, ...extra });
  estado.notas.push(n);
  return n;
}

// Lo que se toca en el widget «Hoy»: lo que tenías abierto se guarda y se cierra, y se hace lo que pediste
async function accionWidget(accion) {
  document.querySelectorAll("dialog[open]").forEach(d => { if (d.id !== "editor") d.close(); });
  if (actual) await cerrarEditor();
  if (accion === "apunte") return abrirEditor(crear("apunte"), true);
  if (accion === "voz") return nuevaNotaDeVoz();
  estado.materia = estado.etiqueta = null;   // sin filtros, para que se vea Hoy (o tus entregas, o tu horario)
  estado.consulta = $("buscar").value = "";
  estado.vista = accion === "entregas" || accion === "horario" ? accion : "todo";
  pintar();
  window.scrollTo(0, 0);
  if (accion === "repasar") abrirRepaso();
}

// Nota de voz: un apunte que empieza a grabar en cuanto se abre; lo que escribas queda enlazado al audio
async function nuevaNotaDeVoz() {
  const titulo = "Nota de voz · " + new Date().toLocaleDateString("es-MX", { day: "numeric", month: "short" });
  const n = crear("apunte", { titulo });
  abrirEditor(n, true);
  $("edTexto").focus();
  // Si no se pudo grabar (sin permiso o sin micrófono), queda un apunte normal: vacío no se guarda
  if (!(await grabarEn(n)) && actual === n && n.titulo === titulo && !n.cuerpo.trim()) { n.titulo = ""; $("edTitulo").value = ""; }
}

// Escanear desde el menú: un apunte nuevo que empieza por la foto de la hoja o del pizarrón
let escaneoNuevo = null;
function nuevaNotaEscaneada() {
  const n = crear("apunte");
  escaneoNuevo = n;
  abrirEditor(n, true);
  elegirFotoParaEscanear();   // en el mismo toque: si se espera algo antes, el navegador no abre el selector de fotos
}
// Lo que llega del escáner se guarda en su nota (la que está abierta en el editor, debajo del escáner)
function guardarEscaneo(n) {
  if (escaneoNuevo === n && !n.titulo.trim()) {
    n.titulo = "Escaneo · " + new Date().toLocaleDateString("es-MX", { day: "numeric", month: "short" });
    if (actual === n) $("edTitulo").value = n.titulo;
  }
  if (actual === n) cambio(); else { n.editada = Date.now(); guardarNota(n); }
}
function agregarFotoEscaneada(n, foto, indice) {
  n.fotos = [...(n.fotos || [])];
  if (indice !== null && indice < n.fotos.length) n.fotos[indice] = foto; else n.fotos.push(foto);
  if (actual === n) pintarFotos(n);
  guardarEscaneo(n);
}
function agregarTextoEscaneado(n, texto) {
  if (!(TIPOS[n.tipo] || TIPOS.apunte).texto) {
    // En una lista, cada renglón es un pendiente
    n.items = [...(n.items || []).filter(i => i.texto.trim()), ...renglonesAPendientes(texto).map(t => ({ id: nuevoId(), texto: t, hecho: false }))];
    if (actual === n) pintarItemsEditor();
  } else if (actual === n && window.ucoralRico) {
    window.ucoralRico.agregar(n.cuerpo.trim() ? "\n" + texto : texto);   // con un renglón vacío antes si ya había texto
  } else n.cuerpo = (n.cuerpo.trim() ? n.cuerpo.trimEnd() + "\n\n" : "") + texto;
  guardarEscaneo(n);
}

// «A mano» desde el menú: un apunte nuevo que abre directo la hoja para escribir
let manoNueva = null;
function nuevaNotaAMano() {
  const n = crear("apunte");
  manoNueva = n;
  abrirEditor(n, true);
  abrirMano(n);
}
// Lo que escribes en la hoja se guarda en su apunte (el que está abierto debajo, o ya cerrado si terminó de leerse después)
function guardarHojas(n) {
  if (!estado.notas.includes(n)) return;   // se borró mientras tanto
  if (manoNueva === n && !n.titulo.trim() && (n.hojas || []).length) {
    n.titulo = "A mano · " + new Date().toLocaleDateString("es-MX", { day: "numeric", month: "short" });
    if (actual === n) $("edTitulo").value = n.titulo;
  }
  if (actual === n) { if (!$("dlgMano").open) pintarHojas(n); cambio(); }
  else { n.editada = Date.now(); guardarNota(n); pintarLista(); }
}
function quitarHoja(n, i) {
  const h = (n.hojas || [])[i];
  if (!h) return;
  n.hojas = n.hojas.filter((_, k) => k !== i);
  guardarHojas(n);
  avisar("Quité la hoja.", "Deshacer", () => {
    n.hojas = [...(n.hojas || [])];
    n.hojas.splice(Math.min(i, n.hojas.length), 0, h);
    guardarHojas(n);
  });
}
// Las hojas a mano del apunte, debajo de las fotos
function pintarHojas(n) {
  const caja = $("edHojas");
  const hojas = (n && n.hojas) || [];
  caja.hidden = !hojas.length;
  const ts = terminos(estado.consulta);
  caja.innerHTML = hojas.map((h, i) => {
    const res = ts.length ? cajasQueCoinciden(h, ts) : [];
    const src = imagenDeHoja(h, { maxAlto: 520, resaltes: res });
    const texto = h.texto.replace(/\s+/g, " ").trim();
    const pie = seEstaLeyendo(h.id) ? "Leyendo tu letra…" : texto ? `«${escapar(texto.length > 90 ? texto.slice(0, 89) + "…" : texto)}»` : "";
    return `<figure class="ed-hoja"><button type="button" class="ed-hoja-abrir" data-hoja-abrir="${i}" aria-label="Seguir escribiendo en la hoja ${i + 1}"><img src="${src}" alt="${escapar(descripcionDeHoja(h, i))}"></button>${pie ? `<figcaption>${pie}</figcaption>` : ""}<button type="button" class="ed-foto-quitar" data-hoja-quitar="${i}" aria-label="Quitar la hoja ${i + 1}">×</button></figure>`;
  }).join("");
}
// Las hojas que quedaron sin leer (por ejemplo, si cerraste Ucoral mientras se leían): se leen sin prisa
async function leerHojasPendientes() {
  const pendientes = estado.notas.filter(n => !n.borrada).flatMap(n => (n.hojas || []).filter(puedeLeerseYa).map(h => [n, h]));
  for (const [n, h] of pendientes) {
    try { await leerEnFondo(n, h); } catch { return; }   // sin internet y sin el lector guardado: otra vez será
  }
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
  window.ucoralRico?.cargar(n);
  $("edItems").hidden = $("edAgregarItem").hidden = !t.lista;
  $("edFijar").setAttribute("aria-pressed", String(n.fijada));
  $("edFijar").setAttribute("aria-label", n.fijada ? "Quitar de fijadas" : "Fijar arriba");
  $("edEstado").textContent = "";
  $("edEntrega").hidden = n.tipo !== "entrega";
  if (n.tipo === "entrega") pintarEntregaEditor();
  pintarRecordar();
  pintarSelectMateria();
  pintarEtiquetasEditor();
  pintarItemsEditor();
  pintarFechaEditor();
  pintarFotos(n);
  pintarHojas(n);
  pintarAudios(n);
  pintarCompartir(n);
  $("editor").showModal();
  const foco = nueva ? (n.tipo === "pendientes" ? $("edTitulo") : (n.tipo === "idea" ? $("edTexto") : $("edTitulo"))) : null;
  if (foco) foco.focus(); else $("edCerrar").focus();
}

// datetime-local usa la hora del aparato
const aCampo = ms => { if (!ms) return ""; const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const deCampo = v => v ? new Date(v).getTime() : null;
const aFecha = ms => { if (!ms) return ""; const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const deFecha = v => { if (!v) return null; const [a, m, d] = v.split("-").map(Number); return new Date(a, m - 1, d, 23, 59).getTime(); };

function pintarEntregaEditor() {
  $("edFechaLimite").value = aCampo(actual.fecha);
  $("edRepetir").value = String(actual.repetir || 0);
  $("edSaltar").hidden = !actual.repetir || !actual.fecha;
  $("edClase").innerHTML = Object.entries(CLASES_ENTREGA).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("edClase").value = actual.clase;
  pintarEnlaces();
  $("edPlantilla").value = ""; $("edPlantilla").hidden = actual.tipo !== "apunte" || !!(actual.cuerpo || "").trim();
  $("edAvance").innerHTML = Object.entries(AVANCES).map(([k, v]) => `<label class="${k}"><input type="radio" name="avance" value="${k}" ${actual.avance === k ? "checked" : ""}><span>${v}</span></label>`).join("");
}

function pintarRecordar() {
  const n = actual, sel = $("edRecordar");
  const ops = [["", "Sin recordatorio"]];
  if (n.tipo === "entrega") ops.push(["a30", "30 min antes"], ["a60", "1 hora antes"], ["a1440", "1 día antes"], ["a2880", "2 días antes"], ["a10080", "1 semana antes"]);
  ops.push(["manana", "Mañana a las 8:00"], ["fijo", "Elegir fecha y hora…"]);
  const valor = n.antes !== null && n.antes !== undefined ? "a" + n.antes : n.recordar ? "fijo" : "";
  if (valor && !ops.some(o => o[0] === valor)) ops.splice(1, 0, [valor, n.antes + " min antes"]);
  sel.innerHTML = ops.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  sel.value = valor;
  $("edRecordarFecha").hidden = valor !== "fijo";
  if (valor === "fijo") $("edRecordarFecha").value = aCampo(n.recordar);
  pintarRecordarTexto();
}

function pintarRecordarTexto() {
  const n = actual, caja = $("edRecordarTexto");
  const t = cuandoRecordar(n);
  let html = "";
  if (n.antes !== null && n.antes !== undefined && !n.fecha) html = "Pon la fecha límite y te aviso.";
  else if (n.tipo === "entrega" && n.avance === "entregada" && (n.antes !== null || n.recordar)) html = "Ya la entregaste: no te aviso.";
  else if (t && t < Date.now()) html = "Esa hora ya pasó.";
  else if (t) html = ("Te aviso " + fechaLimite(t) + ".").replace("..", ".");
  if (esNativa()) { /* en la app de Android los avisos los programa el teléfono */ }
  else if (t && t > Date.now() && permisoAvisos() === "default") html += ` <button type="button" class="boton-texto chico" data-activar-avisos>Activar avisos</button>`;
  else if (t && t > Date.now() && permisoAvisos() === "denied") html += " Tu navegador tiene bloqueados los avisos: te lo diré aquí dentro.";
  caja.innerHTML = html;
}

async function activarAvisos() {
  if (esNativa()) {
    avisar(await pedirAvisosExactos() ? "Listo: los avisos llegarán a la hora exacta." : "Sin ese permiso, el teléfono puede retrasar algunos avisos unos minutos.");
    return pintarAvisosAjustes();
  }
  const r = await pedirPermisoAvisos();
  if (r === "granted") avisar("Listo: te aviso de tus recordatorios.");
  else if (r === "denied") avisar("Bloqueaste los avisos. Puedes activarlos en los permisos del sitio, en tu navegador.");
  else if (r === "no-disponible") avisar("Este navegador no permite avisos. Te los muestro dentro de Ucoral.");
  if (actual) pintarRecordarTexto();
  pintarAvisosAjustes();
}

function pintarAvisosAjustes() {
  if (esNativa()) {
    const exacto = avisosExactos();
    $("ajAvisosTexto").textContent = exacto ? "Los avisos los programa tu teléfono: llegan a su hora aunque Ucoral esté cerrada."
      : "Para que los avisos lleguen a la hora exacta, permite «Alarmas y recordatorios» para Ucoral.";
    $("btnAvisos").hidden = exacto;
    $("btnAvisos").lastChild.textContent = "Permitir alarmas y recordatorios";
    $("btnProbarAviso").hidden = true;
    $("ajPush").hidden = true;
    $("ajAvisosNota").textContent = "Si un aviso no llega, revisa en los ajustes del teléfono que Ucoral tenga permiso de notificaciones y que el ahorro de batería no la detenga.";
    return;
  }
  const p = permisoAvisos();
  const textos = {
    granted: "Los avisos están activados en este aparato.",
    default: "Para que Ucoral te avise de tus entregas, dale permiso de mandarte notificaciones.",
    denied: "Bloqueaste los avisos de Ucoral. Para activarlos, abre los permisos del sitio en tu navegador (el candado junto a la dirección) y permite las notificaciones.",
    "no-disponible": "Este navegador no permite avisos. Tus recordatorios se muestran dentro de Ucoral."
  };
  $("ajAvisosTexto").textContent = textos[p];
  $("btnAvisos").hidden = p !== "default";
  $("btnProbarAviso").hidden = p !== "granted";
  // Con la app cerrada: avisos push (si hay servidor) o la app de Android
  const iphone = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  $("ajPush").hidden = !pushPosible() || p === "denied";
  $("ajPushActivo").checked = pushActivo();
  $("ajAvisosNota").textContent = pushPosible()
    ? "Ucoral te avisa a la hora exacta mientras está abierta. Con la casilla de arriba, también con la app cerrada."
    : iphone && pushConfigurado()
      ? "Ucoral te avisa a la hora exacta mientras está abierta. Para que te avise con la app cerrada, primero agrégala a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí."
      : "Ucoral te avisa a la hora exacta mientras está abierta, aunque sea en otra pestaña. Si la cerraste, te muestro lo que te perdiste en cuanto la abras. Para que te avise con la app cerrada, usa la app de Android o configura tu servidor (instrucciones en el README).";
}

async function cambiarPush(activar) {
  const casilla = $("ajPushActivo");
  casilla.disabled = true;
  try {
    if (activar) { await activarPush(); avisar("Listo: te aviso aunque Ucoral esté cerrada."); }
    else { await desactivarPush(); avisar("Ya no te aviso con Ucoral cerrada. Con la app abierta, sí."); }
  } catch (e) {
    const motivo = e && e.message;
    avisar(motivo === "denied" ? "Bloqueaste los avisos. Actívalos en los permisos del sitio, en tu navegador."
      : motivo === "servidor" ? "No pude hablar con tu servidor. Revisa la dirección en js/config.js y que el Worker esté publicado."
      : "No pude activar los avisos con la app cerrada en este navegador.");
    if (activar) await desactivarPush().catch(() => {});
  }
  casilla.disabled = false;
  pintarAvisosAjustes();
}

function pintarFechaEditor() {
  $("edFecha").textContent = actual ? "Creado " + fechaCorta(actual.creada) + " · editado " + fechaCorta(actual.editada) + (actual.minutos ? " · estudiado " + duracion(actual.minutos) : "") : "";
}

function pintarSelectMateria() {
  const sel = $("edMateria");
  sel.innerHTML = `<option value="">Sin materia</option>` +
    materiasOrdenadas().map(m => `<option value="${m.id}">${escapar(m.nombre)}${m.equipo ? " · en equipo" : ""}</option>`).join("") +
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
      <input type="date" class="item-fecha" value="${aFecha(i.fecha)}" aria-label="Fecha de la pendiente ${k + 1}">
      <button type="button" class="icono" data-quitar-item aria-label="Quitar pendiente">${icono("i-cerrar")}</button>
    </li>`).join("");
  if (enfocar) {
    const campo = ul.querySelector(`li[data-item="${enfocar.id}"] input[type="text"]`);
    if (campo) { campo.focus(); const p = enfocar.alFinal ? campo.value.length : 0; campo.setSelectionRange(p, p); }
  }
}

// Plan de examen: al cambiar los temas o la fecha del examen, se reparten de nuevo los que faltan
const planearSiExamen = n => { if (n && n.tipo === "entrega" && n.clase === "examen" && n.fecha && n.items && n.avance !== "entregada") planearExamen(n.items, n.fecha); };
// Actualiza las fechas de la lista de temas sin volver a dibujarla (no pierde lo que estás escribiendo)
function refrescarFechasItems() {
  for (const i of actual?.items || []) {
    const f = $("edItems").querySelector(`li[data-item="${i.id}"] input[type="date"]`);
    if (f && f !== document.activeElement) f.value = aFecha(i.fecha);
  }
}
// ---------- Enlaces entre apuntes [[nota]] ----------
// Muestra a qué notas enlaza esta y desde cuáles la citan
function pintarEnlaces() {
  const box = $("edEnlaces");
  if (!box || !actual) return;
  const chip = n => `<button type="button" class="boton-texto" data-abrir-nota="${n.id}">${escapar(n.titulo.trim() || "Sin título")}</button>`;
  const salientes = enlacesDe(actual.cuerpo).map(t => { const n = resolverEnlace(t, estado.notas); return n && n.id !== actual.id ? chip(n) : `<span class="en-roto">${escapar(t)} (no existe)</span>`; });
  const entrantes = estado.notas.filter(o => !o.borrada && o.id !== actual.id && enlacesDe(o.cuerpo).some(t => coincideTitulo(t, actual.titulo))).map(chip);
  box.hidden = !salientes.length && !entrantes.length;
  box.innerHTML = (salientes.length ? `<p class="en-titulo">Enlaza a</p><div class="en-chips">${salientes.join("")}</div>` : "") + (entrantes.length ? `<p class="en-titulo">Citada desde</p><div class="en-chips">${entrantes.join("")}</div>` : "");
}
async function abrirNotaEnlazada(id) {
  const n = estado.notas.find(x => x.id === id && !x.borrada);
  if (!n) return;
  await cerrarEditor();   // guarda lo que escribiste antes de cambiar de nota
  abrirEditor(n);
}
function insertarEnlace(n) {
  const area = $("edTexto"), t = n.titulo.trim();
  if (!t) return avisar("Esa nota no tiene título para enlazar.");
  area.setRangeText(`[[${t}]]`, area.selectionStart, area.selectionEnd, "end");
  actual.cuerpo = area.value;
  $("dlgEnlazar").close();
  cambio();
}
function pintarEnlazarLista() {
  const q = normTitulo($("enBuscar").value);
  const notas = estado.notas.filter(n => !n.borrada && n.tipo !== "diario" && n.id !== actual.id && n.titulo.trim() && normTitulo(n.titulo).includes(q)).slice(0, 50);
  $("enLista").innerHTML = notas.length ? notas.map(n => `<button type="button" class="boton suave en-opcion" data-enlazar="${n.id}">${escapar(n.titulo.trim())}</button>`).join("") : `<p class="nota">Ninguna nota coincide.</p>`;
}
function abrirEnlazar() {
  if (!actual) return;
  $("enBuscar").value = "";
  pintarEnlazarLista();
  $("dlgEnlazar").showModal();
  $("enBuscar").focus();
}
// ---------- Anotar PDFs: el PDF se lee aquí y no se sube a ningún lado; solo se guardan los subrayados ----------
let pdfDoc = null, pdfPagina = 1, pdfLib = null;
// pdf.js vive en js/vendor/pdfjs/ y se descarga solo la primera vez que abres un PDF
async function cargarPdfJs() {
  if (!pdfLib) {
    const lib = await import(new URL("./vendor/pdfjs/pdf.min.mjs", import.meta.url).href);
    lib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
    pdfLib = lib;
  }
  return pdfLib;
}
const textoNorm = s => String(s || "").replace(/\s+/g, " ").trim();
async function mostrarPagina(n) {
  seleccionPdf = "";
  pdfPagina = Math.min(Math.max(1, n), pdfDoc.numPages);
  const page = await pdfDoc.getPage(pdfPagina);
  const tc = await page.getTextContent();
  const texto = textoNorm(tc.items.map(i => i.str).join(" "));
  $("pdfPag").textContent = `Página ${pdfPagina} de ${pdfDoc.numPages}`;
  $("pdfTexto").textContent = texto;
  $("pdfTexto").hidden = !texto;
  $("pdfSubrayar").hidden = !texto;
  $("pdfAviso").textContent = texto ? "Selecciona una frase y toca «Subrayar selección»." : "Esta página no tiene texto seleccionable (puede ser un escaneo).";
  $("pdfAnt").disabled = pdfPagina <= 1;
  $("pdfSig").disabled = pdfPagina >= pdfDoc.numPages;
}
async function abrirPdf(archivo) {
  $("pdfAviso").textContent = "Abriendo el PDF…";
  const lib = await cargarPdfJs();
  // isEvalSupported: false → el PDF nunca puede hacer que se ejecute código (solo leemos su texto)
  pdfDoc = await lib.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), isEvalSupported: false }).promise;
  $("pdfNav").hidden = false;
  await mostrarPagina(1);
}
// Al tocar «Subrayar selección», el navegador puede borrar la selección antes de que llegue el toque
// (pasa en la compu y en el celular): por eso se recuerda la última frase elegida dentro de la página.
let seleccionPdf = "";
document.addEventListener("selectionchange", () => {
  const sel = window.getSelection(), area = $("pdfTexto");
  if (!sel || !sel.anchorNode || !area.contains(sel.anchorNode)) return;
  seleccionPdf = textoNorm(sel.toString());   // vacía si tocaste el texto sin elegir nada
});
$("pdfSubrayar").addEventListener("pointerdown", e => { if (e.pointerType === "mouse") e.preventDefault(); });   // el clic no quita la selección

// Guarda la frase seleccionada con la oración completa donde aparece (para la tarjeta)
function subrayarSeleccion() {
  const sel = window.getSelection(), area = $("pdfTexto");
  const enPagina = sel && sel.anchorNode && area.contains(sel.anchorNode) ? textoNorm(sel.toString()) : "";
  const frase = enPagina || seleccionPdf;
  if (!frase) return avisar("Selecciona una frase de la página.");
  const texto = area.textContent, ini = texto.indexOf(frase);
  const r = ini >= 0 ? oracionAlrededor(texto, ini, ini + frase.length) : null;
  actual.subrayados = [...(actual.subrayados || []), { id: nuevoId(), texto: frase, oracion: r ? r.oracion : frase, pagina: pdfPagina, creada: Date.now(), tarjeta: false }].slice(-200);
  seleccionPdf = "";
  if (sel) sel.removeAllRanges();
  cambio();
  pintarSubrayados();
}
function pintarSubrayados() {
  const subs = (actual && actual.subrayados) || [];
  $("pdfSub").hidden = !subs.length;
  $("pdfLista").innerHTML = subs.map(s => `<div class="pdf-sub-item"><p>${escapar(s.texto)} <span class="nota">· pág. ${s.pagina}</span></p><div class="fila-botones">${s.tarjeta ? `<span class="nota">Tarjeta creada</span>` : `<button type="button" class="boton suave" data-sub-tarjeta="${s.id}">Hacer tarjeta</button>`}<button type="button" class="boton-texto" data-sub-quitar="${s.id}">Quitar</button></div></div>`).join("");
}
function tarjetaDesdeSubrayado(id) {
  const s = (actual.subrayados || []).find(x => x.id === id);
  if (!s) return;
  if ((actual.tarjetas || []).some(t => t.oculto === s.texto)) return avisar("Ya hay una tarjeta con esa frase.");
  actual.tarjetas = [...(actual.tarjetas || []), { id: nuevoId(), oculto: s.texto, oracion: s.oracion || s.texto, creada: Date.now(), ef: 2.5, n: 0, iv: 0, due: Date.now() }];
  s.tarjeta = true;
  cambio();
  pintarSubrayados();
  avisar("Tarjeta creada. Aparecerá en Hoy para repasar.");
}
function cambio() {
  actual.editada = Date.now();
  $("edEstado").textContent = "Guardando…";
  clearTimeout(temporizador);
  planearSiExamen(actual);
  refrescarFechasItems();
  pintarEnlaces();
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
  avisarEquipo();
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

function alternarEntregada(n) {
  const antes = n.avance;
  n.avance = n.avance === "entregada" ? "pendiente" : "entregada";
  n.editada = Date.now();
  let sig = null;
  if (n.avance === "entregada" && n.repetir && n.fecha) {
    sig = nuevaNota("entrega", { titulo: n.titulo, cuerpo: n.cuerpo, clase: n.clase, materia: n.materia, etiquetas: [...n.etiquetas], fecha: siguienteFecha(n.fecha, n.repetir), repetir: n.repetir, antes: n.antes, items: (n.items || []).map(i => ({ id: nuevoId(), texto: i.texto, hecho: false, fecha: i.fecha ? siguienteFecha(i.fecha, n.repetir) : null })) });
    estado.notas.push(sig);
    guardarNota(sig);
  }
  pintar();
  guardarNota(n);
  if (n.avance === "entregada") avisar(`¡Bien! La marqué como entregada.${sig ? ` Lo siguiente vence ${fechaLimite(sig.fecha)}.` : ""}`, "Deshacer", () => { n.avance = antes; n.editada = Date.now(); if (sig) { sig.borrada = sig.editada = Date.now(); guardarNota(sig); } pintar(); guardarNota(n); });
}

// ---------- Papelera ----------
// Mandar a la papelera y sacar de ella cambian la fecha de edición: así se enteran tus otros aparatos y tu equipo
function aPapelera(n) {
  n.borrada = n.editada = Date.now();
  pintar();
  guardarNota(n);
  avisarEquipo();
  avisar("Se fue a la papelera.", "Deshacer", () => { n.borrada = null; n.editada = Date.now(); pintar(); guardarNota(n); avisarEquipo(); });
}

function restaurar(n) {
  n.borrada = null;
  n.editada = Date.now();
  pintar();
  guardarNota(n);
  avisarEquipo();
  avisar("Lo regresé a tus apuntes.");
}

async function eliminar(n) {
  const ok = await confirmar("¿Borrar para siempre?", `«${n.titulo.trim() || TIPOS[n.tipo].nombre}» se borrará y no se podrá recuperar.`, "Borrar para siempre");
  if (!ok) return;
  estado.notas = estado.notas.filter(x => x !== n);
  pintar();
  await borrarDeVerdad("notas", n.id);
  avisarEquipo();
}

async function vaciarPapelera() {
  const enPapelera = estado.notas.filter(n => n.borrada);
  const ok = await confirmar("¿Vaciar la papelera?", `Se borrarán para siempre ${enPapelera.length === 1 ? "1 apunte" : enPapelera.length + " apuntes"}. No se puede deshacer.`, "Vaciar papelera");
  if (!ok) return;
  estado.notas = estado.notas.filter(n => !n.borrada);
  pintar();
  await borrarDeVerdad("notas", enPapelera.map(n => n.id));
  avisarEquipo();
}

// ---------- Materias ----------
let materiaEditando = null, alGuardarMateria = null;
const borrador = { clases: [], califs: [], categorias: [] };

function abrirMateria(m = null, alGuardar = null) {
  materiaEditando = m; alGuardarMateria = alGuardar;
  borrador.clases = m ? m.clases.map(c => ({ ...c })) : [];
  borrador.califs = m ? m.calificaciones.map(c => ({ ...c })) : [];
  borrador.categorias = m && m.categorias ? m.categorias.map(k => ({ ...k })) : [];
  $("dmProfesor").value = m ? m.profesor : "";
  $("dmEscala").value = String(m && m.escala === 100 ? 100 : 10);
  $("dmMeta").value = m && m.meta !== null && m.meta !== undefined ? m.meta : "";
  $("dmArchivada").checked = !!(m && m.archivada);
  $("dmArchivada").closest("label").hidden = !m;
  pintarClasesDialogo();
  pintarCategoriasDialogo();
  $("dmTitulo").textContent = m ? "Editar materia" : "Nueva materia";
  $("dmNombre").value = m ? m.nombre : "";
  $("dmBorrar").hidden = !m;
  const usado = new Set([...estado.materias.values()].map(x => x.color));
  const elegido = m ? m.color : (COLORES.find(c => !usado.has(c.id)) || COLORES[0]).id;
  $("dmColores").innerHTML = COLORES.map(c => `<label class="color"><input type="radio" name="color" value="${c.id}" ${c.id === elegido ? "checked" : ""}><span><span class="punto" style="--c:var(--m-${c.id})"></span>${c.nombre}</span></label>`).join("");
  $("dlgMateria").showModal();
  $("dmNombre").focus();
}

function pintarClasesDialogo(enfocar) {
  const opciones = [1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}">${DIAS[d]}</option>`).join("");
  $("dmClases").innerHTML = borrador.clases.map((c, k) => `<div class="fila-clase" data-id="${c.id}">
      <select data-campo="dia" aria-label="Día de la clase ${k + 1}">${opciones}</select>
      <select data-campo="semana" aria-label="Semana de la clase ${k + 1}"><option value="">Todas las semanas</option><option value="A">Semana A</option><option value="B">Semana B</option></select>
      <input type="time" data-campo="inicio" value="${c.inicio}" aria-label="Empieza" required>
      <input type="time" data-campo="fin" value="${c.fin}" aria-label="Termina" required>
      <input data-campo="salon" value="${escapar(c.salon)}" placeholder="Salón" aria-label="Salón" maxlength="40">
      <button type="button" class="icono" data-quitar-fila aria-label="Quitar clase ${k + 1}">${icono("i-cerrar")}</button>
    </div>`).join("");
  borrador.clases.forEach(c => { $("dmClases").querySelector(`[data-id="${c.id}"] select`).value = String(c.dia); });
  borrador.clases.forEach(c => { $("dmClases").querySelector(`[data-id="${c.id}"] [data-campo="semana"]`).value = c.semana || ""; });
  if (enfocar) $("dmClases").querySelector(`[data-id="${enfocar}"] select`).focus();
}

// Categorías de calificaciones (exámenes, tareas…): nombre, cuánto vale y su promedio; abajo, botones para agregar las comunes
const CATEGORIAS_COMUNES = ["Exámenes", "Tareas", "Proyectos", "Participación"];
function pintarCategoriasDialogo(enfocar, campo = "peso") {
  const cats = borrador.categorias;
  $("dmCategorias").innerHTML = (cats.length ? `<div class="fila-cat cabeza" aria-hidden="true"><span>Categoría</span><span>Vale (%)</span><span>Promedio</span></div>` : "") + cats.map((k, i) => `<div class="fila-cat" data-id="${k.id}">
      <input data-campo="nombre" value="${escapar(k.nombre)}" placeholder="Ej. Exámenes" aria-label="Nombre de la categoría ${i + 1}" maxlength="40">
      <input type="number" inputmode="decimal" step="any" min="0" max="100" data-campo="peso" value="${k.peso ?? ""}" placeholder="Vale %" aria-label="Cuánto vale la categoría ${i + 1}, en por ciento">
      <output class="dm-cat-prom" aria-label="Promedio de la categoría ${i + 1}">—</output>
      <button type="button" class="icono" data-quitar-fila aria-label="Quitar categoría ${i + 1}">${icono("i-cerrar")}</button>
    </div>`).join("");
  pintarCategoriasRapidas();
  $("dmCatsAyuda").hidden = cats.length > 0;
  pintarCalifsDialogo();
  if (enfocar) $("dmCategorias").querySelector(`[data-id="${enfocar}"] [data-campo="${campo}"]`).focus();
}

function pintarCategoriasRapidas() {
  const usadas = new Set(borrador.categorias.map(k => String(k.nombre).trim().toLowerCase()));
  $("dmCatRapidas").innerHTML = borrador.categorias.length >= 12 ? "" : CATEGORIAS_COMUNES.filter(n => !usadas.has(n.toLowerCase()))
    .concat("").map(n => `<button type="button" class="boton suave chico" data-cat="${n}">${icono("i-mas")}${n || "Otra"}</button>`).join("");
}

function pintarCalifsDialogo(enfocar) {
  const cats = borrador.categorias;
  const opciones = cats.map(k => `<option value="${k.id}">${escapar(String(k.nombre).trim() || "Categoría")}</option>`).join("") + `<option value="">Sin categoría</option>`;
  const con = cats.length ? " con-categoria" : "";
  $("dmCalifs").innerHTML = (borrador.califs.length ? `<div class="fila-calif cabeza${con}" aria-hidden="true"><span>Qué</span><span>Calificación</span><span>${cats.length ? "Categoría" : "Vale (%)"}</span></div>` : "") + borrador.califs.map((c, k) => `<div class="fila-calif${con}" data-id="${c.id}">
      <input data-campo="nombre" value="${escapar(c.nombre)}" placeholder="Ej. Parcial ${k + 1}" aria-label="Qué se calificó" maxlength="60">
      <input type="number" inputmode="decimal" step="any" min="0" data-campo="valor" value="${c.valor ?? ""}" placeholder="Calif." aria-label="Calificación">
      ${cats.length ? `<select data-campo="categoria" aria-label="Categoría de la calificación ${k + 1}">${opciones}</select>`
        : `<input type="number" inputmode="decimal" step="any" min="0" max="100" data-campo="peso" value="${c.peso ?? ""}" placeholder="Vale %" aria-label="Cuánto vale, en por ciento">`}
      <button type="button" class="icono" data-quitar-fila aria-label="Quitar calificación ${k + 1}">${icono("i-cerrar")}</button>
    </div>`).join("");
  if (cats.length) borrador.califs.forEach(c => { $("dmCalifs").querySelector(`[data-id="${c.id}"] select`).value = cats.some(k => k.id === c.categoria) ? c.categoria : ""; });
  pintarPromedioDialogo();
  if (enfocar) $("dmCalifs").querySelector(`[data-id="${enfocar}"] input`).focus();
}

// Promedio mientras escribes; con categorías, también el de cada una, cuánto suman y las calificaciones sin categoría
function pintarPromedioDialogo() {
  const num = v => v === "" || v === null || v === undefined || !isFinite(v) ? null : Number(v);
  const cats = borrador.categorias.map(k => ({ ...k, peso: num(k.peso) }));
  const r = resumenCalificaciones(borrador.califs.map(c => ({ ...c, valor: num(c.valor), peso: num(c.peso) })), cats);
  const lineas = r.promedio === null ? [] : [`Promedio: <b>${r.promedio.toFixed(1)}</b> <span>${r.ponderado ? `(${cats.length ? "por categorías" : "ponderado"}; llevas ${Math.round(r.llevas)}% del curso)` : `(simple; pon cuánto vale cada ${cats.length ? "categoría" : "una"} para ponderarlo)`}</span>`];
  if (r.sinCategoria) lineas.push(`<span class="dm-aviso">${r.sinCategoria === 1 ? "1 calificación no tiene categoría y no cuenta" : `${r.sinCategoria} calificaciones no tienen categoría y no cuentan`}: elige la suya.</span>`);
  $("dmPromedio").innerHTML = lineas.join("<br>");
  r.porCategoria.forEach(k => { const o = $("dmCategorias").querySelector(`[data-id="${k.id}"] .dm-cat-prom`); if (o) o.textContent = k.promedio === null ? "—" : k.promedio.toFixed(1); });
  const sinPeso = cats.filter(k => !(k.peso > 0)).map(k => String(k.nombre).trim() || "la que no tiene nombre");
  const cien = Math.round(r.suma * 10) / 10 === 100;
  $("dmCatAviso").textContent = !cats.length ? "" : sinPeso.length ? `Falta cuánto vale: ${sinPeso.join(", ")}.`
    : cien ? "Suman 100%." : `Suman ${Math.round(r.suma * 10) / 10}%. Lo normal es que sumen 100%: revisa cuánto vale cada una.`;
  $("dmCatAviso").classList.toggle("bien", cats.length > 0 && !sinPeso.length && cien);
}

function agregarClase() {
  const ultima = borrador.clases.at(-1);
  const c = ultima ? { id: nuevoId(), dia: ultima.dia === 6 ? 1 : ultima.dia === 0 ? 1 : ultima.dia + 1, inicio: ultima.inicio, fin: ultima.fin, salon: ultima.salon } : { id: nuevoId(), dia: 1, inicio: "07:00", fin: "09:00", salon: "" };
  borrador.clases.push(c);
  pintarClasesDialogo(c.id);
}

function agregarCalif() {
  const cats = borrador.categorias, anterior = borrador.califs.at(-1);
  const categoria = !cats.length ? null : anterior && cats.some(k => k.id === anterior.categoria) ? anterior.categoria : cats[0].id;
  const c = { id: nuevoId(), nombre: "", valor: null, peso: null, ...(categoria ? { categoria } : {}) };
  borrador.califs.push(c);
  pintarCalifsDialogo(c.id);
}

async function guardarMateriaDesdeDialogo() {
  const nombre = $("dmNombre").value.trim();
  if (!nombre) return;
  const color = ($("dmColores").querySelector("input:checked") || {}).value || "coral";
  let m = materiaEditando;
  const eraArchivada = !!(m && m.archivada);
  if (!m) { m = nuevaMateria(nombre, color); estado.materias.set(m.id, m); }
  const limpia = limpiarMateria({
    ...m, nombre, color, profesor: $("dmProfesor").value.trim(), escala: Number($("dmEscala").value) === 100 ? 100 : 10, meta: $("dmMeta").value === "" ? null : Number($("dmMeta").value), archivada: m === materiaEditando && $("dmArchivada").checked,
    clases: borrador.clases,
    calificaciones: borrador.califs.filter(c => String(c.nombre).trim() || (c.valor !== null && c.valor !== "")),
    categorias: borrador.categorias.filter(k => String(k.nombre).trim() || (k.peso !== null && k.peso !== "")),
    editada: Date.now()
  });
  Object.assign(m, limpia);
  if (m.archivada && !eraArchivada) avisar(`Archivé «${m.nombre}». La encuentras en «Archivadas».`);
  const despues = alGuardarMateria;
  materiaEditando = alGuardarMateria = null;
  if (despues) despues(m); else { estado.materia = m.id; estado.vista = "todo"; pintar(); }
  await guardarMateria(m);
  avisarEquipo();
}

async function borrarMateria(m) {
  const cuantas = estado.notas.filter(n => n.materia === m.id).length;
  const ok = await confirmar(`¿Borrar «${m.nombre}»?`, (cuantas
    ? `Tus ${cuantas === 1 ? "apunte" : cuantas + " apuntes"} de esta materia no se borran: quedan sin materia.`
    : "La materia no tiene apuntes.") + (m.equipo ? " Saldrás de su equipo; tus compañeros la siguen teniendo." : ""), "Borrar materia");
  if (!ok) return false;
  if (m.equipo) await salirDelEquipo(m).catch(e => console.warn("Equipo:", e));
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
// estilo "normal": el botón de sí no va en rojo (no borra nada)
function confirmar(titulo, texto, boton, estilo) {
  const d = $("dlgConfirmar");
  $("dcTitulo").textContent = titulo;
  $("dcTexto").textContent = texto;
  $("dcSi").textContent = boton;
  $("dcSi").className = estilo === "normal" ? "boton" : "boton peligro";
  d.returnValue = "";
  d.showModal();
  return new Promise(resolver => d.addEventListener("close", () => resolver(d.returnValue === "si"), { once: true }));
}

let avisoTiempo = null;
function avisar(texto, accion, alTocar, duracion) {
  const caja = $("aviso"), b = $("avisoAccion");
  $("avisoTexto").textContent = texto;
  b.hidden = !accion;
  b.textContent = accion || "";
  b.onclick = alTocar ? () => { caja.hidden = true; alTocar(); } : null;
  caja.hidden = false;
  clearTimeout(avisoTiempo);
  avisoTiempo = setTimeout(() => { caja.hidden = true; }, duracion || (accion ? 6000 : 3500));
}

// ---------- Ajustes, tema y copia de seguridad ----------
function aplicarTema(t) {
  if (t === "claro" || t === "oscuro") document.documentElement.dataset.tema = t;
  else delete document.documentElement.dataset.tema;
  try { localStorage.setItem("ucoral.tema", t); } catch (e) { /* sin espacio */ }
  pintarBarraSistema();
}
// Color de la app: se guarda solo en este aparato, como el tema. «arrecife» es el de siempre (sin data-color).
const COLORES_APP = ["arrecife", "oceano", "bosque", "lavanda", "atardecer", "grafito"];
const colorGuardado = () => { try { const c = localStorage.getItem("ucoral.color"); return COLORES_APP.includes(c) ? c : "arrecife"; } catch (e) { return "arrecife"; } };
function aplicarColor(c) {
  if (!COLORES_APP.includes(c)) c = "arrecife";
  if (c === "arrecife") delete document.documentElement.dataset.color;
  else document.documentElement.dataset.color = c;
  try { localStorage.setItem("ucoral.color", c); } catch (e) { /* sin espacio */ }
  pintarBarraSistema();
}
// La barra del sistema (arriba en el celular) toma el fondo del tema y del color que se ven ahora
function pintarBarraSistema() {
  const fondo = getComputedStyle(document.documentElement).getPropertyValue("--fondo").trim();
  if (fondo) document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", fondo));
}

// ---------- Copia de seguridad (js/copia.js): normal o cifrada, revisada al hacerla y al abrirla ----------
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const resumenCopia = r => [plural(r.apuntes, "apunte", "apuntes"), r.materias && plural(r.materias, "materia", "materias"), r.notasDeVoz && plural(r.notasDeVoz, "nota de voz", "notas de voz")]
  .filter(Boolean).join(", ").replace(/, ([^,]*)$/, " y $1");
const fechaCopia = f => f ? ", del " + new Date(f).toLocaleDateString("es-MX", { dateStyle: "medium" }) : "";
function estadoCopia(texto, tono = "") {
  $("copiaEstado").textContent = texto;
  $("copiaEstado").dataset.tono = tono;
}

async function exportar() {
  const cifrada = $("copiaCifrar").checked, clave = $("copiaClave1").value;
  if (cifrada && clave.length < 8) return estadoCopia("La contraseña necesita al menos 8 caracteres.", "mal");
  if (cifrada && clave !== $("copiaClave2").value) return estadoCopia("Las dos contraseñas no son iguales.", "mal");
  const boton = $("btnExportar");
  boton.disabled = true;
  estadoCopia(cifrada ? "Cifrando y revisando la copia…" : "Preparando y revisando la copia…");
  try {
    const datos = { materias: [...estado.materias.values()], notas: estado.notas, grabaciones: await grabacionesParaCopia(estado.notas) };
    const blob = new Blob(cifrada ? [JSON.stringify(await cifrarCopia(datos, clave))] : (await partesDeCopia(datos)).partes, { type: "application/json" });
    // Antes de guardarla se abre como se abriría después: si algo no cuadra, no se descarga
    const r = await abrirCopia(await blob.text(), async intento => intento === 1 ? clave : null);
    if (!r.ok || !r.verificada) throw new Error("La copia no pasó la revisión: " + (r.motivo || "sin verificación"));
    const guardada = await guardarArchivo(blob, `ucoral-copia${cifrada ? "-cifrada" : ""}-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
    if (!guardada.guardado) {
      estadoCopia(guardada.motivo === "sin-plugin" ? "En esta versión de la app todavía no se pueden guardar archivos. Actualiza la app o haz la copia desde Ucoral en el navegador." : "No se guardó la copia.", guardada.motivo === "sin-plugin" ? "mal" : "");
      return;
    }
    estadoCopia(`${cifrada ? "Copia cifrada lista" : "Copia lista"} y revisada: ${resumenCopia(r.resumen)}.`, "bien");
    if (cifrada) $("copiaClave1").value = $("copiaClave2").value = "";
  } catch (e) {
    console.error(e);
    estadoCopia("No pude hacer la copia. Revisa el espacio libre y vuelve a intentar.", "mal");
  } finally { boton.disabled = false; }
}

// Pide la contraseña de una copia cifrada; si la anterior no la abrió, lo dice
function pedirClaveCopia(intento, fecha) {
  const d = $("dlgClaveCopia");
  $("ccFecha").textContent = fechaCopia(fecha);
  $("ccError").textContent = intento > 1 ? "Esa contraseña no abre la copia. Revisa mayúsculas, acentos y espacios." : "";
  $("ccClave").value = "";
  d.returnValue = "";
  d.showModal();
  $("ccClave").focus();
  return new Promise(resolver => d.addEventListener("close", () => resolver(d.returnValue === "abrir" ? $("ccClave").value : null), { once: true }));
}

const MOTIVOS_COPIA = {
  "no-es-copia": "Ese archivo no es una copia de Ucoral.",
  danada: "Esa copia está dañada: algo en el archivo cambió desde que se hizo.",
  cancelada: ""
};

// Revisa una copia sin cargar nada
async function revisarCopia(archivo) {
  estadoCopia("Revisando la copia…");
  const r = await abrirCopia(await archivo.text(), pedirClaveCopia);
  if (!r.ok) return estadoCopia(MOTIVOS_COPIA[r.motivo] || "", r.motivo === "cancelada" ? "" : "mal");
  estadoCopia(r.verificada
    ? `Esta copia está completa: ${resumenCopia(r.resumen)}${fechaCopia(r.resumen.fecha)}${r.cifrada ? ". Va cifrada" : ""}.`
    : `Esta copia se puede cargar (${resumenCopia(r.resumen)}), pero es de una versión anterior de Ucoral y no trae con qué revisarla.`, r.verificada ? "bien" : "");
}

async function importar(archivo) {
  const r = await abrirCopia(await archivo.text(), pedirClaveCopia);
  if (!r.ok) { if (r.motivo !== "cancelada") avisar(MOTIVOS_COPIA[r.motivo] + (r.motivo === "danada" ? " No cargué nada." : "")); return; }
  const datos = r.datos;
  let nuevas = 0, actualizadas = 0;
  for (const m of datos.materias || []) {
    if (!m || !m.id || !m.nombre) continue;
    if (!estado.materias.has(m.id)) { const limpia = limpiarMateria({ ...m, creada: m.creada || Date.now() }); estado.materias.set(limpia.id, limpia); await guardarMateria(limpia); }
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
  await restaurarGrabaciones(datos.grabaciones, estado.notas).catch(e => { console.error(e); avisar("No pude guardar las notas de voz de la copia: revisa el espacio libre."); });
  pintar();
  avisar(nuevas || actualizadas ? `Listo: ${nuevas} nuevos y ${actualizadas} actualizados.` : "Ya tenías todo lo de esa copia.");
}

// ---------- Eventos ----------
function conectar() {
  // Hojas a mano
  $("edMano").addEventListener("click", () => { if (actual) abrirMano(actual); });
  $("edHojas").addEventListener("click", e => {
    const abrir = e.target.closest("[data-hoja-abrir]"), quitar = e.target.closest("[data-hoja-quitar]");
    if (abrir && actual) abrirMano(actual, Number(abrir.dataset.hojaAbrir), estado.consulta);
    else if (quitar && actual) quitarHoja(actual, Number(quitar.dataset.hojaQuitar));
  });
  // Filtros
  $("filtros").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.accion === "nueva-materia") return abrirMateria();
    if (b.dataset.accion === "ver-archivadas") { estado.verArchivadas = !estado.verArchivadas; pintarFiltros(); return; }
    if (b.dataset.vista) { estado.vista = b.dataset.vista; estado.materia = null; }
    else if (b.dataset.materia) { estado.materia = estado.materia === b.dataset.materia ? null : b.dataset.materia; if (["papelera", "horario", "diario", "progreso"].includes(estado.vista)) estado.vista = "todo"; }
    else if (b.dataset.etiqueta) { estado.etiqueta = estado.etiqueta === b.dataset.etiqueta ? null : b.dataset.etiqueta; if (["papelera", "progreso"].includes(estado.vista)) estado.vista = "todo"; }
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
    if (b.dataset.accion === "editar-materia") return abrirMateria(estado.materias.get(b.dataset.id));
    if (b.dataset.accion === "equipo-materia") return abrirEquipo(estado.materias.get(b.dataset.id));
    if (b.dataset.accion === "exportar-materia") return abrirExportar(estado.materias.get(b.dataset.id));
    if (b.dataset.nuevo) return abrirEditor(crear(b.dataset.nuevo), true);
    if (b.dataset.entregar) return alternarEntregada(porId(b.dataset.entregar));
    if (b.dataset.vistaIr) { estado.vista = b.dataset.vistaIr; estado.materia = null; pintar(); $("lista").focus(); window.scrollTo(0, 0); return; }
    if (b.dataset.materiaIr) { estado.materia = b.dataset.materiaIr; estado.vista = "todo"; pintar(); window.scrollTo(0, 0); return; }
  });
  $("lista").addEventListener("click", e => { if (e.target.closest("[data-semana-cambiar]")) alternarSemana(); });
  $("lista").addEventListener("click", e => { if (e.target.closest("[data-repasar]")) abrirRepaso(); });
$("lista").addEventListener("click", e => { if (e.target.closest("[data-crono-empezar]")) iniciarCrono(); if (e.target.closest("[data-crono-parar]")) pararCrono(); });
$("lista").addEventListener("change", e => { if (e.target.id === "cronoMateria") llenarNotasCrono(); });
  $("lista").addEventListener("change", e => {
    const c = e.target.closest("input[data-item]");
    if (!c) return;
    const n = estado.notas.find(x => x.id === c.closest(".tarjeta").dataset.id);
    const i = n && n.items.find(x => x.id === c.dataset.item);
    if (!i) return;
    i.hecho = c.checked;
    n.editada = Date.now();
    planearSiExamen(n);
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
    if (b.dataset.nuevo === "voz") return nuevaNotaDeVoz();
    if (b.dataset.nuevo === "escanear") return nuevaNotaEscaneada();
    if (b.dataset.nuevo === "mano") return nuevaNotaAMano();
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
  $("edTexto").addEventListener("input", e => { actual.cuerpo = e.target.value; if (window.ucoralRico) actual.formato = window.ucoralRico.html(e.target.value); cambio(); });

  // Entrega y recordatorio
  $("edFechaLimite").addEventListener("change", e => { actual.fecha = deCampo(e.target.value); pintarRecordarTexto(); cambio(); });
  $("edClase").addEventListener("change", e => { actual.clase = e.target.value; cambio(); });
  $("edAvance").addEventListener("change", e => { actual.avance = e.target.value; pintarRecordarTexto(); cambio(); });
  $("edRecordar").addEventListener("change", e => {
    const v = e.target.value;
    actual.antes = null; actual.recordar = null;
    if (v.startsWith("a")) actual.antes = Number(v.slice(1));
    else if (v === "manana") { actual.recordar = inicioDia(Date.now(), 1) + 8 * 3600000; }
    else if (v === "fijo") { const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); actual.recordar = d.getTime(); }
    pintarRecordar();
    if (v === "fijo") $("edRecordarFecha").focus();
    cambio();
    if (v && permisoAvisos() === "default") activarAvisos();
  });
  $("edRecordarFecha").addEventListener("change", e => { actual.recordar = deCampo(e.target.value); if (!actual.recordar) pintarRecordar(); else pintarRecordarTexto(); cambio(); });
  $("edRecordarTexto").addEventListener("click", e => { if (e.target.closest("[data-activar-avisos]")) activarAvisos(); });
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
  $("edItems").addEventListener("change", e => { const f = e.target.closest('input[type="date"]'); const i = f && actual.items.find(x => x.id === f.closest("li").dataset.item); if (i) { i.fecha = deFecha(f.value); i.plan = false; cambio(); } });
  $("edItems").addEventListener("input", e => {
    if (e.target.type === "date") return;
    const li = e.target.closest("li");
    const i = actual.items.find(x => x.id === li.dataset.item);
    if (e.target.type === "checkbox") { i.hecho = e.target.checked; planearSiExamen(actual); refrescarFechasItems(); cambio(); li.querySelector('input[type="text"]').classList.toggle("hecho", i.hecho); }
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
    // Una clase tiene que terminar después de empezar
    for (const c of borrador.clases) {
      const fin = $("dmClases").querySelector(`[data-id="${c.id}"] [data-campo="fin"]`);
      if (!c.inicio || !c.fin || c.fin <= c.inicio) { fin.setCustomValidity("La clase tiene que terminar después de empezar."); fin.reportValidity(); return; }
    }
    $("dlgMateria").close();
    guardarMateriaDesdeDialogo();
  });
  // Filas de clases y calificaciones
  $("dmAgregarClase").addEventListener("click", agregarClase);
  $("dmAgregarCalif").addEventListener("click", agregarCalif);
  $("dmCatRapidas").addEventListener("click", e => {
    const b = e.target.closest("[data-cat]");
    if (!b || borrador.categorias.length >= 12) return;
    const k = { id: nuevoId(), nombre: b.dataset.cat, peso: null };
    borrador.categorias.push(k);
    pintarCategoriasDialogo(k.id, k.nombre ? "peso" : "nombre");
  });
  for (const [caja, lista, pintarlo] of [["dmClases", "clases", pintarClasesDialogo], ["dmCalifs", "califs", pintarCalifsDialogo], ["dmCategorias", "categorias", pintarCategoriasDialogo]]) {
    $(caja).addEventListener("input", e => {
      const fila = e.target.closest("[data-id]");
      const it = fila && borrador[lista].find(x => x.id === fila.dataset.id);
      if (!it || !e.target.dataset.campo) return;
      it[e.target.dataset.campo] = e.target.dataset.campo === "dia" ? Number(e.target.value) : e.target.value;
      if (lista === "clases") e.target.closest(".fila-clase").querySelector('[data-campo="fin"]').setCustomValidity("");
      if (lista === "califs") pintarPromedioDialogo();
      if (lista === "categorias" && e.target.dataset.campo === "nombre") { pintarCategoriasRapidas(); pintarCalifsDialogo(); }
      else if (lista === "categorias") pintarPromedioDialogo();
    });
    $(caja).addEventListener("change", e => { if (e.target.tagName === "SELECT") e.target.dispatchEvent(new Event("input", { bubbles: true })); });
    $(caja).addEventListener("click", e => {
      const b = e.target.closest("[data-quitar-fila]");
      if (!b) return;
      borrador[lista] = borrador[lista].filter(x => x.id !== b.closest("[data-id]").dataset.id);
      pintarlo();
    });
  }
  $("dlgMateria").querySelector("[data-cerrar]").addEventListener("click", () => { $("dlgMateria").close(); materiaEditando = alGuardarMateria = null; });
  $("dmBorrar").addEventListener("click", async () => {
    const m = materiaEditando;
    $("dlgMateria").close();
    materiaEditando = null;
    await borrarMateria(m);
  });

  // Ajustes
  $("btnAjustes").addEventListener("click", () => {
    const t = localStorage.getItem("ucoral.tema") || "auto", c = colorGuardado();
    $("dlgAjustes").querySelectorAll('input[name="tema"]').forEach(r => { r.checked = r.value === t; });
    $("dlgAjustes").querySelectorAll('input[name="color"]').forEach(r => { r.checked = r.value === c; });
    pintarAvisosAjustes();
    pintarAjusteDictado();
    pintarAjusteWidget();
    pintarAjusteApoyo();
    $("dlgAjustes").showModal();
  });
  $("dlgAjustes").addEventListener("change", e => {
    if (e.target.name === "tema") aplicarTema(e.target.value);
    if (e.target.name === "color") aplicarColor(e.target.value);
  });
  pintarBarraSistema();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pintarBarraSistema);
  $("btnExportar").addEventListener("click", exportar);
  $("btnAvisos").addEventListener("click", activarAvisos);
  $("ajPushActivo").addEventListener("change", e => cambiarPush(e.target.checked));
  $("btnProbarAviso").addEventListener("click", async () => {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const op = { ...opcionesAviso("prueba", Date.now(), "Así te llegarán tus recordatorios."), requireInteraction: false };
    try { if (reg) await reg.showNotification("Ucoral", op); else new Notification("Ucoral", op); }
    catch (e) { avisar("No pude mostrar el aviso en este navegador."); }
  });
  $("archivoImportar").addEventListener("change", async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (f) { $("dlgAjustes").close(); await importar(f); }
  });
  $("archivoRevisar").addEventListener("change", async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (f) await revisarCopia(f);
  });
  $("copiaCifrar").addEventListener("change", () => {
    $("copiaClaves").hidden = !$("copiaCifrar").checked;
    estadoCopia("");
    if ($("copiaCifrar").checked) $("copiaClave1").focus();
  });
  $("ccCancelar").addEventListener("click", () => $("dlgClaveCopia").close());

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
  // (primero lo que escribiste a mano, que pasa a su apunte; el teléfono puede cerrar Ucoral en cuanto cambias de app)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState !== "hidden") return; guardarMano(); if (actual) guardarActual(); });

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
  // «antes»: lo que había al empezar a sincronizar. Se queda lo de aquí si está abierto, si es la misma versión o si lo
  // cambiaste mientras se sincronizaba; si no, va lo que salió de juntar, aunque su fecha sea más vieja (el otro aparato
  // pudo tener el reloj atrasado). Sin «antes», como siempre: solo entra lo más nuevo.
  async aplicar(unido, antes = null) {
    const abierta = actual ? actual.id : null;
    let cambio = false;
    const locales = new Map(estado.notas.map(n => [n.id, n]));
    const alEmpezar = new Map((antes ? antes.notas : []).map(n => [n.id, n.editada || 0]));
    const notas = [], guardar = [];
    for (const crudo of unido.notas) {
      const ya = locales.get(crudo.id);
      const seQueda = ya && (crudo.id === abierta || (crudo.editada || 0) === (ya.editada || 0) ||
        (alEmpezar.has(ya.id) ? alEmpezar.get(ya.id) !== (ya.editada || 0) : (crudo.editada || 0) < (ya.editada || 0)));
      if (seQueda) { notas.push(ya); continue; }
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
      if (quitar.length) { await Almacen.borrarVarias("notas", quitar); limpiarGrabacionesSueltas(estado.notas); }
    }
    const materias = new Map(), guardarM = [];
    for (const m of unido.materias) {
      const ya = estado.materias.get(m.id);
      if (ya && (m.editada || 0) <= (ya.editada || 0)) { materias.set(ya.id, ya); continue; }
      const limpia = limpiarMateria(m);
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
    if (cambio) { pintar(); revisarRecordatorios(); }
  },

  async borrarTodo() {
    estado.notas = []; estado.materias = new Map(); estado.bajas = {};
    estado.materia = null; estado.etiqueta = null; estado.vista = "todo";
    await Promise.all([Almacen.vaciar("notas"), Almacen.vaciar("materias"), Almacen.borrar("meta", "bajas"), limpiarGrabacionesSueltas([])]);
    pintar();
  },

  avisar: (...a) => avisar(...a),
  confirmar: (...a) => confirmar(...a)
};

// ---------- Una nota que te compartieron (ver.html → «Guardar en mis apuntes») ----------
// Llega por IndexedDB (no cabe en la dirección y no debe pasar por ningún servidor). Va a la materia con el mismo nombre, si la tienes.
async function recibirNota() {
  const r = await Almacen.obtener("meta", "recibida").catch(() => null);
  if (!r) return;
  await Almacen.borrar("meta", "recibida").catch(() => {});
  if (!r.nota || !(Date.now() - r.hora < 30 * 60000)) return;
  const x = limpiarRecibido(r.nota);
  const m = x.materia ? [...estado.materias.values()].find(m => !m.archivada && sinAcentos(m.nombre).trim() === sinAcentos(x.materia).trim()) : null;
  const extra = { titulo: x.titulo, cuerpo: x.cuerpo, fotos: x.fotos, hojas: x.hojas, fecha: x.fecha, clase: x.clase, materia: m ? m.id : null, etiquetas: [] };
  if (x.formato) extra.formato = x.formato;
  if (x.items.length) extra.items = x.items.map(i => ({ id: nuevoId(), texto: i.texto, hecho: i.hecho, fecha: i.fecha }));
  if (!extra.fotos.length) delete extra.fotos;
  if (!extra.hojas.length) delete extra.hojas;
  const nota = crear(x.tipo, extra);
  await guardarNota(nota);
  pintar();
  abrirEditor(nota);
  avisar(m ? `Guardé la nota que te compartieron en «${m.nombre}».` : "Guardé la nota que te compartieron en tus apuntes.");
}

// ---------- Arranque ----------
async function iniciar() {
  $("version").textContent = "versión " + VERSION;
  conectar();
  iniciarCaptura({ actualizar: () => actual, cambiar: cambio, avisar, confirmar, escanear: (n, i) => abrirEscaner(n, n.fotos[i], i) });
  iniciarEscaner({ actualizar: () => actual, avisar, agregarFoto: agregarFotoEscaneada, agregarTexto: agregarTextoEscaneado, esLista: n => !(TIPOS[n.tipo] || TIPOS.apunte).texto, nativa: esNativa() });
  iniciarMano({ avisar, guardar: guardarHojas, alLeer: n => guardarHojas(n), alEmpezar: n => { if (actual === n && !$("dlgMano").open) pintarHojas(n); }, alCerrar: n => { if (actual === n) { pintarHojas(n); $("edMano").focus(); } } });
  iniciarGrabadora({ actualizar: () => actual, cambiar: cambio, avisar, confirmar, notas: () => estado.notas, guardar: n => { n.editada = Date.now(); return guardarNota(n); } });
  iniciarAvisosNativos({ notas: () => estado.notas, materias: () => estado.materias });
  iniciarResumen({ actualizar: () => actual, cambiar: cambio, avisar });
  iniciarCompartir({ actualizar: () => actual, cambiar: cambio, avisar, materiaDe: n => { const m = estado.materias.get(n.materia); return m ? m.nombre : ""; } });
  iniciarExportar({ notas: () => estado.notas, encabezado: m => [m.profesor, ...resumenClases(m)] });
  try { await cargar(); } catch (e) { console.error(e); avisar("No pude abrir tus apuntes guardados en este navegador."); }
  pintar();
  setTimeout(leerHojasPendientes, 5000);
  // Atajos del ícono instalado: «Nuevo apunte» y «Nuevos pendientes»
  const pedido = new URLSearchParams(location.search).get("nuevo");
  if (pedido && TIPOS[pedido] && !TIPOS[pedido].oculto) { history.replaceState(null, "", location.pathname); abrirEditor(crear(pedido), true); }
  const compartido = leerCompartido();
  if (compartido) { const nota = crear("apunte", compartido); guardarNota(nota); abrirEditor(nota, true); }
  // Una nota que te compartieron con clave: «Guardar en mis apuntes» en ver.html la deja aquí
  if (new URLSearchParams(location.search).has("recibir")) { history.replaceState(null, "", location.pathname); recibirNota().catch(e => console.error(e)); }
  // Materias en equipo: lo de tus compañeros llega al abrir Ucoral, al volver a ella y cada 5 minutos
  iniciarEquipo({
    notas: () => estado.notas, materias: () => estado.materias, bajas: () => estado.bajas, abierta: () => actual ? actual.id : null,
    agregarNotas: ns => { estado.notas.push(...ns); },
    guardarNotas: ns => Almacen.guardarVarias("notas", ns).then(cambioNube).then(avisarCambio).catch(errorDeGuardado),
    agregarMateria: m => { estado.materias.set(m.id, m); },
    guardarMateria,
    alCambiar: () => { pintar(); if (actual) pintarSelectMateria(); revisarRecordatorios(); },
    irAMateria: m => { estado.materia = m.id; estado.vista = "todo"; pintar(); window.scrollTo(0, 0); },
    avisar, confirmar
  });
  // Un enlace de invitación a un equipo (lo que va después del # no sale de tu aparato)
  const invitacion = leerInvitacion(location.hash);
  if (invitacion) { history.replaceState(null, "", location.pathname + location.search); abrirInvitacion(invitacion); }
  // El widget «Hoy» de la pantalla de inicio (app de Android): se le pasa tu día y lo que tocas ahí llega aquí
  iniciarWidget({ datos: () => ({ notas: estado.notas, materias: estado.materias, semana: refSemana() }), hacer: accionWidget, avisar });
  // Al tocar un recordatorio
  const abrirPorId = id => { const n = estado.notas.find(x => x.id === id && !x.borrada); if (n && !actual) abrirEditor(n); };
  const pedidoAbrir = new URLSearchParams(location.search).get("abrir");
  if (pedidoAbrir) { history.replaceState(null, "", location.pathname); abrirPorId(pedidoAbrir); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.abrir) abrirPorId(e.data.abrir); });
  iniciarRecordatorios({ notas: () => estado.notas.filter(n => !esArchivada(n)), materias: () => estado.materias }, tocan => {
    const n = tocan[0];
    const { titulo } = textoAviso(n, estado.materias);
    // Un recordatorio se queda a la vista más tiempo que los demás avisos
    avisar(tocan.length === 1 ? "Recordatorio: " + titulo : `Tienes ${tocan.length} recordatorios. El primero: ${titulo}`, "Abrir", () => abrirPorId(n.id), 20000);
    pintar();
  }, horasCambiaron);
  // El panel de «Hoy» y lo que se vence se actualizan solos
  setInterval(() => { if (!document.querySelector("dialog[open]") && document.visibilityState === "visible" && !$("lista").contains(document.activeElement)) pintar(); }, 60000);
  anchoCompu.addEventListener("change", () => { if (estado.vista === "horario") pintarLista(); });
  document.documentElement.dataset.listo = "1";
  iniciarCuenta(puente).catch(e => console.warn("Cuenta:", e));
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("Sin modo sin conexión:", e));
  }
}

window.Ucoral = { estado, VERSION };
iniciar();

// ---------- Importar calendario (.ics): agrega entregas y horario; nunca borra nada ----------
$("icsElegir").addEventListener("click", () => $("icsArchivo").click());
$("icsArchivo").addEventListener("change", async e => {
  const archivo = e.target.files[0];
  e.target.value = "";
  if (archivo) await importarIcs(archivo);
});

async function importarIcs(archivo) {
  const eventos = parsearIcs(await archivo.text());
  if (!eventos.length) return avisar("No encontré eventos en ese archivo.");
  const porNombre = new Map([...estado.materias.values()].map(m => [sinAcentos(m.nombre), m]));
  const nuevasMaterias = new Map();
  const usados = new Set([...estado.materias.values()].map(m => m.color));
  const materiaDe = nombre => {
    const clave = sinAcentos(nombre);
    if (porNombre.has(clave)) return porNombre.get(clave);
    if (!nuevasMaterias.has(clave)) {
      const color = (COLORES.find(c => !usados.has(c.id)) || COLORES[0]).id;
      usados.add(color);
      nuevasMaterias.set(clave, nuevaMateria(nombre, color));
    }
    return nuevasMaterias.get(clave);
  };
  const porOrigen = new Map(estado.notas.filter(n => n.origen).map(n => [n.origen, n]));
  const planClases = new Map(), notasNuevas = [], fechas = [], vistos = new Set();
  for (const ev of eventos) {
    const m = materiaDe(ev.materia);
    if (ev.dias) {
      const planeadas = planClases.get(m.id) || [];
      for (const dia of ev.dias) {
        const c = { dia, inicio: ev.inicio, fin: ev.fin, salon: ev.salon };
        if ([...m.clases, ...planeadas].some(x => x.dia === c.dia && x.inicio === c.inicio && x.fin === c.fin)) continue;
        planeadas.push({ id: nuevoId(), ...c });
      }
      planClases.set(m.id, planeadas);
    } else {
      if (vistos.has(ev.uid)) continue;
      vistos.add(ev.uid);
      const existente = porOrigen.get("ics:" + ev.uid);
      if (existente) { if (existente.fecha !== ev.fecha) fechas.push([existente, ev.fecha]); }
      else notasNuevas.push(nuevaNota("entrega", { titulo: ev.titulo, fecha: ev.fecha, clase: ev.clase, materia: m.id, origen: "ics:" + ev.uid, antes: 1440 }));
    }
  }
  const clasesNuevas = [...planClases.values()].reduce((s, l) => s + l.length, 0);
  if (!clasesNuevas && !notasNuevas.length && !fechas.length) return avisar("Ya tenías todo lo de ese calendario.");
  const muestra = notasNuevas.slice(0, 5).map(n => `\n· ${n.titulo || "Sin título"}: ${fechaLimite(n.fecha)}`).join("");
  const mas = notasNuevas.length > 5 ? `\n… y ${notasNuevas.length - 5} más` : "";
  const resumen = `Entregas nuevas: ${notasNuevas.length}. Fechas que cambian: ${fechas.length}. Clases nuevas: ${clasesNuevas}. Materias nuevas: ${nuevasMaterias.size}. No se borra nada.${muestra}${mas}`;
  if (!(await confirmar("Importar calendario", resumen, "Importar"))) return;
  for (const m of nuevasMaterias.values()) estado.materias.set(m.id, m);
  for (const [id, clases] of planClases) estado.materias.get(id).clases.push(...clases);
  for (const [n, fecha] of fechas) { n.fecha = fecha; n.editada = Date.now(); }
  for (const n of notasNuevas) estado.notas.push(n);
  const tocadas = new Set([...planClases.keys(), ...[...nuevasMaterias.values()].map(m => m.id)]);
  await Promise.all([...tocadas].map(id => guardarMateria(estado.materias.get(id))));
  await Promise.all([...fechas.map(([n]) => n), ...notasNuevas].map(n => guardarNota(n)));
  pintar();
  avisar(`Listo: ${notasNuevas.length} entregas y ${clasesNuevas} clases.`);
}

// Repetir: al cambiar la opción se guarda en la entrega
$("edRepetir").addEventListener("change", () => { actual.repetir = Number($("edRepetir").value) || null; cambio(); });
// Saltar esta vez: la entrega pasa a su siguiente fecha sin marcarla, así la serie sigue igual
$("edSaltar").addEventListener("click", () => { if (!actual.repetir || !actual.fecha) return; actual.fecha = siguienteFecha(actual.fecha, actual.repetir); actual.editada = Date.now(); (actual.items || []).forEach(i => { if (i.fecha) i.fecha = siguienteFecha(i.fecha, actual.repetir); }); $("edFechaLimite").value = aCampo(actual.fecha); cambio(); avisar(`Saltada. Lo siguiente vence ${fechaLimite(actual.fecha)}.`); });

// ---------- Horario desde una foto (se lee en tu aparato; revisas cada fila antes de guardar) ----------
const filaFoto = (c = { nombre: "", dia: 1, inicio: "07:00", fin: "09:00", salon: "" }) => `<div class="df-fila">
  <input data-campo="nombre" list="dfMaterias" value="${escapar(c.nombre)}" placeholder="Materia" aria-label="Materia" maxlength="60">
  <select data-campo="dia" aria-label="Día">${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}"${d === c.dia ? " selected" : ""}>${DIAS[d]}</option>`).join("")}</select>
  <input data-campo="inicio" type="time" value="${c.inicio}" aria-label="Empieza">
  <input data-campo="fin" type="time" value="${c.fin}" aria-label="Termina">
  <input data-campo="salon" value="${escapar(c.salon || "")}" placeholder="Salón" aria-label="Salón" maxlength="40">
  <button type="button" class="icono" data-quitar-fila-foto aria-label="Quitar clase">${icono("i-cerrar")}</button>
</div>`;

$("fotoElegir").addEventListener("click", () => abrirFoto());
$("dfElegir").addEventListener("click", () => $("dfArchivo").click());
$("dfAgregar").addEventListener("click", () => $("dfFilas").insertAdjacentHTML("beforeend", filaFoto()));
$("dfFilas").addEventListener("click", e => { const b = e.target.closest("[data-quitar-fila-foto]"); if (b) b.closest(".df-fila").remove(); });
$("dfGuardar").addEventListener("click", guardarHorarioFoto);
$("dfArchivo").addEventListener("change", async e => {
  const archivo = e.target.files[0];
  e.target.value = "";
  if (!archivo) return;
  $("dfEstado").textContent = "Leyendo la foto… Tarda unos segundos. La primera vez se descarga el lector de texto.";
  try {
    const clases = parsearHorario(await leerPalabras(await reducirFoto(archivo)));
    $("dfFilas").innerHTML = clases.map(c => filaFoto(c)).join("");
    $("dfEstado").textContent = clases.length
      ? `Encontré ${clases.length} clases. Revísalas antes de guardar: corrige lo que no esté bien y quita lo que sobre.`
      : "No encontré clases en la foto. Puedes escribirlas con «Agregar clase».";
  } catch {
    $("dfEstado").textContent = "No pude leer la foto. Revisa tu conexión (la primera vez se descarga el lector) o escribe las clases a mano.";
  }
});

function abrirFoto() {
  $("dfFilas").innerHTML = "";
  $("dfEstado").textContent = "Elige una foto de tu horario. Se lee en tu aparato: la foto no se sube a ningún lado.";
  $("dfMaterias").innerHTML = materiasOrdenadas().map(m => `<option value="${escapar(m.nombre)}">`).join("");
  $("dlgFoto").showModal();
}

async function guardarHorarioFoto() {
  const filas = [...$("dfFilas").querySelectorAll(".df-fila")].map(f => ({
    nombre: f.querySelector('[data-campo="nombre"]').value.trim(),
    dia: Number(f.querySelector('[data-campo="dia"]').value),
    inicio: f.querySelector('[data-campo="inicio"]').value,
    fin: f.querySelector('[data-campo="fin"]').value,
    salon: f.querySelector('[data-campo="salon"]').value.trim()
  })).filter(c => c.nombre && c.inicio && c.fin && c.fin > c.inicio);
  if (!filas.length) return avisar("No hay clases válidas para guardar.");
  const porNombre = new Map([...estado.materias.values()].map(m => [sinAcentos(m.nombre), m]));
  const tocadas = new Set();
  let agregadas = 0;
  for (const c of filas) {
    const clave = sinAcentos(c.nombre);
    let m = porNombre.get(clave);
    if (!m) {
      const usados = new Set([...estado.materias.values()].map(x => x.color));
      m = nuevaMateria(c.nombre, (COLORES.find(k => !usados.has(k.id)) || COLORES[0]).id);
      estado.materias.set(m.id, m);
      porNombre.set(clave, m);
    }
    if (m.clases.some(x => x.dia === c.dia && x.inicio === c.inicio && x.fin === c.fin)) continue;
    m.clases.push({ id: nuevoId(), dia: c.dia, inicio: c.inicio, fin: c.fin, salon: c.salon });
    tocadas.add(m.id);
    agregadas++;
  }
  await Promise.all([...tocadas].map(id => guardarMateria(estado.materias.get(id))));
  $("dlgFoto").close();
  pintar();
  avisar(`Listo: ${agregadas} clases guardadas.`);
}

// ---------- Lectura en voz alta con voz propia (no usa las voces del navegador) ----------
let leyendo = false;
$("vozDescargar").addEventListener("click", async () => {
  const b = $("vozDescargar");
  b.disabled = true;
  $("vozEstado").textContent = `Descargando la voz (${VOZ.mb} MB, solo la primera vez)… 0%`;
  try {
    await descargarVoz(pct => { $("vozEstado").textContent = `Descargando la voz (${VOZ.mb} MB, solo la primera vez)… ${pct}%`; });
    $("vozEstado").textContent = "Voz lista en tu aparato. No depende de las voces del navegador.";
    b.hidden = true;
  } catch {
    $("vozEstado").textContent = "No pude descargar la voz. Revisa tu conexión e inténtalo de nuevo.";
    b.disabled = false;
  }
});
let vozTiempo = null;
function avisoVoz(texto, durMs = 4000) {
  const e = $("edEstado");
  e.textContent = texto;
  clearTimeout(vozTiempo);
  if (durMs) vozTiempo = setTimeout(() => { if (e.textContent === texto) e.textContent = ""; }, durMs);
}
$("edEscuchar").addEventListener("click", async () => {
  if (leyendo) { detener(); return; }
  const texto = [actual.titulo, actual.cuerpo, ...(actual.items || []).map(i => i.texto)].filter(x => x && x.trim()).join(". ");
  if (!texto.trim()) return avisoVoz("Esta nota no tiene texto para leer.", 4000);
  try {
    avisoVoz("Preparando la voz…", 0);
    if (!(await vozDescargada())) return avisoVoz("Primero descarga la voz en Ajustes (sección «Voz para leer en voz alta»).", 8000);
  } catch { return avisoVoz("No pude cargar la voz. Revisa tu conexión e inténtalo de nuevo.", 8000); }
  if (!$("editor").open) return avisoVoz("", 0);
  leyendo = true;
  $("edEscuchar").setAttribute("aria-pressed", "true");
  avisoVoz("Leyendo… toca el botón otra vez para parar.", 0);
  try { await leer(texto); avisoVoz("", 0); } catch { avisoVoz("No pude leer la nota en voz alta.", 8000); }
  leyendo = false;
  $("edEscuchar").setAttribute("aria-pressed", "false");
});
$("editor").addEventListener("close", () => { detener(); leyendo = false; $("edEscuchar").setAttribute("aria-pressed", "false"); });
