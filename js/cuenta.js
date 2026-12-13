// Tu cuenta: entrar con Google, frase secreta y sincronizar con tu Drive (cifrado).
// app.js le pasa un «puente» para leer y cambiar los apuntes sin que este archivo conozca la pantalla de la lista.
import * as Nube from "./nube.js";
import { Almacen } from "./almacen.js";
import { ITERACIONES, nuevaSal, derivarClave, cifrar, descifrar } from "./cifrado.js";
import { fusionar, podarBajas, versionesTras, versionesLeidas, baseParaJuntar, hayQueSubir, conMarca, trasSubir } from "./fusion.js";

const $ = id => document.getElementById(id);
const MIN_FRASE = 8;

let puente = null;
let cuenta = null;           // { id:"cuenta", correo, sal, iteraciones, clave, archivo, ultima, versiones, aparato, marca, historial }
let estado = "apagada";      // apagada · conectando · al-dia · sincronizando · pendiente · reconectar · sin-red · error · frase
let enCurso = null, otraVez = false, espera = null;
let remotoPendiente = null;  // { id, contenido } mientras se pide la frase
let correoPendiente = "";

const TEXTOS = {
  apagada: ["Sin cuenta", "Tus apuntes solo están en este aparato. Toca para guardarlos en tu Drive."],
  conectando: ["Conectando…", "Conectando con tu Drive…"],
  "al-dia": ["Al día", "Tus apuntes están guardados en tu Drive."],
  sincronizando: ["Guardando…", "Guardando en tu Drive…"],
  pendiente: ["Por guardar", "Hay cambios que se guardarán en tu Drive en unos segundos."],
  reconectar: ["Toca para guardar", "Toca para volver a conectar con Google y guardar tus cambios."],
  "sin-red": ["Sin internet", "Sin internet: tus cambios se guardan aquí y se suben al volver la conexión."],
  error: ["Error", "No se pudo guardar en tu Drive. Toca para ver qué pasó."],
  frase: ["Falta tu frase", "Escribe tu frase secreta para abrir tus apuntes de la nube."]
};

function ponerEstado(nuevo, detalle = "") {
  estado = nuevo;
  const b = $("btnNube");
  b.dataset.estado = nuevo;
  $("nubeTexto").textContent = TEXTOS[nuevo][0];
  b.setAttribute("aria-label", "Tu cuenta: " + TEXTOS[nuevo][1]);
  b.title = TEXTOS[nuevo][1];
  if ($("dlgCuenta").open) pintarDialogo(detalle);
}

// Para la marca de este aparato y de cada subida (ver js/fusion.js)
const aleatorio = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");

// ---------- Lo guardado en el aparato ----------
async function guardarCuenta() { await Almacen.guardar("meta", cuenta); }

export async function cargarBajas() {
  const r = await Almacen.obtener("meta", "bajas");
  return (r && r.mapa) || {};
}
export async function guardarBajas(mapa) { await Almacen.guardar("meta", { id: "bajas", mapa }); }

// ---------- Sincronizar ----------
export function cambio() {
  if (!cuenta) return;
  if (estado !== "sincronizando") ponerEstado(navigator.onLine ? "pendiente" : "sin-red");
  clearTimeout(espera);
  espera = setTimeout(() => sincronizar(), 2500);
}

