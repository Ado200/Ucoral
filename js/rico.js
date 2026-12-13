// Editor de texto estilo Word para el cuerpo de las notas.
// El texto plano sigue en #edTexto (campo cuerpo); el formato se guarda como HTML en el campo formato.
(() => {
  const ta = document.getElementById("edTexto");
  if (!ta) return;

  const BLOQUE = /^(P|DIV|H1|H2|H3|LI|BLOCKQUOTE)$/;
  // El formato guardado puede venir de una copia cargada o de otro aparato: solo se deja pasar lo que crea esta barra
  // (sin scripts, imágenes, enlaces ni atributos raros). Se revisa en un documento aparte, que no carga ni ejecuta nada.
  const PERMITIDAS = new Set(["P", "DIV", "BR", "H1", "H2", "H3", "BLOCKQUOTE", "UL", "OL", "LI", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "SUB", "SUP", "SPAN", "FONT", "HR"]);
  const QUITAR = /^(SCRIPT|STYLE|IFRAME|FRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|TITLE|META|LINK|BASE|FORM|INPUT|TEXTAREA|SELECT|BUTTON|IMG|VIDEO|AUDIO|PICTURE|SOURCE|CANVAS)$/;
  const ESTILOS = ["color", "background-color", "font-family", "font-size", "font-weight", "font-style", "text-decoration", "text-decoration-line", "text-align", "margin", "margin-left", "padding", "padding-left", "border"];
  const limpiarHtml = html => {
    const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
    const limpiar = nodo => {
      for (const n of [...nodo.childNodes]) {
        if (n.nodeType === 3) continue;
        const nombre = n.nodeType === 1 ? n.nodeName.toUpperCase() : "";
        if (!nombre || QUITAR.test(nombre)) { n.remove(); continue; }
        limpiar(n);
        if (!PERMITIDAS.has(nombre)) { n.replaceWith(...n.childNodes); continue; }
        const estilos = ESTILOS.map(p => [p, n.style.getPropertyValue(p)]).filter(([, v]) => v && !/url\(|expression|javascript:/i.test(v));
        for (const a of [...n.attributes]) if (!(nombre === "FONT" && ["face", "color", "size"].includes(a.name))) n.removeAttribute(a.name);
        estilos.forEach(([p, v]) => n.style.setProperty(p, v));
      }
    };
    limpiar(doc.body);
    return doc.body.innerHTML;
  };
  const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const textoDe = el => {
    let out = "";
    const recorrer = n => {
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeName === "BR") { out += "\n"; return; }
      n.childNodes.forEach(recorrer);
      if (BLOQUE.test(n.nodeName) && !out.endsWith("\n")) out += "\n";
    };
    recorrer(el);
    return out.replace(/\n+$/, "");
  };

  // Dónde cae un punto del editor (nodo y posición) dentro del texto plano que arma textoDe
  const posicionEn = (el, nodo, offset) => {
    let out = "", hallado = -1;
    const recorrer = n => {
      if (hallado >= 0) return;
      if (n === nodo) {
        if (n.nodeType === 3) { hallado = out.length + offset; return; }
        [...n.childNodes].slice(0, offset).forEach(recorrer);
        if (hallado < 0) hallado = out.length;
        return;
      }
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeName === "BR") { out += "\n"; return; }
      n.childNodes.forEach(recorrer);
      if (BLOQUE.test(n.nodeName) && !out.endsWith("\n")) out += "\n";
    };
    recorrer(el);
    return hallado < 0 ? out.length : hallado;
  };

  const rico = document.createElement("div");
  rico.className = "ed-texto rico";
  rico.contentEditable = "true";
  rico.setAttribute("role", "textbox");
  rico.setAttribute("aria-multiline", "true");
  rico.setAttribute("aria-label", "Texto");

  const barra = document.createElement("div");
  barra.className = "rico-barra";
  barra.setAttribute("role", "toolbar");
  barra.setAttribute("aria-label", "Formato del texto");
  barra.innerHTML = `
    <select data-s="estilo" aria-label="Estilo"><option value="p">Normal</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option><option value="blockquote">Cita</option></select>
    <select data-s="fuente" aria-label="Fuente"><option value="system-ui, sans-serif">Sans</option><option value="Georgia, serif">Serif</option><option value="ui-monospace, monospace">Mono</option></select>
    <select data-s="tam" aria-label="Tamaño">${[12, 14, 16, 18, 20, 24, 28, 32].map(p => `<option${p === 16 ? " selected" : ""}>${p}</option>`).join("")}</select>
    <i class="rico-sep"></i>
    <button type="button" data-c="bold" title="Negrita"><b>N</b></button>
    <button type="button" data-c="italic" title="Cursiva"><em>K</em></button>
    <button type="button" data-c="underline" title="Subrayado"><u>S</u></button>
    <button type="button" data-c="strikeThrough" title="Tachado"><s>T</s></button>
    <button type="button" data-c="subscript" title="Subíndice">x₂</button>
    <button type="button" data-c="superscript" title="Superíndice">x²</button>
    <label class="rico-color" title="Color de texto">A<input type="color" data-k="foreColor" value="#1c2b2a" aria-label="Color de texto"></label>
    <label class="rico-color" title="Resaltado">▮<input type="color" data-k="hiliteColor" value="#fff1a8" aria-label="Resaltado"></label>
    <i class="rico-sep"></i>
    <button type="button" data-c="justifyLeft" title="Alinear a la izquierda">⇤</button>
    <button type="button" data-c="justifyCenter" title="Centrar">≡</button>
    <button type="button" data-c="justifyRight" title="Alinear a la derecha">⇥</button>
    <button type="button" data-c="insertUnorderedList" title="Viñetas">•</button>
    <button type="button" data-c="insertOrderedList" title="Numeración">1.</button>
    <button type="button" data-c="outdent" title="Reducir sangría">◂</button>
    <button type="button" data-c="indent" title="Aumentar sangría">▸</button>
    <i class="rico-sep"></i>
    <button type="button" data-c="undo" title="Deshacer">↶</button>
    <button type="button" data-c="redo" title="Rehacer">↷</button>
    <button type="button" data-c="fecha" title="Insertar fecha">Fecha</button>
    <button type="button" data-c="linea" title="Línea horizontal">—</button>
    <button type="button" data-c="limpiar" title="Borrar formato">Tx</button>
    <button type="button" data-c="buscar" title="Buscar y reemplazar">Buscar</button>`;

  // Lectores de pantalla: cada botón dice lo que hace («Negrita»), no la letra que muestra («N»)
  barra.querySelectorAll("button[title]").forEach(b => b.setAttribute("aria-label", b.title));
  barra.querySelectorAll('[data-c="bold"],[data-c="italic"],[data-c="underline"],[data-c="strikeThrough"]').forEach(b => b.setAttribute("aria-pressed", "false"));
  barra.querySelector('[data-c="buscar"]').setAttribute("aria-expanded", "false");

  const buscar = document.createElement("div");
  buscar.className = "rico-buscar";
  buscar.hidden = true;
  buscar.innerHTML = `<input data-b="q" placeholder="Buscar" aria-label="Buscar"><input data-b="r" placeholder="Reemplazar por" aria-label="Reemplazar por"><button type="button" data-b="sig">Siguiente</button><button type="button" data-b="todo">Reemplazar todo</button><span data-b="msg"></span>`;

  const pie = document.createElement("p");
  pie.className = "rico-pie";
  [barra, buscar, rico, pie].forEach(el => ta.parentNode.insertBefore(el, ta));

  let guardado = null, ultimo = ta.value;

  const contar = t => {
    rico.classList.toggle("vacia", !t);   // muestra la pista («Escribe tu apunte…») mientras no hay nada
    const p = t.trim() ? t.trim().split(/\s+/).length : 0;
    pie.textContent = `${p} palabra${p === 1 ? "" : "s"} · ${t.length} caracteres`;
  };
  const render = t => { rico.innerHTML = t.split("\n").map(l => `<p>${l ? esc(l) : "<br>"}</p>`).join(""); };
  const sincronizar = () => {
    ultimo = textoDe(rico);
    ta.value = ultimo;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    contar(ultimo);
  };
  // Si otra parte de la app cambió el texto (dictado, plantilla), lo recoge sin perder lo escrito aquí
  const adoptar = () => {
    if (ta.value !== ultimo && textoDe(rico) === ultimo) { ultimo = ta.value; render(ultimo); contar(ultimo); }
  };
  const exec = (c, v = null, despues = null) => {
    rico.focus();
    if (guardado) { const s = getSelection(); s.removeAllRanges(); s.addRange(guardado); }
    document.execCommand(c, false, v);
    if (despues) despues();
    sincronizar();
  };
  // execCommand crea <font>; lo convertimos en <span> con estilo para que quede limpio
  const envolver = (sel, prop, val) => rico.querySelectorAll(sel).forEach(f => {
    const s = document.createElement("span");
    s.style[prop] = val(f);
    s.innerHTML = f.innerHTML;
    f.replaceWith(s);
  });

  barra.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || !b.dataset.c) return;
    const c = b.dataset.c;
    if (c === "fecha") return exec("insertText", new Date().toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" }));
    if (c === "linea") return exec("insertHorizontalRule");
    if (c === "limpiar") return exec("removeFormat", null, () => document.execCommand("formatBlock", false, "p"));
    if (c === "buscar") { buscar.hidden = !buscar.hidden; b.setAttribute("aria-expanded", String(!buscar.hidden)); if (!buscar.hidden) buscar.querySelector("input").focus(); return; }
    exec(c);
  });
  barra.addEventListener("change", e => {
    const v = e.target.value, k = e.target.dataset.s;
    if (k === "estilo") exec("formatBlock", v);
    if (k === "fuente") exec("fontName", v, () => envolver("font[face]", "fontFamily", f => f.getAttribute("face")));
    if (k === "tam") exec("fontSize", "7", () => envolver('font[size="7"]', "fontSize", () => `${v}px`));
  });
  barra.addEventListener("input", e => { const k = e.target.dataset.k; if (k) exec(k, e.target.value); });

  buscar.addEventListener("click", e => {
    const b = e.target.dataset.b;
    if (b !== "sig" && b !== "todo") return;
    const q = buscar.querySelector('[data-b="q"]').value, r = buscar.querySelector('[data-b="r"]').value;
    const msg = buscar.querySelector('[data-b="msg"]');
    if (!q) return;
    if (b === "sig") { msg.textContent = window.find(q, false, false, true) ? "" : "Sin más coincidencias"; return; }
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const w = document.createTreeWalker(rico, NodeFilter.SHOW_TEXT);
    const nodos = [];
    while (w.nextNode()) nodos.push(w.currentNode);
    let n = 0;
    nodos.forEach(t => { const nv = t.nodeValue.replace(re, () => { n++; return r; }); if (nv !== t.nodeValue) t.nodeValue = nv; });
    msg.textContent = `${n} reemplazo${n === 1 ? "" : "s"}`;
    sincronizar();
  });

  document.addEventListener("selectionchange", () => {
    const s = getSelection();
    if (!s.rangeCount || !rico.contains(s.anchorNode)) return;   // solo importa lo que pasa dentro del editor
    guardado = s.getRangeAt(0).cloneRange();
    barra.querySelectorAll('[data-c="bold"],[data-c="italic"],[data-c="underline"],[data-c="strikeThrough"]')
      .forEach(b => b.setAttribute("aria-pressed", String(document.queryCommandState(b.dataset.c))));
  });

  rico.addEventListener("input", sincronizar);
  rico.addEventListener("focus", adoptar);
  rico.addEventListener("paste", e => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
  ta.addEventListener("focus", () => rico.focus());
  ta.addEventListener("input", adoptar);

  window.ucoralRico = {
    cargar(n) {
      const oculto = ta.hidden, t = n.cuerpo || "";
      rico.hidden = barra.hidden = pie.hidden = oculto;
      if (oculto) buscar.hidden = true;
      ultimo = t;
      rico.dataset.pista = ta.placeholder || "";
      rico.setAttribute("aria-placeholder", ta.placeholder || "");
      guardado = null;   // la selección de la nota anterior ya no sirve
      const limpio = n.formato ? limpiarHtml(n.formato) : "";
      const d = document.createElement("div");
      d.innerHTML = limpio;
      if (limpio && textoDe(d) === t) rico.innerHTML = limpio; else render(t);
      contar(t);
    },
    html(v) {
      if (textoDe(rico) !== v) { ultimo = v; render(v); contar(v); }
      return rico.innerHTML;
    },
    // Agrega renglones al final sin tocar el formato de lo que ya hay (texto escaneado de una foto,
    // una grabación pasada a texto, un resumen). titulo: un subtítulo antes; lista: cada renglón con viñeta.
    agregar(texto, { titulo = "", lista = false } = {}) {
      const renglones = String(texto || "").replace(/\r/g, "").split("\n");
      if (!renglones.join("").trim()) return;
      if (!textoDe(rico).trim()) rico.innerHTML = "";   // nota vacía: sin el renglón vacío del principio
      if (titulo) {
        const h = document.createElement("h3");
        h.textContent = titulo;
        rico.appendChild(h);
      }
      const caja = lista ? rico.appendChild(document.createElement("ul")) : rico;
      for (const l of lista ? renglones.filter(x => x.trim()) : renglones) {
        const p = document.createElement(lista ? "li" : "p");
        if (l) p.textContent = l; else p.appendChild(document.createElement("br"));
        caja.appendChild(p);
      }
      sincronizar();
    },
    // La frase que tienes seleccionada en el editor, como posiciones en el texto plano (o null)
    seleccion() {
      const s = getSelection();
      const r = s && s.rangeCount && rico.contains(s.anchorNode) ? s.getRangeAt(0) : guardado;
      if (!r || !rico.contains(r.startContainer) || !rico.contains(r.endContainer) || r.collapsed) return null;
      return { ini: posicionEn(rico, r.startContainer, r.startOffset), fin: posicionEn(rico, r.endContainer, r.endOffset) };
    },
    // Lo que pusiste en negritas, subrayado o resaltado (para el resumen y las tarjetas)
    resaltados() {
      const vistos = new Set();
      return [...rico.querySelectorAll("b, strong, u, mark, span[style*='background']")]
        .map(el => el.textContent.replace(/\s+/g, " ").trim())
        .filter(t => t.length > 1 && t.length <= 80 && !vistos.has(t.toLowerCase()) && vistos.add(t.toLowerCase()));
    },
    // Lo que dictas sigue el último renglón (o empieza uno si la nota está vacía): se ve al momento,
    // no mueve tu cursor y no le quita el formato a lo que ya escribiste
    seguir(texto) {
      texto = String(texto || "").replace(/\s+/g, " ").trim();
      if (!texto) return;
      if (!textoDe(rico).trim()) rico.innerHTML = "";
      const fin = rico.lastChild;
      let b = fin && fin.nodeType === 3 && fin.nodeValue.trim() ? rico : [...rico.querySelectorAll("p,div,h1,h2,h3,li,blockquote")].pop();
      if (!b) { b = document.createElement("p"); rico.appendChild(b); }
      const ultimo = b.lastChild;
      if (ultimo && ultimo.nodeName === "BR") ultimo.remove();   // el salto que deja un renglón vacío
      const antes = b.textContent;
      b.appendChild(document.createTextNode((antes.trim() && !/\s$/.test(antes) ? " " : "") + texto));
      sincronizar();
    }
  };
})();
