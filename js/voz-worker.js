// Motor de voz en segundo plano: el modelo (63 MB) y la síntesis corren aquí, fuera de la página,
// para que la app no se congele al leer en voz alta.
import { predict } from "./vendor/piper-tts-web.js";

self.onmessage = async ({ data: { id, texto, voiceId } }) => {
  try {
    const wav = await predict({ text: texto, voiceId });
    self.postMessage({ id, wav });
  } catch (e) {
    self.postMessage({ id, error: String((e && e.message) || e) });
  }
};
