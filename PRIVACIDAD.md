# Aviso de privacidad de Ucoral

**Última actualización:** 13 de diciembre de 2026

Ucoral es un proyecto independiente mantenido por Ado200. Para preguntas sobre tus datos, abre un aviso en https://github.com/Ado200/Ucoral/issues

## Sin cuenta

Si no entras con Google, tus apuntes, pendientes, ideas, entregas, materias (con su horario, profesor y calificaciones), etiquetas y preferencias se guardan **solo en el navegador de tu aparato**. Nada se envía a ningún servidor.

## Con cuenta (opcional)

Si tocas **«Entrar con Google»**:

- **Qué pedimos a Google:**
  - Permiso para guardar en la **carpeta oculta de Ucoral en tu Google Drive** (`drive.appdata`). Con ese permiso Ucoral **no puede ver, abrir ni cambiar tus demás archivos de Drive**.
  - Tu **correo**, solo para mostrarte con qué cuenta entraste.
- **Qué se guarda en tu Drive:** un solo archivo con tus apuntes y materias, **cifrado en tu aparato con tu frase secreta** antes de subirse (AES-GCM de 256 bits). Sin tu frase nadie puede leerlo: ni Google, ni quien mantiene Ucoral. Junto al archivo cifrado van datos técnicos sin contenido: la «sal» del cifrado y la fecha de cambio. Dentro del archivo cifrado, cada aparato deja una marca al azar que no dice qué aparato es; sirve para notar si dos aparatos guardaron al mismo tiempo y que no se pierda lo de ninguno.
- **Tu frase secreta nunca sale de tu aparato** y no se guarda en ningún lado. En cada aparato se guarda solo una clave derivada de ella, que el navegador no deja exportar.
- **Ucoral no tiene servidor para tus apuntes**: van directo de tu aparato a tu Drive. El único servidor que existe sirve para lo que tú decides compartir (ver «Compartir por enlace con tu servidor» y «Materias en equipo»; compartir con clave no lo usa) y para los avisos con la app cerrada, si los activas (ver «Recordatorios»).
- **Horario, calificaciones y entregas** viajan dentro del mismo archivo cifrado.
- **El permiso de Google** dura poco y se renueva mientras usas la app. No se guarda tu contraseña de Google.

## Compartir con clave (sin servidor)

Solo si tocas **«Compartir»** en una nota y copias el enlace o guardas el archivo:

- La nota se cifra en tu aparato con la clave que ves (AES-GCM de 256 bits; la llave sale de la clave con PBKDF2-SHA-256 y 600 000 vueltas) y va completa **dentro del enlace**, después del `#`, o dentro del archivo `.ucoral`. No pasa por ningún servidor: el navegador nunca manda lo que va después del `#`.
- La clave no va en el enlace ni en el archivo. Sin ella nadie puede leer la nota, ni quien vea el enlace en un chat, ni GitHub, que sirve la página.
- Van el título, el texto con su formato, los pendientes, la fecha de una entrega, el nombre de la materia y (en el archivo, o en el enlace si caben) las fotos y hojas a mano. **No van** tus etiquetas, recordatorios, tarjetas, notas de voz, subrayados ni si ya entregaste.
- Es una copia: lo que cambies después no le llega a quien la recibió, y no se puede quitar. Quien la abre puede guardarla en su Ucoral; se queda solo en su aparato.

## Compartir por enlace con tu servidor (opcional)

Si conectaste tu servidor de Cloudflare, también aparece un enlace que se puede actualizar o quitar:

- La nota se cifra en tu aparato con una llave nueva que solo existe en el enlace. El enlace lleva la llave después del `#`, y el navegador no la envía a ningún servidor.
- Lo que se guarda en el servidor de Cloudflare es el texto cifrado, sin llave. Nadie, tampoco quien mantiene Ucoral, puede leerlo sin el enlace.
- Quien tiene el enlace puede leer la nota, pero no cambiarla. Puedes **actualizar** la copia o **quitar el enlace**: al quitarlo, el texto cifrado se borra del servidor.

