# pdf.js (lector de PDF)

Copia sin cambios de `pdfjs-dist@4.10.38` (carpeta `legacy/build`, que funciona también en navegadores un poco viejos).
Lo usa «Subrayar PDF» en el editor: solo se descarga la primera vez que abres un PDF, y el PDF nunca sale de tu aparato.

Licencia: Apache 2.0 (ver `LICENSE`). Fuente: https://github.com/mozilla/pdf.js

Para actualizarlo: `npm pack pdfjs-dist@4.10.38`, descomprime y copia `package/legacy/build/pdf.min.mjs` y `pdf.worker.min.mjs` aquí.
