// Guardar un archivo o imprimir. En el navegador: la descarga de siempre y la ventana de imprimir.
// En la app de Android el WebView no hace ninguna de las dos, así que pasan por el plugin UcoralArchivos
// (scripts/android/java/ArchivosPlugin.java): «Guardar como» para que elijas dónde, y la ventana de imprimir de Android.
// Lo usan la copia de seguridad, exportar una materia, el PDF de un apunte, las notas de voz y las hojas a mano.

export const SIN_PLUGIN = "En esta versión de la app todavía no se pueden guardar archivos. Actualiza la app o usa Ucoral en el navegador.";
export const SIN_PDF = "En esta versión de la app todavía no se puede hacer el PDF. Actualiza la app o usa Ucoral en el navegador.";
export const enApp = () => !!(typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.());
const plugin = () => enApp() ? window.Capacitor.Plugins?.UcoralArchivos || null : null;

const base64DeBlob = blob => new Promise((ok, mal) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).slice(String(r.result).indexOf(",") + 1));
  r.onerror = () => mal(r.error);
  r.readAsDataURL(blob);
});

// → { guardado: true } o { guardado: false, motivo: "sin-plugin" | "cancelado" }. Si el teléfono no pudo escribirlo, lanza un error.
export async function guardarArchivo(datos, nombre, tipo) {
  const blob = datos instanceof Blob ? datos : new Blob([datos], { type: tipo });
  if (enApp()) {
    const p = plugin();
    if (!p || !p.guardar) return { guardado: false, motivo: "sin-plugin" };
    // Android elige la app y la extensión por el tipo: sin «;codecs=…» (las notas de voz lo traen)
    const r = await p.guardar({ nombre, tipo: String(tipo || blob.type || "application/octet-stream").split(";")[0].trim(), datos: await base64DeBlob(blob) });
    return r && r.guardado ? { guardado: true } : { guardado: false, motivo: "cancelado" };
  }
  // El enlace va dentro de la ventana abierta (si hay una): con una ventana modal, lo de afuera queda inerte
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  ([...document.querySelectorAll("dialog[open]")].pop() || document.body).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return { guardado: true };
}

// Imprime la hoja para imprimir (#imprimible, ver css/compartir.css) ya llena. → { ok: true } o { ok: false, motivo: "sin-plugin" }
export async function imprimirPagina(nombre) {
  if (enApp()) {
    const p = plugin();
    if (!p || !p.imprimir) return { ok: false, motivo: "sin-plugin" };
    await p.imprimir({ nombre: String(nombre || "Ucoral") });
    return { ok: true };
  }
  window.print();
  return { ok: true };
}