## Materias en equipo (opcional)

Solo si tocas **«Compartir»** en una materia, o abres el enlace de invitación que te pasó un compañero:

- **Qué se comparte con tu equipo:** de la materia, su nombre, su profesor y su horario; de sus apuntes, pendientes y entregas, el título, el texto, las listas, las fotos, las hojas a mano, las etiquetas, la fecha y si están en la papelera. Tus compañeros lo ven y lo pueden cambiar, y tú lo de ellos.
- **Qué sigue siendo solo tuyo:** si ya entregaste, tus recordatorios, lo que fijaste, tus tarjetas de repaso, tus notas de voz, tus subrayados, tus calificaciones, tu meta y el color (el color solo se le propone a quien entra, que puede cambiarlo). **El Diario nunca se comparte**, ni los apuntes de otras materias.
- **Va cifrado de punta a punta:** todo se cifra en tu aparato (AES-GCM de 256 bits) con una llave que solo existe en el enlace de invitación, después del `#`, y el navegador no la envía a ningún servidor. Así, el servidor de Cloudflare de Ucoral guarda solo texto cifrado. Nadie, tampoco quien mantiene Ucoral, puede leerlo sin el enlace. Las fotos se guardan con un nombre que depende de esa llave, así que tampoco se puede saber si una foto conocida está en el equipo.
- **Lo que el servidor sí ve** son datos técnicos sin contenido: nombres al azar del equipo, de cada aparato y de cada apunte, cuándo cambió cada uno y cuánto pesa (también cuántos apuntes hay), y una huella de los códigos de acceso (no los códigos).
- **Quien tenga el enlace entra al equipo**, puede leer y editar, y no hay forma de saber quién es: pásalo solo a tus compañeros. Si se escapa, quien compartió la materia puede tocar «Dejar de compartir» y volver a compartirla: el enlace viejo deja de servir y a tus compañeros les pasa el nuevo.
- **Salir del equipo:** tus copias se quedan contigo y dejas de recibir cambios. Tus compañeros siguen teniendo todo. Borrar la materia también te saca del equipo. Si eras el último que escribía en el equipo, se borra del servidor todo lo del equipo.
- **Dejar de compartir** (solo quien la compartió): se borra del servidor todo lo del equipo, incluidas las fotos. A cada quien le quedan sus copias, y Ucoral le avisa que el equipo terminó. Las fotos de los apuntes que se borraron para siempre se quedan cifradas en el servidor hasta que el equipo se borra.
- **Quién lo guarda:** tu enlace y tus llaves se guardan en tu aparato y, si tienes cuenta, en tu archivo cifrado de Drive (así tus otros aparatos también entran). También van en «Descargar copia» (ver «Copias de seguridad»).

## Dictado, fotos, escaneos, notas de voz y hojas a mano

