# Bitácora de Ucoral

## 2026-12-12 · Recordatorios que sí avisan (versión 8.3.0)
- **A la hora exacta:** con Ucoral abierta, el aviso suena en el minuto exacto (antes revisaba cada 20 segundos y, en el celular, al cambiar de app el navegador lo congelaba). Ahora también revisa al volver a la app, al recuperar la conexión y aunque el editor siga abierto.
- **No se pierde:** el aviso del sistema se queda a la vista hasta que lo cierras (en computadora) y el aviso dentro de la app dura 20 s.
- **Con Ucoral cerrada, en la web:** nueva casilla «Avisarme aunque Ucoral esté cerrada» en Ajustes. Tu servidor de Cloudflare solo recibe la hora de cada aviso; a esa hora manda un push vacío y `sw.js` arma el aviso con lo guardado en el aparato (`js/push.js`, `js/avisos-db.js`). Necesita agregar un disparador cron al Worker (README).
- **App de Android:** GitHub la arma sola (`.github/workflows/android.yml`) y la deja en Releases → «Ucoral para Android». Pide «Alarmas y recordatorios» para avisar a la hora exacta (`scripts/ajustar-android.mjs`). Con el secreto `ANDROID_FIRMA`, cada APK se instala encima del anterior.
- El editor dice cuándo va a avisar también en los recordatorios de fecha fija («Te aviso hoy, 10:17 a. m.»).
- Pruebas: `pruebas/avisos.mjs` (18 comprobaciones en Chromium completo, del aviso a su hora al push con la app cerrada) y 15 más en `pruebas/servidor.mjs` (firma VAPID, agenda sin textos, aparatos dados de baja).

## 2026-12-12 · Revisión completa (versión 8.2.0)
**Arreglado**
- Sin conexión: la caché de `sw.js` no tenía el editor con formato, el lector de horario, la voz ni la página de notas compartidas, así que esas partes fallaban sin internet. Ahora todo lo que carga la app está guardado, y abrir una nota compartida ya no reemplaza la app guardada por la página de solo lectura.
- Seguridad: el formato guardado de una nota (por ejemplo, una copia de seguridad cargada) podía traer código que se ejecutaba al abrirla. Ahora el editor limpia el HTML y solo deja el formato.
- Subrayar PDF no funcionaba: el lector se pedía a una dirección que ya no existe. Ahora viene incluido en `js/vendor/pdfjs/` y funciona sin internet. Además, tocar «Subrayar selección» ya no borra lo que habías seleccionado.
- El aviso de abajo («Se movió a la papelera · Deshacer») salía al final de la página en vez de flotar, y en modo claro tenía el texto casi invisible. En el celular ahora va por encima del botón +.
- En el celular, la fila de filtros se abría y cerraba sola al llegar al final de la lista.
- El panel «Hoy» tenía texto ilegible en algunos colores; la fecha salía con otra letra; los chips de filtros se asomaban detrás de «Papelera» en el celular; las etiquetas salían cortadas en el riel cerrado de la computadora.
- La barra del editor con formato solo se veía bien en modo oscuro y en el celular se aplastaba a 10 px; ahora sigue el tema y cabe en una fila que se desliza.
- Las ventanas de PDF, enlazar y repasar no tenían margen interior.
- Las pruebas automáticas fallaban desde el 10 de diciembre porque buscaban filtros que ahora viven en la barra de abajo.

**Agregado**
- La letra viene incluida (`fuentes/`), así que la app ya no depende de Google Fonts y se ve igual sin internet.
- `servidor/compartir-worker.js` y `scripts/preparar-www.mjs`, que la guía y `npm run sincronizar` mencionaban pero no estaban.
- Pruebas nuevas: `pruebas/archivos.mjs` (todo está en la caché), `pruebas/servidor.mjs` (el Worker de compartir) y una sección «Revisión» en `pruebas/humo.mjs` (aviso, PDF, formato peligroso y sin conexión). `npm test` corre todas.
- El editor muestra «Escribe aquí…» cuando la nota está vacía y sus botones se leen bien con lector de pantalla.

**Quitado**
- `js/sw.js` (una copia vieja del modo sin conexión) y `js/piper-tts-web.js` (repetido en `js/vendor/`).

## 2026-12-11 · Editor de notas estilo Word
- Barra flotante de formato en el cuerpo de las notas: estilo (Normal, Título 1–3, Cita), fuente, tamaño, negrita, cursiva, subrayado, tachado, sub y superíndice, color de texto y resaltado.
- Alineación, viñetas, numeración, sangrías, deshacer y rehacer, insertar fecha, línea horizontal y borrar formato.
- Buscar y reemplazar, y contador de palabras y caracteres.
- Al pegar solo entra el texto, sin el formato de otras páginas.
- El texto plano sigue guardándose en `cuerpo`; el formato va aparte en `formato`, así que búsqueda, dictado y compartir siguen igual.
- Archivos: `js/rico.js` y `css/rico.css` (nuevos); cambios mínimos en `index.html` y `js/app.js`.
- ~~Pendiente: agregar `js/rico.js` y `css/rico.css` a la caché de `sw.js` y subir su versión.~~ Hecho el 2026-12-12.