export async function sincronizar({ conGesto = false } = {}) {
  if (!cuenta || !cuenta.clave) return;
  if (enCurso) { otraVez = true; return enCurso; }
  enCurso = (async () => {
    clearTimeout(espera);
    if (!navigator.onLine) { ponerEstado("sin-red"); return; }
    try {
      if (!Nube.conectado()) {
        ponerEstado("conectando");
        try { await Nube.pedirPermiso({ silencioso: !conGesto, pista: cuenta.correo }); }
        catch (e) { ponerEstado("reconectar"); return; }
      }
      ponerEstado("sincronizando");
      let id = cuenta.archivo || await Nube.buscarArchivo();
      let contenido = id ? await Nube.leer(id) : null;
      if (!contenido && cuenta.archivo) { id = await Nube.buscarArchivo(); contenido = id ? await Nube.leer(id) : null; }
      let remoto = null;
      if (contenido) {
        if (contenido.sal !== cuenta.sal) {
          // La nube se creó de nuevo con otra frase (desde otro aparato)
          remotoPendiente = { id, contenido };
          cuenta.clave = null;
          await guardarCuenta();
          ponerEstado("frase");
          return;
        }
        try { remoto = await descifrar(cuenta.clave, contenido); }
        catch (e) { remotoPendiente = { id, contenido }; ponerEstado("frase"); return; }
      }
      // «versiones»: lo que este aparato tenía de cada apunte la última vez; así se sabe qué cambió de cada lado.
      // Si otro aparato subió encima de lo último mío sin verlo, la base es la de antes (ver js/fusion.js)
      if (!cuenta.aparato) cuenta.aparato = aleatorio();
      const local = puente.datos(), base = baseParaJuntar(cuenta, remoto);
      const { conflictos, ...unido } = fusionar(local, remoto, base);
      unido.bajas = podarBajas(unido.bajas);
      await puente.aplicar(unido, local);
      const ahora = puente.datos();   // antes de subir: lo que cambies mientras, cuenta como cambio
      const versiones = versionesTras(unido, local, ahora);
      let marca = null;
      if (hayQueSubir(cuenta, remoto, unido)) {
        marca = aleatorio();
        const cifrado = await cifrar(cuenta.clave, { app: "ucoral", version: 1, ...conMarca(unido, remoto, cuenta.aparato, marca) });
        const sobre = { app: "ucoral", formato: 1, sal: cuenta.sal, iteraciones: cuenta.iteraciones, ...cifrado };
        if (id) await Nube.actualizar(id, sobre).catch(async e => { if (e.codigo === 404) id = await Nube.crear(sobre); else throw e; });
        else id = await Nube.crear(sobre);
      }
      cuenta.archivo = id;
      cuenta.ultima = Date.now();
      Object.assign(cuenta, marca ? trasSubir(cuenta, remoto, marca, versiones, versionesLeidas(remoto, unido, ahora, base)) : { versiones });
      await guardarCuenta();
      ponerEstado("al-dia");
      if (conflictos) puente.avisar(conflictos === 1
        ? "Un apunte se cambió en dos aparatos a la vez: guardé las dos versiones (la otra dice «otra versión»)."
        : `${conflictos} apuntes se cambiaron en dos aparatos a la vez: guardé las dos versiones (las otras dicen «otra versión»).`);
    } catch (e) {
      console.warn("Sincronizar:", e);
      if (e.codigo === 401) ponerEstado("reconectar");
      else if (!navigator.onLine) ponerEstado("sin-red");
      else ponerEstado("error", e.codigo ? "Google respondió con un error (" + e.codigo + "). Vuelve a intentar en un rato." : "Revisa tu conexión y vuelve a intentar.");
    }
  })();
  try { await enCurso; } finally {
    enCurso = null;
    if (otraVez) { otraVez = false; sincronizar(); }
  }
}

// ---------- Ventana «Tu cuenta» ----------
function mostrarSeccion(nombre) {
  document.querySelectorAll("#dlgCuenta [data-seccion]").forEach(s => { s.hidden = s.dataset.seccion !== nombre; });
}

function pintarDialogo(detalle = "") {
  $("cuError").textContent = "";
  if (!cuenta && !correoPendiente) {
    mostrarSeccion("intro");
    // En la app de Android, Google no deja entrar en una ventana dentro de la app: falta su inicio de sesión del teléfono
    const soloWeb = !!window.Capacitor?.isNativePlatform?.();
    $("cuEntrar").disabled = !Nube.configurado() || soloWeb;
    $("cuSinConfigurar").hidden = Nube.configurado() || soloWeb;
    $("cuSoloWeb").hidden = !soloWeb;
    $("cuFraseCambio").hidden = estado !== "frase";
    return;
  }
  if (!cuenta || !cuenta.clave) {
    const correo = (cuenta && cuenta.correo) || correoPendiente;
    document.querySelectorAll("#dlgCuenta .cu-correo").forEach(e => { e.textContent = correo; });
    mostrarSeccion(remotoPendiente ? "pedir" : "crear");
    return;
  }
  mostrarSeccion("lista");
  document.querySelectorAll("#dlgCuenta .cu-correo").forEach(e => { e.textContent = cuenta.correo; });
  $("cuEstado").textContent = TEXTOS[estado][1] + (detalle ? " " + detalle : "");
  $("cuEstado").dataset.estado = estado;
  $("cuUltima").textContent = cuenta.ultima ? "Última vez guardado: " + new Date(cuenta.ultima).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "";
  $("cuSalirOpciones").hidden = true;
}

function abrirDialogo() {
  pintarDialogo();
  $("dlgCuenta").showModal();
}

function error(texto) { $("cuError").textContent = texto; }