- El **dictado**, si tu navegador puede (Chrome y Edge 139 o más nuevos en computadora, Firefox 160 o más nuevo), pasa tu voz a texto dentro de tu aparato: tu voz no sale de él. La primera vez, con tu permiso, el navegador baja el español (unos 60 MB) de su propio servidor; esa descarga no lleva tu voz. Si el navegador no puede (por ejemplo Chrome en Android o Safari), Ucoral te pregunta antes de usar su servicio de voz y te dice de quién es: en Chrome y Android, de Google; en Safari y el iPhone, de Apple; en Edge, de Microsoft. Ese servicio recibe tu voz mientras dictas. Tu respuesta se guarda solo en ese aparato y la puedes quitar en Ajustes → Dictado. Ucoral no guarda el audio del dictado.
- En la **app de Android** el dictado lo hace el reconocedor del teléfono. Con Android 13 o más nuevo y el español bajado, tu voz se pasa a texto dentro del teléfono y no sale de él; la primera vez, con tu permiso, Android baja el español. Si tu teléfono no puede, o mientras lo baja, Ucoral te pregunta antes de usar su servicio de voz (casi siempre el de Google) y te dice de quién es; ese servicio recibe tu voz mientras dictas. Ucoral deja de escuchar al salir de la app.
- **Pasar una nota de voz a texto** solo se ofrece cuando el navegador lo hace dentro de tu aparato. La grabación no sale de él para eso.
- Las **notas de voz** se graban y se guardan solo en tu aparato. El audio no sale de él: aunque tengas cuenta, a tu Drive solo viaja la lista de grabaciones (cuánto duran y qué renglones están enlazados), cifrada como el resto. El audio sí va dentro de «Descargar copia». Se borra al tocar «Quitar» o al borrar para siempre el apunte.
- Las **fotos** se quedan dentro de la nota, comprimidas en tu aparato. Si tienes cuenta, viajan con ella, cifradas.
- Al **escanear** o **leer tu horario desde una foto**, recortar, enderezar y leer el texto pasa en tu aparato: la foto no sale de él. La primera vez, Ucoral descarga el lector de texto (unos 6 MB) desde jsDelivr y lo guarda para usarlo sin internet. Esa descarga no lleva tu foto ni tu texto. El escaneo se guarda en la nota como cualquier otra foto.
- Las **hojas a mano** se guardan dentro de la nota (los trazos, no una foto) y, si tienes cuenta, viajan con ella, cifradas. Leer tu letra pasa en tu aparato: con el reconocedor de letra del navegador, si lo trae (funciona sin internet), o con el mismo lector de texto del escáner. Tu letra no sale de tu aparato para leerse.
- La **huella** (o la cara) para abrir el Diario la revisa tu aparato: Ucoral nunca la ve ni la guarda. En la app de Android, el teléfono solo le contesta si fuiste tú. En el navegador, tu aparato crea una llave solo para Ucoral y Ucoral guarda únicamente el número de esa llave, en ese aparato. No se sincroniza ni sale de ahí.

## Resúmenes y tarjetas sugeridas

- **Resumir** y las **tarjetas sugeridas** se hacen en tu aparato: Ucoral elige las frases y arma las tarjetas sin mandar tu apunte a ningún lado.
- Si tu navegador trae su propia IA (Chrome 138 o más nuevo en computadora) y tocas «Resumir con la IA de tu navegador», el resumen también se hace dentro de tu aparato. La primera vez, el navegador baja esa IA (varios GB) de su propio servidor; esa descarga no lleva tu apunte. Ucoral no usa ninguna IA en internet.

## Widget «Hoy» (app de Android)

- Si pones el widget en tu pantalla de inicio, ahí se ve tu próxima clase (materia, hora y salón), cuántas entregas tienes, el título de la siguiente y cuántas tarjetas te tocan. Quien vea tu pantalla de inicio también lo ve: si no quieres, no lo pongas o quítalo (mantenlo presionado → Quitar).
- Para dibujarlo con la app cerrada, Ucoral guarda esos datos dentro del teléfono, en su espacio privado. No salen del teléfono ni se suben a ningún lado. Nunca lleva el Diario ni el texto de tus apuntes.

## Lo que no hacemos

- No usamos analítica, anuncios ni rastreadores. Las cifras y gráficas de «Progreso» (cuánto estudias, tu racha, tus promedios) se calculan en tu aparato con lo que ya anotaste y no se envían a ningún lado. El color y el tema que eliges se guardan solo en ese aparato.
- No vendemos ni compartimos tus datos.
- No leemos el resto de tu Google Drive ni de tu cuenta.

## Servicios de terceros

