# Ucoral

**Tus apuntes de la uni en un solo lugar:** apuntes, pendientes e ideas, ordenados por materia.
Funciona sin conexión y se instala en el celular o la computadora como una app.

👉 **Abrir:** https://ado200.github.io/Ucoral/

## Qué hace (Fase 1)

- **Materias** con color: cada apunte puede ir en una materia (Cálculo, Programación, Inglés…).
- **Tres tipos de apunte:**
  - **Apunte:** texto libre.
  - **Pendientes:** lista con casillas; se palomean desde la tarjeta sin abrirla.
  - **Idea:** se anota en un segundo desde la barra «Anota una idea rápida…».
- **Etiquetas** (`#examen`, `#parcial-1`): tocas una y ves todo lo que la tiene.
- **Buscador** instantáneo: busca en títulos, textos, pendientes, materias y etiquetas, **sin importar acentos**, y resalta lo encontrado.
- **Fijar** arriba lo importante.
- **Papelera** con «Deshacer»: lo borrado se guarda 30 días y luego se borra solo.
- **Se guarda solo** mientras escribes. Un apunte vacío no se guarda.
- **Copia de seguridad:** en Ajustes, «Descargar copia» y «Cargar copia», también para pasar tus apuntes a otro aparato. Lleva tus apuntes, materias y notas de voz. Puedes **cifrarla con una contraseña** (AES-GCM de 256 bits, como la nube; sin la contraseña nadie la abre, ni Ucoral). Cada copia trae su **verificación** (cuántos apuntes, materias y notas de voz y una huella SHA-256): Ucoral la revisa antes de descargarla y al cargarla, y si algo cambió en el archivo te avisa y no carga nada. «Revisar una copia» te dice si una copia guardada está completa, sin cargarla.
- **Exportar una materia:** en la materia, «Exportar» la guarda como **Word** (.docx), **PDF** (en la ventana de imprimir, «Guardar como PDF») o **Markdown** (.md; si lleva fotos, un .zip con la carpeta `imagenes/`). Lleva sus apuntes, entregas, pendientes e ideas con su formato (títulos, negritas, listas, colores), las fotos y las hojas a mano si quieres, y tus calificaciones con su promedio. Las notas de voz solo se mencionan (el audio se queda en Ucoral) y el Diario nunca va. Se arma en tu aparato, sin internet.
- **Tema** claro, oscuro o automático.
- **Atajos de teclado** en computadora: `/` busca, `n` crea un apunte y `Esc` cierra.

### Cuenta y nube (Fase 2)

- **Entrar con Google** (botón ☁ arriba): tus apuntes se guardan en **tu propio Google Drive**, en la carpeta oculta de la app (`appDataFolder`). Ucoral no ve tus demás archivos.
- **Cifrados con tu frase secreta** antes de salir del aparato (AES-GCM de 256 bits; la clave se saca de la frase con PBKDF2-SHA-256, 310 000 vueltas). Ni Google ni Ucoral pueden leerlos. **Si olvidas la frase, lo de la nube no se puede recuperar** (lo de tus aparatos sí se queda).
- **Se sincronizan solos** entre celular y computadora: unos segundos después de cada cambio, al abrir la app, al volver el internet y cada 3 minutos. Si dos aparatos cambian el mismo apunte antes de sincronizarse, **se guardan las dos versiones**: el aparato que sincroniza al último conserva lo suyo y lo del otro llega como un apunte aparte, «(otra versión)», y te avisa (en el Diario, las dos versiones se juntan en la entrada de ese día). Si solo uno lo cambió, gana ese aunque su reloj vaya atrasado. Si dos aparatos guardan en el mismo segundo (Drive no avisa y lo que llega al último pisa lo otro), el que quedó pisado lo nota en su siguiente vuelta y vuelve a subir lo suyo: no se pierde. En las materias gana lo último que se editó. Lo borrado para siempre no revive.
- **En la app de Android** todavía no se puede entrar con Google (Google no deja iniciar sesión en una ventana dentro de una app): usa la nube desde la página de Ucoral en el navegador.
- **Sin internet** sigues usando todo; se sube al volver la conexión.
- **Salir de esta cuenta:** eliges si dejar los apuntes en ese aparato o borrarlos (para computadoras de la uni o prestadas).
- **Borrar mis apuntes de la nube** quita la copia de tu Drive.
- Sin cuenta, Ucoral funciona igual que antes, solo en el aparato.

Ver [PRIVACIDAD.md](PRIVACIDAD.md).

### Escuela: entregas, recordatorios y horario (Fase 3)