async function entrar() {
  error("");
  $("cuEntrar").disabled = true;
  try {
    await Nube.pedirPermiso();
    correoPendiente = await Nube.correo().catch(() => "");
    const id = await Nube.buscarArchivo();
    const contenido = id ? await Nube.leer(id) : null;
    remotoPendiente = contenido ? { id, contenido } : null;
    pintarDialogo();
    (remotoPendiente ? $("cuFrase") : $("cuFrase1")).focus();
  } catch (e) {
    const m = e.message;
    error(m === "popup_failed_to_open" ? "El navegador bloqueó la ventana de Google. Vuelve a tocar el botón."
      : m === "popup_closed" || m === "cancelado" || m === "access_denied" ? "No se completó el inicio de sesión."
      : m === "sin-drive" ? "Para guardar en tu Drive, deja marcada la casilla de Google Drive al dar permiso."
      : "No se pudo conectar con Google. Revisa tu internet y vuelve a intentar.");
  } finally { $("cuEntrar").disabled = !Nube.configurado(); }
}

async function crearFrase(e) {
  e.preventDefault();
  const f1 = $("cuFrase1").value, f2 = $("cuFrase2").value;
  if (f1.length < MIN_FRASE) return error(`Tu frase debe tener al menos ${MIN_FRASE} caracteres.`);
  if (f1 !== f2) return error("Las dos frases no son iguales.");
  if (!$("cuEntiendo").checked) return error("Marca la casilla para confirmar que guardarás tu frase.");
  const boton = $("cuCrear");
  boton.disabled = true; boton.textContent = "Preparando…";
  try {
    const sal = nuevaSal();
    const clave = await derivarClave(f1, sal, ITERACIONES);
    cuenta = { id: "cuenta", correo: correoPendiente || (cuenta && cuenta.correo) || "", sal, iteraciones: ITERACIONES, clave, archivo: null, ultima: 0 };
    remotoPendiente = null; correoPendiente = "";
    await guardarCuenta();
    $("cuFrase1").value = $("cuFrase2").value = "";
    ponerEstado("sincronizando");
    pintarDialogo();
    await sincronizar({ conGesto: true });
    puente.avisar("Listo: tus apuntes ya se guardan en tu Drive.");
  } finally { boton.disabled = false; boton.textContent = "Crear frase y guardar"; }
}

async function abrirConFrase(e) {
  e.preventDefault();
  const frase = $("cuFrase").value;
  if (!frase) return error("Escribe tu frase secreta.");
  const boton = $("cuAbrir");
  boton.disabled = true; boton.textContent = "Abriendo…";
  try {
    const { id, contenido } = remotoPendiente;
    const clave = await derivarClave(frase, contenido.sal, contenido.iteraciones || ITERACIONES);
    try { await descifrar(clave, contenido); }
    catch (err) { error("Esa frase no abre tus apuntes. Revisa mayúsculas, acentos y espacios."); return; }
    cuenta = { id: "cuenta", correo: correoPendiente || (cuenta && cuenta.correo) || "", sal: contenido.sal, iteraciones: contenido.iteraciones || ITERACIONES, clave, archivo: id, ultima: 0 };
    remotoPendiente = null; correoPendiente = "";
    await guardarCuenta();
    $("cuFrase").value = "";
    pintarDialogo();
    await sincronizar({ conGesto: true });
    puente.avisar("Listo: ya tienes aquí tus apuntes de la nube.");
  } finally { boton.disabled = false; boton.textContent = "Abrir mis apuntes"; }
}

async function olvideFrase() {
  const ok = await puente.confirmar("¿Empezar de nuevo en la nube?",
    "Sin tu frase nadie puede abrir lo que está en tu Drive, ni siquiera Ucoral. Si sigues, se borra lo de la nube y se reemplaza con lo que hay en este aparato, con una frase nueva. Tus otros aparatos te pedirán la frase nueva.",
    "Borrar la nube y empezar");
  if (!ok) return abrirDialogo();
  try {
    if (!Nube.conectado()) await Nube.pedirPermiso({ pista: (cuenta && cuenta.correo) || correoPendiente });
    await Nube.borrar(remotoPendiente.id);
    if (cuenta) { correoPendiente = cuenta.correo; cuenta = null; await Almacen.borrar("meta", "cuenta"); }
    remotoPendiente = null;
    abrirDialogo();
    $("cuFrase1").focus();
  } catch (e) { abrirDialogo(); error("No se pudo borrar. Vuelve a intentar."); }
}

