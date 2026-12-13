# Bitácora de Ucoral

## 2026-12-13 · Dictar dentro del aparato y pasar notas de voz a texto (versión 8.9.0)
- **Dictar sin que tu voz salga del aparato:** antes, «Dictar» usaba el reconocimiento del navegador, que en Chrome manda el audio a Google. Ahora, si el navegador sabe hacerlo dentro del aparato (Chrome y Edge 139 o más nuevos en computadora, Firefox 160 o más nuevo), se hace ahí (`processLocally`) y funciona sin internet. El botón dice «Escuchando en tu aparato…».
- **El español se baja solo si dices que sí:** la primera vez pregunta «¿Bajar el español a tu aparato?» (unos 60 MB, una sola vez). Mientras baja, el botón lo dice; al terminar avisa y espera a que toques «Dictar» (no prende el micrófono por su cuenta).
- **Si el navegador no puede** (Chrome en Android, Safari, la app de Android), antes de mandar tu voz a su servicio pregunta una vez y dice de quién es (Google, Apple o Microsoft). La respuesta se guarda en el aparato y se quita en Ajustes → Dictado, que también dice cómo dicta ese navegador.
- **Lo dictado se ve al momento:** antes llegaba a un campo escondido y aparecía hasta tocar el texto, y al guardar se perdía el formato del apunte. Ahora sigue el último renglón en el editor, sin tocar negritas ni colores, y empieza con mayúscula al principio o después de un punto. Errores en palabras (micrófono sin permiso, sin internet, falta el español) y, si el navegador se apaga una y otra vez, se detiene en lugar de quedarse encendiendo.
- **Pasar una nota de voz a texto:** «Pasar a texto» en cada grabación. El audio suena por dentro (no se oye) y el reconocedor lo escucha dentro del aparato, al mismo ritmo de la grabación. El texto va al final del apunte con el subtítulo «Grabación 1 en texto», un párrafo por cada pausa larga, y cada párrafo queda enlazado a su momento del audio con su ▶, igual que lo que escribes al grabar. Mientras tanto muestra cuánto va y la última frase que entendió; «Parar» lo detiene y luego «Seguir pasando a texto» sigue desde ahí (también si cerraste el apunte a la mitad). Solo se ofrece donde se hace dentro del aparato: una clase grabada nunca se manda a otro lado.
- Dictar y pasar a texto no van al mismo tiempo (el navegador escucha una cosa a la vez). El navegador solo se consulta al tocar un botón: abrir la app o Ajustes no le pregunta nada.
- Pruebas: `pruebas/dictado.mjs` (68 comprobaciones con un reconocedor de voz de mentira: a quién va la voz según el navegador, párrafos y mayúsculas, sin dictado, dentro del aparato, bajar el español con y sin permiso, el servicio del navegador con permiso y quitarlo, errores, formato, y pasar dos grabaciones a texto, con parar, seguir y cerrar el apunte a la mitad). El Chromium de las pruebas se cae si se le pregunta por el español de verdad; en un Chrome de computadora real falta probarlo.

## 2026-12-13 · Abrir el Diario con la huella (versión 8.8.0)
- **Huella en el Diario:** con el PIN puesto, Diario → Protección ofrece «Abrir también con tu huella». Al bloquearse, el Diario muestra «Abrir con tu huella» arriba y el PIN abajo. El PIN siempre sigue sirviendo; «Dejar de usar tu huella» la quita, y quitar el PIN (o «Olvidé mi PIN») también.
- **En la app de Android:** usa el lector del teléfono (plugin `@capgo/capacitor-native-biometric` 7.6.0, con el permiso `USE_BIOMETRIC`). Solo huellas o cara de las que Android considera seguras: el PIN o el patrón del teléfono no abren el diario (así, quien sepa desbloquear tu teléfono no ve tu diario). La pide sola al llegar al Diario bloqueado y al volver a la app; si cancelas, no insiste hasta la siguiente vez.
- **En el navegador:** usa el lector del aparato con WebAuthn (huella de Android, Windows Hello, Touch ID o Face ID; el botón dice el nombre). Se crea una llave solo para Ucoral en ese aparato y Ucoral guarda solo su número. Al abrir revisa que sea esa llave, que conteste al reto de esa vez, desde Ucoral, y que el aparato haya revisado a la persona. Se pide al tocar el botón (Safari y otros no dejan pedirla sola).
- La huella nunca llega a Ucoral ni sale del aparato, y no se sincroniza. Como el PIN, protege la pantalla: no cifra lo que hay en el aparato.
- **Cambio:** al poner el PIN, el diario ya no se cierra en ese momento (te pedía el PIN que acababas de escribir); sigue abierto y dice cuándo se pedirá.
- Pruebas: `pruebas/huella.mjs` (47 comprobaciones: sin lector; en el navegador con el lector virtual de Chromium, ponerla, abrir, aparato que no reconoce a la persona, llave borrada, PIN, quitarla; y en la app con el lector del teléfono de mentira: se pide sola al volver, cancelar, errores en palabras, la app que se oculta mientras la pide o mientras la pones, cara y lector débil). El APK con el plugin lo arma GitHub; en un teléfono de verdad falta probarlo.