- **GitHub Pages:** desde ahí se descarga la app. Como en cualquier página web, GitHub puede registrar datos técnicos de la visita (por ejemplo, la dirección IP) según su política de privacidad.
- **Google** (inicio de sesión y Drive), solo si entras con tu cuenta. Aplican las políticas de Google.
- **jsDelivr**, solo la primera vez que sacas texto de una foto, lees tu horario desde una foto o Ucoral lee tu letra a mano: de ahí se descarga el lector de texto. Como cualquier página, puede registrar datos técnicos de la descarga (por ejemplo, la dirección IP). No recibe tus fotos, tu letra ni tus apuntes.
- **Cloudflare**, solo si compartes una nota por enlace, compartes una materia o entras al equipo de alguien, o activas «Avisarme aunque Ucoral esté cerrada» (ver «Recordatorios»). Como cualquier servidor, puede registrar datos técnicos de la conexión (por ejemplo, la dirección IP). No puede leer tus apuntes.
- **El servicio de push de tu navegador** (Google, Mozilla, Apple o Microsoft), solo si activas esos avisos: entrega el «despierta» a tu aparato. No lleva ningún texto.
- **La página de apoyo de Ucoral Plus** (por ejemplo GitHub Sponsors o Ko-fi), solo si tocas «Apoyar a Ucoral» en Ajustes: se abre en otra pestaña, fuera de Ucoral, sin decirle desde dónde vienes, y aplican sus políticas. Ucoral no sabe si apoyaste y no le manda nada.

## Copias de seguridad

«Descargar copia» (en Ajustes) crea un archivo en tu aparato, con tus notas de voz incluidas. Se hace todo en tu aparato: la copia no pasa por ningún servidor. Si no la cifras, va **sin cifrar**: quien tenga el archivo puede leerlo y, si tienes materias en equipo, también lleva sus enlaces (con la llave), así que podría entrar a esos equipos. Si marcas «Cifrarla con una contraseña», el archivo va cifrado (AES-GCM de 256 bits; la clave sale de tu contraseña con PBKDF2-SHA-256, 310 000 vueltas) y sin la contraseña nadie puede abrirlo, ni Ucoral; solo la fecha de la copia queda a la vista. La contraseña no se guarda en ningún lado. Cada copia trae una verificación (cuántos apuntes, materias y notas de voz y una huella SHA-256) para saber si el archivo cambió o se dañó. Ese archivo es tuyo: cuídalo.

## Exportar una materia

«Exportar» (en cada materia) arma un archivo de Word, Markdown o PDF **en tu aparato**: no pasa por ningún servidor ni usa internet. Lleva los apuntes, entregas, pendientes e ideas de esa materia (con sus fotos y hojas a mano, si lo eliges) y tus calificaciones. **El Diario nunca va**, ni lo que está en la papelera, ni los apuntes de otras materias; las notas de voz solo se mencionan (el audio no va). El archivo va **sin cifrar**: quien lo tenga puede leerlo. El PDF sale de la ventana de imprimir de tu navegador o de tu teléfono. En la app de Android, ese archivo, la copia de seguridad, las notas de voz y las hojas a mano se guardan donde tú eliges con el «Guardar como» de Android.

## Cómo borrar tus datos

- **En este aparato:** «Salir de esta cuenta → Borrarlos de aquí», o borra los datos del sitio en tu navegador.
- **En tu Drive:** «Tu cuenta → Borrar mis apuntes de la nube».
- **Quitar el permiso a Ucoral:** entra a https://myaccount.google.com/connections, busca **Ucoral** y quita el acceso. Google también borra la carpeta oculta de la app.

## Recordatorios

Los recordatorios los muestra tu propio navegador, sin pasar por ningún servidor. En la app de Android los programa y los muestra el propio teléfono, también sin servidor. Si das permiso de notificaciones, ese permiso se queda en tu navegador y lo puedes quitar cuando quieras. Qué recordatorios ya sonaron se anota solo en tu aparato.

**Avisarme aunque Ucoral esté cerrada (opcional, en la web).** Está apagado hasta que lo activas en Ajustes. Al activarlo, el servidor de Cloudflare de Ucoral guarda la dirección de push de tu navegador y la **hora** de tus próximos avisos (solo números). Nunca recibe el título, el texto ni la materia: a esa hora manda un aviso vacío y tu aparato arma el recordatorio con lo que tiene guardado. Al desactivarlo, el servidor borra tu aparato y sus horas.

## Cambios a este aviso

Si cambia la forma en que se manejan tus datos, se actualizará este aviso y la fecha de arriba.
