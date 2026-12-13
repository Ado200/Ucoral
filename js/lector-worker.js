// El trabajador del lector de texto (tesseract.js), cargado desde Ucoral y no desde un «blob»: así queda bajo
// sw.js, que guarda el lector la primera vez y después lo da sin internet.
importScripts("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js");