## 2026-12-13 · Progreso de tu semana y colores de la app (versión 8.7.0)
- **Progreso:** nueva vista (en el riel, en la fila de filtros del celular y con «Ver tu progreso» en Hoy). Arriba, la cifra grande de lo que estudiaste esta semana y cuánto más o menos que la semana pasada a la misma hora (no contra la semana completa, que no sería justo un miércoles). Luego tu racha, tus entregas de la semana (las vencidas con ícono y texto), tus tarjetas por repasar (tocar abre el repaso) y el cronómetro de «Estudiar».
- **Gráficas:** minutos por día de la semana pasada y esta (rayas guía redondas, la cifra solo en el día con más estudio, hoy marcado en el eje); por materia en los últimos 30 días, de la que más a la que menos; y el promedio de cada materia con una raya en lo mínimo para aprobar (6 de 10 o 60 de 100). Al pasar el ratón, tocar o llegar con el teclado sale el valor exacto; con las flechas cambias de día; cada gráfica se puede ver como tabla. Siguen el tema claro u oscuro y el color elegido.
- **Lo que hiciste esta semana:** apuntes, hojas a mano, notas de voz (con su duración), tarjetas, entregas, listas e ideas nuevas.
- Todo se calcula en tu aparato con lo que ya guardas (`js/progreso.js`): no hay datos nuevos ni nada sale de aquí. Las materias archivadas no cuentan, igual que en Hoy.
- **Colores de la app:** Ajustes → Color, con Arrecife (el de siempre), Océano, Bosque, Lavanda, Atardecer y Grafito. Cada uno trae su versión oscura, que también tiñe el fondo y las superficies. Se aplica antes de pintar la página (sin parpadeo) y se guarda solo en el aparato. La barra del sistema del celular toma el fondo de la app. Todos se revisaron con contraste AA: texto sobre el botón principal y el color sobre las tarjetas de 4.5 a 1 o más.
- Los dos tonos que iban escritos a mano en la tarjeta de Hoy y en el botón + ahora son variables (`--primario-luz`, `--acento-luz` en `css/rediseno.css`), para que sigan al color elegido; Arrecife se ve igual que antes.
- Pruebas: `pruebas/progreso-calculos.mjs` (39 comprobaciones sin navegador: semana contra la pasada, racha, días, materias, calificaciones, entregas, tarjetas y nombres con código) y `pruebas/progreso.mjs` (63 en un navegador: cifras, gráficas medidas, globito con ratón, dedo y teclado, tablas, celular en oscuro (y «Progreso» a la vista en la fila de filtros), vacío, nada sale del aparato y el contraste de los 6 colores en claro y oscuro).
- **Pruebas arregladas:** `pruebas/avisos.mjs` fallaba a veces en GitHub: Chromium borra un aviso de `getNotifications()` si se le pregunta mientras se está mostrando (reproducido: 30 de 30), y el recordatorio de la prueba de push podía quedar a segundos de sonar. `pruebas/mano.mjs` ahora compara con la versión de `js/app.js`.

## 2026-12-13 · Escribir a mano y buscar dentro de tu letra (versión 8.6.0)
- **Hojas a mano:** «A mano» en el botón + (crea un apunte con título, por ejemplo «A mano · 13 dic») o «Escribir a mano» en el editor. Papel con renglones, cuadrícula o liso. En la computadora los renglones son de letra chica; en el celular, más anchos para escribir con el dedo. La hoja crece sola al llegar abajo (hasta 4 hojas carta).
- **Lápiz con presión, en cualquier navegador y sin suscripción:** la raya sale más delgada o más gruesa según aprietes (Apple Pencil, S Pen, Surface, tabletas). Con el mouse o el dedo, el grosor sigue la velocidad. Al detectar un lápiz, el dedo deja de rayar: con un dedo te mueves, con dos acercas, y la palma no raya (se cambia en «Más»).
- **Herramientas:** pluma de 4 colores y 3 grosores, marcatextos de 4 colores (queda debajo de la tinta), borrador que quita el trazo que toca (también con el botón de borrar del lápiz), deshacer y rehacer (Ctrl+Z, Ctrl+Mayús+Z), «Borrar todo» con «Deshacer», acercar y alejar (también Ctrl+rueda) y «Descargar SVG».
- **Leer tu letra en tu aparato:** cuando haces una pausa y al cerrar la hoja, Ucoral lee lo escrito renglón por renglón y solo vuelve a leer los renglones que cambiaron. Usa el reconocedor de letra del navegador si lo trae; si no, el mismo lector del escáner (sin internet después de la primera vez). Lo leído sale debajo de la hoja y en «Texto de tu letra» lo corriges. La letra de molde se lee bien; la corrida, a medias (en la prueba, 1 de 3 palabras de un renglón de letra corrida).
- **Buscar dentro de tu letra:** buscar una palabra encuentra el apunte aunque el lector se haya equivocado en una letra («mitocis» encuentra «mitosis»), y la resalta en amarillo en tu letra: en la tarjeta, en el apunte y en la hoja al abrirla.
- La hoja se ve en la tarjeta del apunte y en el editor (con lo leído al pie y × para quitarla, con «Deshacer»). Al compartir o exportar a PDF va como imagen. Los trazos se guardan en números enteros y como diferencias, para que ocupen poco al sincronizar.
- **Arreglado (seguridad):** una foto de una nota cargada de una copia, de la nube o compartida por enlace podía traer código que se ejecutaba al abrirla. Ahora solo se aceptan imágenes de verdad y se escapan al mostrarlas (`js/datos.js`, `js/captura.js`, `js/ver.js`).
- Lo escrito se guarda al momento si cambias de app (el teléfono puede cerrar Ucoral en segundo plano). Un dibujo o los puntos de las íes no se leen como letras. En el celular, la barra va en dos filas para que la pluma, el borrador y «Listo» siempre estén a la vista.
- Pruebas: `pruebas/trazos.mjs` (65 comprobaciones sin navegador) y `pruebas/mano.mjs` (44 en un navegador: lápiz con presión, mouse y dedo, borrador, marcatextos, leer, corregir, buscar con una letra cambiada, gestos, SVG, reconocedor del navegador, guardar al cambiar de app y celular). La letra «a mano» de la prueba sale de las letras Hershey (`hersheytext`).