async function salir(borrarAqui) {
  if (borrarAqui) {
    const ok = await puente.confirmar("¿Salir y borrar de este aparato?",
      "Tus apuntes se quitarán de este aparato. Siguen guardados en tu Drive y vuelven cuando entres de nuevo con tu frase." +
      (estado !== "al-dia" ? " Ojo: hay cambios que todavía no se guardan en tu Drive y se perderán." : ""), "Salir y borrar de aquí");
    if (!ok) return abrirDialogo();
  }
  Nube.cerrarSesion();
  cuenta = null; remotoPendiente = null; correoPendiente = "";
  await Almacen.borrar("meta", "cuenta");
  if (borrarAqui) await puente.borrarTodo();
  if ($("dlgCuenta").open) $("dlgCuenta").close();
  ponerEstado("apagada");
  puente.avisar(borrarAqui ? "Saliste y se borraron los apuntes de este aparato." : "Saliste de tu cuenta. Tus apuntes siguen en este aparato.");
}

async function borrarNube() {
  const ok = await puente.confirmar("¿Borrar tus apuntes de la nube?",
    "Se borra la copia cifrada de tu Drive y sales de tu cuenta. Los apuntes de este aparato no se tocan. Tus otros aparatos dejarán de sincronizarse.",
    "Borrar de la nube");
  if (!ok) return abrirDialogo();
  try {
    if (!Nube.conectado()) await Nube.pedirPermiso({ pista: cuenta.correo });
    const id = cuenta.archivo || await Nube.buscarArchivo();
    if (id) await Nube.borrar(id);
    await salir(false);
    puente.avisar("Se borró la copia de tu Drive. Tus apuntes siguen en este aparato.");
  } catch (e) { abrirDialogo(); error("No se pudo borrar de la nube. Vuelve a intentar."); }
}

// ---------- Arranque ----------
export async function iniciarCuenta(p) {
  puente = p;
  $("btnNube").addEventListener("click", () => {
    if (estado === "reconectar" || estado === "error") { sincronizar({ conGesto: true }); if (estado === "error") abrirDialogo(); return; }
    abrirDialogo();
  });
  $("cuEntrar").addEventListener("click", entrar);
  $("dlgCuenta").addEventListener("input", () => error(""));
  $("cuFormCrear").addEventListener("submit", crearFrase);
  $("cuFormPedir").addEventListener("submit", abrirConFrase);
  $("cuOlvide").addEventListener("click", () => { $("dlgCuenta").close(); olvideFrase(); });
  $("cuSincronizar").addEventListener("click", () => sincronizar({ conGesto: true }));
  $("cuSalir").addEventListener("click", () => { $("cuSalirOpciones").hidden = false; $("cuSalirDejar").focus(); });
  $("cuSalirDejar").addEventListener("click", () => salir(false));
  $("cuSalirBorrar").addEventListener("click", () => { $("dlgCuenta").close(); salir(true); });
  $("cuBorrarNube").addEventListener("click", () => { $("dlgCuenta").close(); borrarNube(); });
  $("cuOtraCuenta").addEventListener("click", () => { Nube.cerrarSesion(); correoPendiente = ""; remotoPendiente = null; pintarDialogo(); });
  document.querySelectorAll("#dlgCuenta [data-ver-frase]").forEach(b => b.addEventListener("click", () => {
    const campos = b.closest("form").querySelectorAll("input[type=password], input[data-frase]");
    const ver = b.getAttribute("aria-pressed") !== "true";
    campos.forEach(c => { c.type = ver ? "text" : "password"; c.dataset.frase = "1"; });
    b.setAttribute("aria-pressed", String(ver));
    b.textContent = ver ? "Ocultar frase" : "Mostrar frase";
  }));

  window.addEventListener("online", () => { if (cuenta) sincronizar(); });
  window.addEventListener("offline", () => { if (cuenta) ponerEstado("sin-red"); });
  document.addEventListener("visibilitychange", () => {
    if (!cuenta || !cuenta.clave) return;
    if (document.visibilityState === "visible") sincronizar();
    else if (estado === "pendiente") sincronizar();
  });
  setInterval(() => { if (cuenta && cuenta.clave && document.visibilityState === "visible" && Nube.conectado()) sincronizar(); }, 3 * 60 * 1000);

  cuenta = (await Almacen.obtener("meta", "cuenta")) || null;
  if (!cuenta) { ponerEstado("apagada"); return; }
  if (!cuenta.clave) {
    // La frase cambió desde otro aparato: hay que volver a entrar y escribir la nueva
    cuenta = null;
    await Almacen.borrar("meta", "cuenta");
    ponerEstado("frase");
    return;
  }
  ponerEstado("conectando");
  sincronizar();
}

export const hayCuenta = () => !!(cuenta && cuenta.clave);