- **Entregas:** nuevo tipo en el botón +. Llevan fecha y hora límite, qué son (tarea, examen, proyecto, exposición o práctica) y en qué van (pendiente, en proceso o entregada). En la tarjeta, «Ya la entregué» la marca con un toque.
- **Vista «Entregas»:** las agrupa en Vencidas, Hoy, Mañana, Esta semana, Más adelante, Sin fecha y Entregadas. Lo vencido se marca en rojo y con palabras («venció hace 2 días»). El filtro muestra cuántas tienes esta semana.
- **Recordatorios** en cualquier apunte: «1 día antes», «1 hora antes» y otras opciones para entregas, «Mañana a las 8:00» o la fecha y hora que elijas. Una entrega nueva trae «1 día antes». Suenan a la hora exacta: con Ucoral abierta (aunque sea en otra pestaña) siempre; con Ucoral cerrada, en la app de Android o, en la web, si activas «Avisarme aunque Ucoral esté cerrada» en Ajustes (necesita [tu servidor de Cloudflare](#tu-servidor-de-cloudflare-una-sola-vez), que solo recibe la hora de cada aviso, nunca el texto). Lo que sonó sin que te avisara se muestra al abrir Ucoral.
- **Horario de clases:** en cada materia agregas sus clases (día, hora y salón) y al profesor o profesora. La vista «Horario» es una cuadrícula de la semana en computadora y una lista por día (empezando por hoy) en el celular, con la clase de ahora marcada.
- **«Hoy»** arriba de tu lista: qué clase tienes ahora o cuál sigue, y cuántas entregas tienes vencidas, para hoy, para mañana y esta semana.
- **Calificaciones por materia** con promedio ponderado (o simple, si no pones cuánto vale cada una). Si tu profe califica **por categorías** (exámenes 50 %, tareas 30 %, proyectos 20 %…), agrégalas en «Editar» y elige la categoría de cada calificación: cada categoría pesa lo que vale y, dentro de ella, sus calificaciones cuentan igual. Ves el promedio de cada categoría, si suman 100 % y lo que necesitas en lo que falta (una categoría que aún no tiene calificaciones cuenta entera como lo que falta). Las categorías son tuyas: no se comparten en una materia en equipo.
- **Archivar materias** de un semestre pasado: sus apuntes se guardan pero ya no salen en tu lista ni en tu horario. Las encuentras en «Archivadas».
- Todo esto se sincroniza con tu cuenta, igual que tus apuntes.

## Lo que sigue

1. **Fase 1 · Base:** ✅
2. **Fase 2 · Cuenta y nube:** ✅ entrar con Google, guardar en tu propio Drive, cifrado y sincronizar entre aparatos.
3. **Fase 3 · Entregas y recordatorios:** ✅ entregas con fecha límite, recordatorios, horario de clases, calificaciones y archivar semestres.
4. **Fase 4 · Diario:** ✅ una entrada por día con ánimo, calendario, racha, gráfica del mes, «Hace un año» y bloqueo con PIN o con tu huella.
5. **Fase 5 · Captura:** ✅ compartir desde otras apps (Android, con la app instalada), fotos dentro de la nota, dictado por voz (dentro del aparato si el navegador puede), notas de voz con cada renglón enlazado al audio y que se pueden pasar a texto, leer el horario desde una foto, escanear hojas y pizarrones (recorte automático y su texto) y escribir a mano con lápiz y buscar dentro de tu letra.
6. **Fase 6 · Compartir:** ✅ notas con clave, sin servidor (cifradas dentro del enlace o de un archivo), enlaces que se actualizan (con el servidor de Cloudflare), exportar un apunte a PDF y una materia entera a Word, PDF o Markdown, y materias en equipo (cifradas de punta a punta).
7. **Fase 7 · Tiendas:** ✅ versión de Android lista para generar (Capacitor) con avisos del sistema, y textos y formularios de privacidad. Ya abre el Diario con la huella, tiene el widget «Hoy» y dicta dentro del teléfono. Faltan el inicio de sesión con Google dentro de la app, la versión de iPhone y las capturas.

**Ucoral Plus** ✅ es apoyo voluntario: todo sigue gratis y Ajustes muestra «Apoyar a Ucoral» con tu enlace (ver [Ucoral Plus](#ucoral-plus-apoyo-voluntario)).

### Lectura y estudio

- **Editor con formato** (negritas, títulos, listas, colores, buscar y reemplazar). El texto simple se sigue guardando aparte, así que buscar, dictar y compartir funcionan igual.
- **Subrayar PDF:** abres un PDF dentro de una nota, seleccionas una frase y queda guardada en la nota; con «Hacer tarjeta» la conviertes en tarjeta de repaso. Funciona sin internet (el lector de PDF viene incluido en `js/vendor/pdfjs/`).
- **Leer en voz alta** con una voz que corre en tu aparato.
- **Notas de voz:** «Grabar voz» en el editor, o «Nota de voz» en el botón +. Mientras grabas la clase, cada renglón que escribes queda enlazado a ese momento del audio (sale un punto rojo a su lado). Después tocas el ▶ junto a un renglón y escuchas lo que se decía cuando lo escribiste, desde 2 segundos antes; mientras suena, se ilumina el renglón de ese momento. Velocidad de 0,75× a 2×, «Descargar» el audio (WebM u M4A) y «Quitar». El audio se queda en tu aparato: no sube a la nube (solo la lista y los renglones enlazados), pero sí va dentro de «Descargar copia». Si un apunte se cambió en dos aparatos, su «(otra versión)» comparte la misma grabación: borrar o quitar el audio de una versión no se lo quita a la otra.
- **Escanear:** «Escanear» en el botón + o en el editor, o el botón de escáner sobre una foto que ya está en la nota. Ucoral encuentra sola la orilla de la hoja o del pizarrón (si no, mueves las esquinas; la lupa ayuda a atinarle), la endereza con su forma real y le quita las sombras. Eliges «Mejorada», «Blanco y negro» u «Original»; un pizarrón verde o negro sale en blanco con letra oscura. Con «Sacar texto» lee lo escrito, lo revisas y corriges, y lo agregas a la nota con o sin la foto; en una lista de pendientes, cada renglón se vuelve un pendiente. Todo pasa en tu aparato. La primera vez descarga el lector de texto (unos 6 MB) y después funciona sin internet.
- **Escribir a mano:** «A mano» en el botón +, o «Escribir a mano» en el editor. Es una hoja con renglones, cuadrícula o lisa, y escribes con el lápiz, el mouse o el dedo. Con un lápiz que tenga presión (Apple Pencil, S Pen, el de Surface o el de una tableta) la raya sale más delgada o más gruesa según aprietes, en cualquier navegador y sin suscripción. Al usar el lápiz, el dedo deja de rayar: con un dedo te mueves por la hoja y con dos la acercas (así puedes apoyar la palma); se cambia en «Más». Hay pluma de 4 colores y 3 grosores, marcatextos, borrador (quita el trazo que tocas; también el botón de borrar del lápiz), deshacer y rehacer (Ctrl+Z), «Borrar todo» y «Descargar SVG». La hoja crece sola al llegar abajo.
- **Buscar dentro de tu letra:** Ucoral lee lo que escribes en tu aparato (con el reconocedor de letra del navegador si lo trae, si no con el mismo lector del escáner) cuando haces una pausa y al cerrar la hoja. Buscar una palabra encuentra el apunte y la resalta en tu letra, en la lista, en el apunte y en la hoja, aunque el lector se haya equivocado en una letra. Lo leído sale debajo de la hoja y lo puedes corregir en «Texto de tu letra». La letra de molde se lee bien; la letra corrida, a medias.
- **Progreso:** en las vistas (o con «Ver tu progreso» en Hoy) ves tu semana: cuánto estudiaste y cuánto más o menos que la semana pasada a la misma hora, tu racha, tus entregas de la semana, tus tarjetas por repasar, una gráfica de minutos por día (la semana pasada y esta), cuánto estudiaste cada materia en los últimos 30 días, el promedio de cada materia junto a lo mínimo para aprobar y lo que hiciste en la semana. El estudio sale del cronómetro de «Estudiar», que también está ahí. Cada gráfica se puede ver como tabla y se recorre con el teclado. Todo se calcula en tu aparato.
- **Colores:** en Ajustes → Color eliges entre Arrecife (el de siempre), Océano, Bosque, Lavanda, Atardecer y Grafito. Cada uno trae su versión clara y oscura, y sigue el tema que elijas. Se guarda solo en ese aparato, como el tema. Los colores de tus materias no cambian.
- **Dictar:** «Dictar» en el editor. Lo que dices aparece al final del apunte en ese momento, sin quitarle el formato a lo que ya escribiste, y empieza con mayúscula después de un punto. Si tu navegador puede pasar la voz a texto dentro del aparato (Chrome y Edge 139 o más nuevos en computadora, Firefox 160 o más nuevo), lo hace ahí: tu voz no sale de tu aparato y funciona sin internet. La primera vez pregunta si bajas el español (unos 60 MB). Si el navegador no puede (Chrome en Android, Safari), antes de usar su servicio de voz te pregunta una vez y te dice a quién va (Google, Apple o Microsoft); en Ajustes → Dictado quitas ese permiso. En la **app de Android** reconoce el teléfono: con Android 13 o más nuevo, dentro del aparato y sin internet (la primera vez baja el español); en uno más viejo, con el servicio de voz del teléfono y tu permiso.
- **Pasar una nota de voz a texto:** «Pasar a texto» en cada grabación. El audio suena por dentro (no se oye) y el reconocedor del navegador lo escucha dentro de tu aparato: tarda lo mismo que dura la grabación. El texto va al final del apunte con el subtítulo «Grabación 1 en texto», un párrafo por cada pausa larga, y cada párrafo queda enlazado a su momento del audio (el ▶ a su lado). «Parar» lo detiene y después sigues desde ahí. Solo se ofrece donde se puede hacer dentro del aparato (Chrome o Edge en computadora): una clase grabada nunca se manda a otro lado.
- **Tarjetas de repaso:** selecciona una frase en el editor y toca «Tarjeta de repaso»: la tarjeta muestra la oración con esa frase escondida. Sin seleccionar nada, Ucoral sugiere tarjetas de todo el apunte con lo que pusiste en negritas, subrayado o resaltado, las definiciones («La mitocondria es…», «Membrana: …»), las fechas y las palabras que más repites; tú quitas las que no te sirvan. No repite las que ya tienes ni sugiere otra de una oración que ya tiene tarjeta. Se repasan en Hoy (sale aunque no tengas horario ni entregas) o desde Progreso.
- **Resumir:** «Resumir» en el editor muestra en puntos las frases que más pesan del apunte (las palabras que más repites y lo que resaltaste, sin repetir la misma idea). Se eligen en tu aparato, sin internet. Si tu navegador trae su propia IA (Chrome 138 o más nuevo en computadora), ofrece «Resumir con la IA de tu navegador»: también corre dentro de tu aparato, y la primera vez el navegador la baja (varios GB) solo si tocas el botón. «Agregar al apunte» lo pone al final con el subtítulo «Resumen»; «Copiar» lo deja en el portapapeles.
- **Widget «Hoy» (app de Android):** en tu pantalla de inicio ves la fecha, la clase de ahora o la que sigue (con su hora y salón), cuántas entregas se vencieron y cuántas son para hoy y mañana, la siguiente con su hora, y «Repasar» si te tocan tarjetas. Tiene botones para un apunte nuevo y una nota de voz; al tocar la clase ves tu horario, y al tocar las entregas, tus entregas. Se pone desde Ajustes → «Ponerlo en mi pantalla de inicio» o manteniendo presionada tu pantalla de inicio → Widgets → Ucoral. Se acomoda a su tamaño: chico muestra la clase y su hora; más alto, también el salón, las entregas y «Repasar». Cambia solo cuando empieza o termina una clase, se vence una entrega o cambia el día, sin gastar batería ni internet. Usa los colores de Ucoral, en claro u oscuro según tu teléfono.
- **Compartir una nota con clave, sin servidor:** en el editor, «Compartir» te da una clave fácil de dictar (como `mango-tren-luna-472`, la puedes cambiar) y un enlace. La nota va cifrada dentro del mismo enlace, sin pasar por ningún servidor; quien lo abre escribe la clave (sin importar mayúsculas, espacios ni guiones), la lee con su formato y puede «Guardar en mis apuntes» (llega a su materia con el mismo nombre). Pásale la clave por otro lado. Si la nota trae fotos que no caben en el enlace (más de 8 000 caracteres), «Guardar archivo» da un `.ucoral` con todo, que se abre en `ver.html` con «Abrir un archivo». Funciona igual en la app de Android (el enlace abre la página de internet y el archivo se guarda con «Guardar como»).
- **Materias en equipo:** elige una materia y toca «Compartir» → «Compartir con mi equipo». Te da un enlace para tus compañeros: al abrirlo (o pegarlo en Ajustes → Materias en equipo) ven qué materia es y entran con «Unirme». Desde ahí todos ven y editan los apuntes, pendientes y entregas de esa materia (con fotos y hojas a mano), su horario y su profesor. Sigue siendo de cada quien: si ya entregaste, los recordatorios, lo fijado, las tarjetas de repaso, las notas de voz, los subrayados, las calificaciones, la meta y el color. Los cambios llegan al abrir Ucoral, al volver a ella y cada 5 minutos con Ucoral abierta; sin internet sigues escribiendo y se manda después. Si dos personas cambian el mismo apunte antes de verse, se queda el último y lo de la otra persona llega como «(otra versión)»: nadie pierde lo suyo. Lo que mandas a la papelera se va a la papelera de todos; lo que alguien borra para siempre se queda en tu papelera, ya fuera del equipo. «Salir del equipo» te deja tus apuntes; quien compartió la materia puede «Dejar de compartir» y se borra del servidor (también se borra cuando sale el último que escribía). Va cifrado de punta a punta: la llave solo está en el enlace (después del `#`) y tu servidor de Cloudflare guarda texto cifrado, sin poder saber siquiera si una foto conocida está ahí. Las fotos se mandan una sola vez aunque cambies el texto. Necesita [tu servidor de Cloudflare](#tu-servidor-de-cloudflare-una-sola-vez).
- **Huella en el Diario:** con el PIN puesto, en Diario → Protección toca «Abrir también con tu huella». En la app de Android usa el lector del teléfono (solo las huellas o la cara registradas; el PIN o el patrón del teléfono no abren el diario) y la pide sola cuando vuelves al Diario. En el navegador usa el lector del aparato (huella de Android, Windows Hello, Touch ID o Face ID) y la pide al tocar «Abrir con tu huella». El PIN siempre sigue sirviendo y quitar el PIN quita la huella. Como el PIN, protege la pantalla: no cifra lo que hay en el aparato.

## Bitácora y capturas

Cada cambio importante de Ucoral se anota en [bitacora.md](bitacora.md). Para sacar capturas en celular y computadora, en claro y oscuro: `CAPTURAS=carpeta node pruebas/humo.mjs`.

## Versión para Android (Fase 7)

La misma app, empaquetada con [Capacitor](https://capacitorjs.com). Lo que cambia: los recordatorios los programa el teléfono, así que suenan aunque Ucoral esté cerrada, sin servidor.

**Instalarla en tu teléfono (sin Google Play):** GitHub la arma sola cada vez que algo llega a `main`. En el teléfono abre [Releases → Ucoral para Android](https://github.com/Ado200/Ucoral/releases/tag/android), descarga `Ucoral.apk` y ábrelo (Android te pedirá permitir instalar apps desde tu navegador). La primera vez, permite las notificaciones y **Alarmas y recordatorios**. Tus apuntes de la web no pasan solos a la app: en la web usa **Ajustes → Descargar copia** y en la app **Cargar copia**.

**Guardar e imprimir en la app:** el navegador de la app no descarga ni imprime por su cuenta, así que «Descargar copia», «Exportar», las notas de voz y las hojas a mano abren el «Guardar como» de Android para que elijas dónde (Descargas, Drive…), y los PDF salen de la ventana de imprimir del teléfono («Guardar como PDF»). Lo hace el plugin `scripts/android/java/ArchivosPlugin.java` (desde la versión 8.18.0).

**Dictar en la app:** el navegador de la app no reconoce la voz, así que lo hace el teléfono: `scripts/android/java/Dictado.java` usa el reconocedor de Android (sin nada de Capacitor, así que también sirve en una app nativa) y `DictadoPlugin.java` lo une con la app (desde la versión 9.1.0). Con Android 13 o más nuevo escucha de corrido dentro del aparato, sin el pitido de cada frase. Si el español no está en el teléfono, Ucoral pregunta antes de bajarlo; mientras llega (o si tu Android es más viejo) puedes usar el servicio de voz del teléfono, que casi siempre es el de Google, y antes te lo pregunta. Se detiene al salir de Ucoral, y no se puede dictar y grabar una nota de voz al mismo tiempo: el teléfono le da el micrófono a una sola cosa.

**Para que cada APK nuevo se instale encima del anterior** (sin desinstalar ni perder tus apuntes) hace falta una llave de firma fija, guardada como secreto de GitHub, una sola vez: en el repositorio ve a **Settings → Secrets and variables → Actions → New repository secret**, ponle de nombre `ANDROID_FIRMA` y pega el texto de la llave (un archivo `.p12` en base64, con contraseña `ucoral` y alias `ucoral`). Para crear una en tu compu: `keytool -genkeypair -keystore ucoral.p12 -storetype pkcs12 -alias ucoral -keyalg RSA -keysize 2048 -validity 10000 -storepass ucoral -dname "CN=Ucoral"` y luego `base64 -w0 ucoral.p12`. **Guarda el archivo en un lugar seguro y no lo subas al repositorio**: es público. Sin el secreto, la app se arma igual, pero cada versión sale con otra firma.

**Abrirla en Android Studio (sin Node ni GitHub):** `npm install && node scripts/proyecto-android-studio.mjs` deja en `proyecto/Ucoral` un proyecto completo que se abre directo en Android Studio y ya no necesita nada de este repositorio:

- Las páginas de Ucoral quedan en `app/src/main/assets/public/`: ahí se editan y basta con tocar **Run** para verlas en el teléfono.
- El widget, el dictado y lo de guardar archivos quedan en `app/src/main/java/`, y las piezas de Capacitor, en `capacitor/`.
- El nombre interno es `com.ucoral.apuntes` (se cambia con `UCORAL_APP_ID`, solo antes de publicarla en Google Play). Es distinto del de la app que arma GitHub: son dos apps separadas, cada una con sus apuntes, y para pasarlos se usa **Descargar copia** y **Cargar copia**.
- Con `UCORAL_FIRMA=ruta/de/la/llave.p12`, la llave va en `firma/` y todas las versiones salen con la misma firma. **No subas esa carpeta a ningún repositorio.**
- Para Google Play: **Build → Generate Signed App Bundle or APK**. Antes de cada versión nueva sube `versionCode` en `app/build.gradle`.

GitHub revisa en cada PR que ese proyecto compile (trabajo «proyecto» de `android.yml`).

Para probar los avisos: crea una entrega con fecha dentro de dos minutos, cierra Ucoral y espera. Si no suena, revisa que Ucoral tenga permiso de notificaciones en los ajustes del teléfono.

La política de privacidad para la ficha de Google Play está en [PRIVACIDAD.md](PRIVACIDAD.md).

## Tu servidor de Cloudflare (una sola vez)

Un servidor pequeño y gratis en Cloudflare sirve para tres cosas: **compartir notas por enlace**, **materias en equipo** y **avisarte con Ucoral cerrada** en la web. Para compartir y para los equipos solo guarda texto cifrado (la llave va en el enlace, después del `#`, y no llega al servidor). Para los avisos solo guarda la dirección de push de tu navegador y la **hora** de cada aviso; el texto se queda en tu aparato. Los menús de Cloudflare cambian de vez en cuando; los nombres de abajo son los de hoy.

1. Crea una cuenta gratis en https://dash.cloudflare.com.
2. Ve a **Storage & Databases → KV**, toca **Create** y ponle `ucoral-notas`.
3. Ve a **Workers & Pages → Create → Worker**, ponle `ucoral-compartir`, borra el código de ejemplo, pega el contenido de `servidor/compartir-worker.js` y toca **Deploy**.
4. En ese Worker, ve a **Settings → Bindings → Add → KV namespace**, pon `NOTAS` como variable y elige `ucoral-notas`. Luego toca **Deploy** otra vez.
5. Para los avisos con Ucoral cerrada: en ese Worker, ve a **Settings → Triggers → Cron Triggers**, agrega uno y pon `* * * * *` (cada minuto). Cloudflare tarda hasta 15 minutos en activarlo.
6. Copia la dirección del Worker (algo como `https://ucoral-compartir.TU-USUARIO.workers.dev`) y ponla en `js/config.js`, en `SERVIDOR_COMPARTIR`.
7. En Ucoral, abre **Ajustes → Recordatorios** y marca **Avisarme aunque Ucoral esté cerrada** en cada aparato donde quieras los avisos. En iPhone primero agrega Ucoral a tu pantalla de inicio y ábrela desde ahí.

Mientras no lo hagas, compartir con clave funciona igual (no lo necesita), y los avisos llegan solo con la app abierta. Quitar un enlace lo borra del servidor al instante. Si ya tenías el Worker, pega el código nuevo y haz los pasos 5 y 7 (los equipos necesitan el código nuevo: con el de antes, Ucoral te dice que lo actualices y no se pierde nada).

**Cuánto alcanza lo gratis:** el plan gratis de Workers KV deja 1 000 escrituras y 100 000 lecturas al día para **todos** los que usen tu Ucoral. En un equipo, cada apunte que cambias y cierras son unas 2 escrituras, y cada revisión de cambios es una lectura por aparato del equipo. Para un grupo de amigos sobra; si mucha gente usa tu Ucoral, el plan de pago de Workers (5 dólares al mes) quita ese límite. Un equipo admite hasta 40 aparatos.

## Conectar con Google (una sola vez)

Para que funcione «Entrar con Google» hace falta un **Client ID** de Google. **No es secreto**: identifica a Ucoral ante Google y va dentro de `js/config.js`.

1. Entra a **https://console.cloud.google.com** con tu cuenta y crea un proyecto nuevo llamado **Ucoral**.
2. **APIs y servicios → Biblioteca:** busca **Google Drive API** y toca **Habilitar**.
3. **Google Auth Platform → Branding (Marca):** nombre de la app **Ucoral**, tu correo de soporte, el logo (`iconos/icono-512.png`), la página principal `https://ado200.github.io/Ucoral/` y la política de privacidad `https://github.com/Ado200/Ucoral/blob/main/PRIVACIDAD.md`. En «Dominios autorizados» agrega `ado200.github.io`.
4. **Audience (Público):** tipo **Externo**. Mientras pruebas, en «Usuarios de prueba» agrega los correos que usarán la app (hasta 100). Cuando quieras abrirla a todos, toca **Publicar app**. Los permisos que pide Ucoral (`drive.appdata`, `openid`, `email`) no son «sensibles», así que no requieren la revisión larga de Google.
5. **Data access (Acceso a datos):** agrega los permisos `.../auth/drive.appdata`, `openid` y `.../auth/userinfo.email`.
6. **Clients (Clientes) → Crear cliente:** tipo **Aplicación web**, nombre «Ucoral web». En **Orígenes de JavaScript autorizados** agrega `https://ado200.github.io` (y `http://localhost:8080` si pruebas en tu compu). No hace falta «URI de redireccionamiento».
7. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`) y ponlo en `js/config.js`. (Ucoral ya tiene el suyo desde la versión 8.17.0; esto es para una copia propia.)

## Ucoral Plus (apoyo voluntario)

Ucoral es gratis y nada se bloquea: Plus es solo una forma de que quien quiera te apoye. Pon tu enlace (GitHub Sponsors, Ko-fi, Buy Me a Coffee, PayPal…) en `js/config.js`, en `APOYO_URL`, empezando con `https://`. Entonces Ajustes muestra «Ucoral Plus» con el botón «Apoyar a Ucoral», que abre tu página en otra pestaña (sin decirle desde dónde vienen). Mientras esté vacío, no aparece nada.

En la app de Android no aparece: Google Play no deja llevar a pagos fuera de su sistema (solo a donaciones deducibles de impuestos), así que se queda en la versión web.

## Cómo está hecha

No necesita instalar nada para funcionar: es HTML, CSS y JavaScript (módulos), servidos tal cual por GitHub Pages.

```
index.html               la página
ver.html                 la página que abre las notas compartidas (con clave, del servidor o de un archivo)
css/                     estilos (claro y oscuro). Se cargan en el orden de index.html: no uses @import
css/fuentes.css          la letra Bricolage Grotesque, incluida en fuentes/ (funciona sin internet)
css/ucoral.css           el diseño de toda la app en un solo archivo: colores (Arrecife y los otros 5 de Ajustes),
                         letras, botones, barra lateral, barra de abajo, tarjetas, diálogos y editor
css/diario.css           el Diario
css/progreso.css         la pantalla de Progreso y sus gráficas
css/captura.css          fotos, dictado y las herramientas del editor
css/compartir.css        enlaces de solo lectura y la página ver.html
css/rico.css             el formato del editor (títulos, listas, colores)
js/app.js                pantalla: lista, filtros, editor, materias, papelera, ajustes
js/rico.js               el editor con formato (limpia el HTML antes de mostrarlo)
js/diario.js             el diario
js/huella.js             abrir el Diario con la huella (lector del teléfono en Android, WebAuthn en el navegador)
js/progreso.js           Progreso: las cifras de tu semana y sus gráficas (se calculan en el aparato)
js/captura.js            fotos, dictado y compartir desde otras apps
js/escucha.js            pasar la voz a texto: dentro del aparato si se puede, permiso para el servicio del navegador y notas de voz a texto
js/dictado-app.js        dictar en la app de Android: el reconocedor del teléfono, con la misma forma que el del navegador
js/resumen.js            resumir el apunte y sugerir tarjetas de repaso (en el aparato; con la IA del navegador si la trae)
js/widget.js             lo que la app le pasa al widget «Hoy» de Android y lo que pasa al tocarlo
js/grabadora.js          notas de voz: grabar, enlazar cada renglón a su momento y escucharlo
js/audio-db.js           el audio de las notas de voz (aparte de los apuntes, solo en este aparato)
js/compartir.js          panel «Compartir» (con clave y con tu servidor) y PDF de un apunte
js/con-clave.js          compartir con clave sin servidor: la clave, cifrar, el enlace y el archivo
js/ver.js                la página que abre una nota compartida (ver.html)
js/exportar.js           exportar una materia a Word, Markdown y PDF (se arma en el aparato)
js/guardar.js            guardar un archivo e imprimir: en el navegador o, en la app de Android, con su plugin
js/equipo.js             materias en equipo: qué se comparte, cifrar, subir y bajar cambios, choques, invitar, unirse y salir
js/apoyo.js              Ucoral Plus: el enlace para apoyar, en Ajustes (solo en la web)
js/horario-foto.js       leer el horario desde una foto
js/escaner.js            escanear: encontrar la orilla, enderezar, limpiar la foto y sacar el texto
js/ocr.js                el lector de texto (Tesseract), compartido por el escáner, el horario y la letra a mano
js/mano.js               la hoja para escribir a mano: lápiz, borrador, gestos y leer tu letra
js/trazos.js             las hojas a mano sin pantalla: guardar trazos, dibujarlos en SVG y buscar en tu letra
js/lector-worker.js      arranca el lector desde la app, para que sw.js lo guarde y sirva sin internet
js/recordatorios.js      recordatorios: suenan a su hora con la app abierta
js/push.js               avisos con la app cerrada (solo manda horas a tu servidor)
js/avisos-db.js          lo que ya avisó y lo programado, compartido con sw.js
js/datos.js              tipos de apunte, búsqueda, etiquetas y fechas (sin pantalla)
js/almacen.js            guardado en el navegador (IndexedDB)
js/cuenta.js             tu cuenta: entrar, frase secreta y sincronizar
js/nube.js               Google: permiso y Drive (carpeta oculta de la app)
js/cifrado.js            cifrar y descifrar con tu frase (AES-GCM)
js/fusion.js             juntar lo de este aparato con lo de la nube
js/config.js             el Client ID de Google (público), la dirección de tu servidor de Cloudflare y tu enlace de apoyo
js/vendor/               código de otros incluido tal cual (lector de PDF, voz y perfect-freehand para el grosor del lápiz)
servidor/                el Worker de Cloudflare: compartir por enlace, materias en equipo y avisos push
scripts/preparar-www.mjs copia la app a www/ para Android
scripts/ajustar-android.mjs permisos, versión, firma y widget «Hoy» del proyecto de Android
scripts/proyecto-android-studio.mjs arma el proyecto suelto que se abre en Android Studio, sin Node ni GitHub
scripts/android/         el widget «Hoy» de Android: su dibujo y botones (Java), colores y textos; y los plugins para guardar e imprimir y para dictar
sw.js                    modo sin conexión
manifest.webmanifest     para instalarla como app
iconos/                  ícono: una «U» hecha de coral
pruebas/humo.mjs         prueba en un navegador de verdad (con un Google y un Drive de mentira)
pruebas/fusion.mjs       prueba de juntar versiones y cifrar
pruebas/datos.mjs        prueba de entregas, fechas y horario
pruebas/archivos.mjs     revisa que todo lo que carga la app esté en la caché de sw.js
pruebas/servidor.mjs     prueba del Worker (compartir, equipos y avisos push)
pruebas/avisos.mjs       recordatorios en el navegador: a su hora y con la app cerrada (Chromium completo)
pruebas/grabadora.mjs    notas de voz con un micrófono de mentira: grabar, enlazar, escuchar, copia y borrar
pruebas/escaner-calculos.mjs las cuentas del escáner: orillas, enderezar, filtros y limpiar el texto
pruebas/escaner.mjs      escanear en un navegador: recortar, filtros, sacar texto y sin internet
pruebas/trazos.mjs       las cuentas de las hojas a mano: guardar, simplificar, SVG, renglones y buscar
pruebas/mano.mjs         escribir a mano en un navegador (lápiz con presión, mouse y dedo) y buscar en la letra
pruebas/progreso-calculos.mjs las cuentas de Progreso: semana contra la pasada, racha, materias y calificaciones
pruebas/progreso.mjs     Progreso en un navegador (gráficas, teclado, tabla, celular) y los colores de la app
pruebas/huella.mjs       abrir el Diario con la huella (lector de mentira en el navegador y en la app de Android)
pruebas/dictado.mjs      dictar y pasar notas de voz a texto con un reconocedor de voz de mentira, también en la app de Android
pruebas/equipo.mjs       materias en equipo con cuatro compañeros de mentira, el Worker de verdad y un KV en memoria
pruebas/apoyo.mjs        Ucoral Plus: qué enlaces se aceptan, cuándo aparece y cómo se abre
pruebas/calificaciones-calculos.mjs las cuentas de las calificaciones por categoría: limpiar, promedio, lo que llevas y lo que necesitas
pruebas/calificaciones.mjs calificaciones por categoría en «Editar materia» (también en el teléfono) y en Progreso
pruebas/versiones.mjs     dos aparatos cambian el mismo apunte sin internet: se guardan las dos versiones (Drive de mentira)
pruebas/copia-calculos.mjs la copia de seguridad por dentro: verificación, copia cifrada, contraseña equivocada y copias dañadas
pruebas/copia.mjs        la copia de seguridad en un navegador: normal y cifrada, revisarla y no cargar una dañada
pruebas/exportar-calculos.mjs exportar por dentro: el Word, el Markdown, el ZIP y la hoja para imprimir, revisados con otros programas
pruebas/exportar.mjs     exportar una materia en un navegador (Word, Markdown y PDF) y guardar e imprimir en la app de Android (plugin de mentira)
pruebas/progreso-datos.mjs los datos de mentira que usan las dos pruebas de Progreso
```

**Agregar un tipo de apunte nuevo:** súmalo en `TIPOS` (`js/datos.js`) y la app lo toma en cuenta.

**Pruebas:**

```
npm install --no-save --no-package-lock playwright@1.63.0 tesseract.js@5.1.1 tesseract.js-core@5.1.1 @tesseract.js-data/spa@1.0.0 hersheytext@2.0.0 markdown-it@15.0.3 mammoth@1.13.1
npx playwright install chromium
npm run test:rapidas     # las que no necesitan navegador (segundos)
npm test                 # todas, con la del navegador
```

Los tres paquetes de tesseract son para `pruebas/escaner.mjs` y `pruebas/mano.mjs`, que hacen de jsDelivr en tu compu para probar el lector sin internet (necesitan `openssl`). `hersheytext` trae letras de un solo trazo (de molde y corrida) con las que `pruebas/mano.mjs` «escribe a mano». `markdown-it` y `mammoth` leen el Markdown y el Word que exporta Ucoral, como lo haría otro programa (las pruebas de exportar también usan `python3` para abrir los ZIP).
Con `CAPTURAS=carpeta node pruebas/humo.mjs` además guarda capturas en celular y computadora, en claro y oscuro.
GitHub las corre solas en cada PR.
**Al publicar una versión con cambios en los archivos de la app,** sube el número de `CACHE` en `sw.js` (`ucoral-v34` → `ucoral-v35`) para que los teléfonos borren la copia vieja. Si agregas un archivo nuevo, súmalo a la lista `ARCHIVOS` de `sw.js`: `pruebas/archivos.mjs` avisa si se te olvida.
