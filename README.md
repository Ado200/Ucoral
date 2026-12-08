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
- **Copia de seguridad:** en Ajustes, «Descargar copia» y «Cargar copia», también para pasar tus apuntes a otro aparato.
- **Tema** claro, oscuro o automático.
- **Atajos de teclado** en computadora: `/` busca, `n` crea un apunte y `Esc` cierra.

### Cuenta y nube (Fase 2)

- **Entrar con Google** (botón ☁ arriba): tus apuntes se guardan en **tu propio Google Drive**, en la carpeta oculta de la app (`appDataFolder`). Ucoral no ve tus demás archivos.
- **Cifrados con tu frase secreta** antes de salir del aparato (AES-GCM de 256 bits; la clave se saca de la frase con PBKDF2-SHA-256, 310 000 vueltas). Ni Google ni Ucoral pueden leerlos. **Si olvidas la frase, lo de la nube no se puede recuperar** (lo de tus aparatos sí se queda).
- **Se sincronizan solos** entre celular y computadora: unos segundos después de cada cambio, al abrir la app, al volver el internet y cada 3 minutos. Si dos aparatos cambian lo mismo, gana lo último que se editó. Lo borrado para siempre no revive.
- **Sin internet** sigues usando todo; se sube al volver la conexión.
- **Salir de esta cuenta:** eliges si dejar los apuntes en ese aparato o borrarlos (para computadoras de la uni o prestadas).
- **Borrar mis apuntes de la nube** quita la copia de tu Drive.
- Sin cuenta, Ucoral funciona igual que antes, solo en el aparato.

Ver [PRIVACIDAD.md](PRIVACIDAD.md).

### Escuela: entregas, recordatorios y horario (Fase 3)

- **Entregas:** nuevo tipo en el botón +. Llevan fecha y hora límite, qué son (tarea, examen, proyecto, exposición o práctica) y en qué van (pendiente, en proceso o entregada). En la tarjeta, «Ya la entregué» la marca con un toque.
- **Vista «Entregas»:** las agrupa en Vencidas, Hoy, Mañana, Esta semana, Más adelante, Sin fecha y Entregadas. Lo vencido se marca en rojo y con palabras («venció hace 2 días»). El filtro muestra cuántas tienes esta semana.
- **Recordatorios** en cualquier apunte: «1 día antes», «1 hora antes» y otras opciones para entregas, «Mañana a las 8:00» o la fecha y hora que elijas. Una entrega nueva trae «1 día antes». En la web llegan como notificación mientras Ucoral está abierta (aunque sea en otra pestaña). Lo que sonó con la app cerrada se muestra al abrirla. En la versión de tienda (Fase 7) llegarán siempre.
- **Horario de clases:** en cada materia agregas sus clases (día, hora y salón) y al profesor o profesora. La vista «Horario» es una cuadrícula de la semana en computadora y una lista por día (empezando por hoy) en el celular, con la clase de ahora marcada.
- **«Hoy»** arriba de tu lista: qué clase tienes ahora o cuál sigue, y cuántas entregas tienes vencidas, para hoy, para mañana y esta semana.
- **Calificaciones por materia** con promedio ponderado (o simple, si no pones cuánto vale cada una).
- **Archivar materias** de un semestre pasado: sus apuntes se guardan pero ya no salen en tu lista ni en tu horario. Las encuentras en «Archivadas».
- Todo esto se sincroniza con tu cuenta, igual que tus apuntes.

## Lo que sigue

1. **Fase 1 · Base:** ✅
2. **Fase 2 · Cuenta y nube:** ✅ entrar con Google, guardar en tu propio Drive, cifrado y sincronizar entre aparatos.
3. **Fase 3 · Entregas y recordatorios:** ✅ entregas con fecha límite, recordatorios, horario de clases, calificaciones y archivar semestres.
4. **Fase 4 · Diario** con calendario.
5. **Fase 5 · Captura:** compartir desde otras apps, fotos del pizarrón y dictado por voz.
6. **Fase 6 · Compartir** apuntes y listas con compañeros.
7. **Fase 7 · Tiendas:** Play Store y App Store.

## Conectar con Google (una sola vez)

Para que funcione «Entrar con Google» hace falta un **Client ID** de Google. **No es secreto**: identifica a Ucoral ante Google y va dentro de `js/config.js`.

1. Entra a **https://console.cloud.google.com** con tu cuenta y crea un proyecto nuevo llamado **Ucoral**.
2. **APIs y servicios → Biblioteca:** busca **Google Drive API** y toca **Habilitar**.
3. **Google Auth Platform → Branding (Marca):** nombre de la app **Ucoral**, tu correo de soporte, el logo (`iconos/icono-512.png`), la página principal `https://ado200.github.io/Ucoral/` y la política de privacidad `https://github.com/Ado200/Ucoral/blob/main/PRIVACIDAD.md`. En «Dominios autorizados» agrega `ado200.github.io`.
4. **Audience (Público):** tipo **Externo**. Mientras pruebas, en «Usuarios de prueba» agrega los correos que usarán la app (hasta 100). Cuando quieras abrirla a todos, toca **Publicar app**. Los permisos que pide Ucoral (`drive.appdata`, `openid`, `email`) no son «sensibles», así que no requieren la revisión larga de Google.
5. **Data access (Acceso a datos):** agrega los permisos `.../auth/drive.appdata`, `openid` y `.../auth/userinfo.email`.
6. **Clients (Clientes) → Crear cliente:** tipo **Aplicación web**, nombre «Ucoral web». En **Orígenes de JavaScript autorizados** agrega `https://ado200.github.io` (y `http://localhost:8080` si pruebas en tu compu). No hace falta «URI de redireccionamiento».
7. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`) y ponlo en `js/config.js`.



No necesita instalar nada para funcionar: es HTML, CSS y JavaScript (módulos), servidos tal cual por GitHub Pages.

```
index.html               la página
css/ucoral.css           estilos (arena, turquesa y coral; claro y oscuro)
js/app.js                pantalla: lista, filtros, editor, materias, papelera, ajustes
js/datos.js              tipos de apunte, búsqueda, etiquetas y fechas (sin pantalla)
js/almacen.js            guardado en el navegador (IndexedDB)
js/cuenta.js             tu cuenta: entrar, frase secreta y sincronizar
js/nube.js               Google: permiso y Drive (carpeta oculta de la app)
js/cifrado.js            cifrar y descifrar con tu frase (AES-GCM)
js/fusion.js             juntar lo de este aparato con lo de la nube
js/config.js             el Client ID de Google (público)
sw.js                    modo sin conexión
manifest.webmanifest     para instalarla como app
iconos/                  ícono: una «U» hecha de coral
pruebas/humo.mjs         prueba en un navegador de verdad (con un Google y un Drive de mentira)
pruebas/fusion.mjs       prueba de juntar versiones y cifrar
```

**Agregar un tipo de apunte nuevo:** súmalo en `TIPOS` (`js/datos.js`) y la app lo toma en cuenta.

**Pruebas:**

```
npm install --no-save --no-package-lock playwright
npx playwright install chromium
node pruebas/fusion.mjs
node pruebas/humo.mjs
```

Con `CAPTURAS=carpeta node pruebas/humo.mjs` además guarda capturas en celular y computadora, en claro y oscuro.
GitHub las corre solas en cada PR.
**Al publicar una versión con cambios en los archivos de la app,** sube el número de `CACHE` en `sw.js` (`ucoral-v1` → `ucoral-v2`) para que los teléfonos borren la copia vieja.