## 2026-12-12 · Escanear hojas y pizarrones y sacar su texto (versión 8.5.0)
- **Escanear:** «Escanear» en el botón + (crea un apunte con el escaneo y le pone título, por ejemplo «Escaneo · 12 dic»), en el editor, o el botón nuevo sobre cada foto de la nota para escanearla después y reemplazarla. En la app de Android abre directo la cámara.
- **Encuentra la orilla sola** de la hoja, el cuaderno o el pizarrón, aunque la foto esté chueca, de lado o con la hoja saliéndose, y afina el borde para que no queden tiras de la mesa. Si no la distingue, lo dice y acomodas las esquinas tú: con el dedo (sale una lupa), con las flechas del teclado o con «Toda la foto». «Girar» la voltea de 90 en 90°.
- **Enderezada con su forma real:** calcula la proporción de verdad de la hoja (con el lente del teléfono si la foto lo trae) para que no salga estirada ni aplastada.
- **Filtros:** «Mejorada» quita las sombras y deja el papel blanco sin perder el color de la tinta; «Blanco y negro» para leer; «Original», sin tocar. Un pizarrón verde o negro sale en blanco con letra oscura.
- **Sacar texto:** lo lee en tu aparato, quita la basura de las orillas y te deja revisarlo y corregirlo antes de agregarlo a la nota (con o sin la foto) o copiarlo. En una lista de pendientes, cada renglón se vuelve un pendiente.
- **Sin internet:** la primera vez descarga el lector de texto (unos 6 MB) y `sw.js` lo guarda; después escanear y sacar texto funcionan sin conexión. «Leer el horario desde una foto» ahora usa el mismo lector (`js/ocr.js`), así que también funciona sin internet.
- Pruebas: `pruebas/escaner-calculos.mjs` (45 comprobaciones de las cuentas: orillas, enderezar, filtros y limpiar el texto) y `pruebas/escaner.mjs` (41 en un navegador con fotos de mentira: recortar, filtros, sacar texto, reemplazar la foto, pendientes y sin internet).

## 2026-12-12 · Notas de voz con cada renglón enlazado al audio (versión 8.4.0)
- **Grabar mientras escribes:** «Grabar voz» en el editor, o «Nota de voz» en el botón +, que abre un apunte ya grabando. Una píldora abajo dice cuánto llevas y el punto rojo late con tu voz, para saber que el micrófono sí oye.
- **Cada renglón enlazado a su momento:** el renglón que escribes mientras grabas guarda el segundo en que lo empezaste. Después, el ▶ a su lado lo reproduce desde 2 s antes y, mientras suena, se ilumina el renglón de ese momento. Si corriges un renglón, sigue enlazado. La lista «N renglones enlazados» de cada grabación sirve también con teclado y lector de pantalla.
- **El audio se queda en tu aparato** (`js/audio-db.js`, aparte de los apuntes para que guardar siga siendo instantáneo). A la nube solo sube la lista y los momentos. Va dentro de «Descargar copia» y regresa con «Cargar copia». Se borra con «Quitar» o al borrar el apunte para siempre (también si lo borraste en otro aparato).
- Se guarda lo grabado cada 20 s y al cambiar de app, por si el teléfono cierra Ucoral. Velocidad de 0,75× a 2× y «Descargar» en WebM (Chrome, Android) o M4A (iPhone).
- La app de Android pide el micrófono (`RECORD_AUDIO`) la primera vez que grabas (`scripts/ajustar-android.mjs`).
- **Arreglado:** en un apunte largo, el texto se salía de su caja en el celular y la cuenta de palabras y los botones quedaban encima del texto (`css/rico.css`).
- Pruebas: `pruebas/grabadora.mjs` (28 comprobaciones con un micrófono de mentira) y 11 más en `pruebas/datos.mjs`.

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
