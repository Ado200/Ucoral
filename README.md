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

Por ahora todo se guarda **solo en tu aparato** (ver [PRIVACIDAD.md](PRIVACIDAD.md)).

## Lo que sigue

1. **Fase 1 · Base:** ✅ (esta)
2. **Fase 2 · Cuenta y nube:** entrar con Google, guardar en tu propio Drive, cifrado y sincronizar entre aparatos.
3. **Fase 3 · Entregas y recordatorios:** fechas de entrega, avisos en el teléfono y horario de clases.
4. **Fase 4 · Diario** con calendario.
5. **Fase 5 · Captura:** compartir desde otras apps, fotos del pizarrón y dictado por voz.
6. **Fase 6 · Compartir** apuntes y listas con compañeros.
7. **Fase 7 · Tiendas:** Play Store y App Store.

## Para desarrollar

No necesita instalar nada para funcionar: es HTML, CSS y JavaScript (módulos), servidos tal cual por GitHub Pages.

```
index.html               la página
css/ucoral.css           estilos (arena, turquesa y coral; claro y oscuro)
js/app.js                pantalla: lista, filtros, editor, materias, papelera, ajustes
js/datos.js              tipos de apunte, búsqueda, etiquetas y fechas (sin pantalla)
js/almacen.js            guardado en el navegador (IndexedDB)
sw.js                    modo sin conexión
manifest.webmanifest     para instalarla como app
iconos/                  ícono: una «U» hecha de coral
pruebas/humo.mjs         prueba en un navegador de verdad
```

**Agregar un tipo de apunte nuevo:** súmalo en `TIPOS` (`js/datos.js`) y la app lo toma en cuenta.

**Pruebas:**

```
npm install --no-save --no-package-lock playwright
npx playwright install chromium
node pruebas/humo.mjs
```

Con `CAPTURAS=carpeta node pruebas/humo.mjs` además guarda capturas en celular y computadora, en claro y oscuro.
GitHub las corre solas en cada PR.

**Publicación:** cada vez que algo llega a `main`, el flujo «Publicar en GitHub Pages» (`.github/workflows/publicar.yml`) sube solo los archivos de la app a https://ado200.github.io/Ucoral/. En **Settings → Pages**, la «Fuente» debe estar en **GitHub Actions**. Si alguna vez no se publica, en la pestaña **Actions** se puede correr a mano con «Run workflow».


**Al publicar una versión con cambios en los archivos de la app,** sube el número de `CACHE` en `sw.js` (`ucoral-v1` → `ucoral-v2`) para que los teléfonos borren la copia vieja.
