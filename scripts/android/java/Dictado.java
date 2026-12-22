package io.github.ado200.ucoral;

import android.annotation.SuppressLint;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.Settings;
import android.speech.ModelDownloadListener;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.annotation.RequiresApi;

import java.io.IOException;
import java.io.OutputStream;
import java.util.List;
import java.util.Locale;

/**
 * Pasar la voz a texto con el reconocedor de Android (SpeechRecognizer). Solo usa Android, nada de Capacitor ni del
 * WebView: DictadoPlugin.java lo une con la app web, y sirve igual en una app nativa. Pide el permiso del micrófono
 * quien lo use, antes de empezar().
 *
 * En Android 13 o más nuevo la app abre el micrófono y le pasa el sonido al reconocedor por un tubo
 * (EXTRA_AUDIO_SOURCE): escucha de corrido, sin el pitido de cada frase. Si el reconocedor no sabe usar el tubo, o en
 * Android más viejo, él mismo abre el micrófono y se vuelve a encender después de cada frase.
 */
public class Dictado {

    /** Lo que se va oyendo. Siempre llega en el hilo principal. */
    public interface Oyente {
        void alOir(int sesion, String texto);

        /**
         * error: null si lo paraste tú; si no, «pausa», «silencio», «audio-capture», «network», «servicio-sin-permiso»,
         * «language-not-supported», «service-not-allowed» (falta el idioma en el aparato) o «se-detuvo».
         */
        void alTerminar(int sesion, String error);
    }

    /** estado: null si no se pudo. idioma: el que tiene el teléfono, o null. */
    public interface Respuesta {
        void con(String estado, String idioma);
    }

    private static final int HZ = 16000;
    private static final int ESPERA_CONSULTA = 5000;       // hay reconocedores que nunca contestan
    private static final int ESPERA_BAJAR = 5 * 60 * 1000;
    private static final int ESPERA_ULTIMA_FRASE = 4000;   // al parar, el reconocedor todavía entrega lo último que oyó
    private static final int VUELTAS_VACIAS = 3;           // sin tubo, cada vuelta en silencio suena: a la tercera se apaga
    private static final int FALLOS_SEGUIDOS = 3;

    private final Handler principal = new Handler(Looper.getMainLooper());   // SpeechRecognizer solo vive en este hilo
    private final Context contexto;
    private final Oyente oyente;
    private Sesion actual;

    public Dictado(Context contexto, Oyente oyente) {
        this.contexto = contexto;
        this.oyente = oyente;
    }

    // ---------- Qué puede este teléfono ----------
    /** Android 13 o más nuevo con reconocedor propio: la voz no sale del teléfono. */
    public boolean hayEnAparato() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && SpeechRecognizer.isOnDeviceRecognitionAvailable(contexto);
    }

    /** El servicio de voz del teléfono; casi siempre manda la voz a internet. */
    public boolean hayServicio() {
        return SpeechRecognizer.isRecognitionAvailable(contexto);
    }

    private ComponentName servicioDeVoz() {
        try {
            String s = Settings.Secure.getString(contexto.getContentResolver(), "voice_recognition_service");
            return s == null ? null : ComponentName.unflattenFromString(s);
        } catch (Exception e) {
            return null;
        }
    }

    /** De quién es, para decírselo a la persona antes de usarlo; vacío si no se sabe (no se inventa). */
    public String nombreDelServicio() {
        ComponentName c = servicioDeVoz();
        if (c == null) return "";
        if (c.getPackageName().startsWith("com.google.")) return "Google";
        if (c.getPackageName().startsWith("com.samsung.")) return "Samsung";
        try {
            PackageManager pm = contexto.getPackageManager();
            return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(c.getPackageName(), 0)));
        } catch (Exception e) {
            return "";
        }
    }

    // ---------- El español dentro del teléfono ----------
    private static Intent pedido(String idioma) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        if (idioma != null) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, idioma);
        return i;
    }

    private static void destruir(SpeechRecognizer r) {
        if (r == null) return;
        try {
            r.destroy();
        } catch (Throwable e) {
            // Algunas versiones de Android fallan al soltar un servicio que ya se había ido
        }
    }

    // El que prefieres si está; si no, cualquier otro del mismo idioma («es-AR» sirve si no hay «es-MX»)
    static String elegir(List<String> preferidos, List<String> hay) {
        for (String p : preferidos) for (String h : hay) if (h.replace('_', '-').equalsIgnoreCase(p)) return h;
        for (String p : preferidos) {
            String base = p.split("-")[0].toLowerCase(Locale.ROOT);
            for (String h : hay) if (h.toLowerCase(Locale.ROOT).split("[-_]")[0].equals(base)) return h;
        }
        return null;
    }

    /**
     * Cómo está el idioma dentro del teléfono: «available» (listo), «downloadable» (falta bajarlo), «downloading» o
     * «unavailable». idiomas: los que sirven, primero el preferido.
     */
    public void consultar(List<String> idiomas, Respuesta respuesta) {
        if (idiomas.isEmpty() || !hayEnAparato()) respuesta.con("unavailable", null);
        else principal.post(() -> Trece.consultar(this, idiomas, respuesta));
    }

    /**
     * «listo», «programado» (Android lo bajará cuando pueda) o «ventana» (Android 13 muestra su propia ventana y no
     * avisa cómo terminó: hay que volver a consultar).
     */
    public void bajar(String idioma, Respuesta respuesta) {
        if (idioma == null || !hayEnAparato()) {
            respuesta.con(null, null);
            return;
        }
        principal.post(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) Catorce.bajar(this, idioma, respuesta);
            else Trece.bajar(this, idioma, respuesta);
        });
    }

    // Contesta una sola vez, aunque el reconocedor avise dos veces o nunca
    private final class UnaVez {
        private final Respuesta respuesta;
        private final SpeechRecognizer r;
        private boolean lista;

        UnaVez(Respuesta respuesta, SpeechRecognizer r) {
            this.respuesta = respuesta;
            this.r = r;
        }

        void con(String estado, String idioma) {
            principal.post(() -> {
                if (lista) return;
                lista = true;
                destruir(r);
                respuesta.con(estado, idioma);
            });
        }

        void trasEsperar(int ms, String estado) {
            principal.postDelayed(() -> con(estado, null), ms);
        }
    }

    // Lo que solo existe en Android 13 o más nuevo va en su propia clase: los teléfonos más viejos no la cargan
    @RequiresApi(33)
    private static final class Trece {
        static void consultar(Dictado d, List<String> idiomas, Respuesta respuesta) {
            SpeechRecognizer r = SpeechRecognizer.createOnDeviceSpeechRecognizer(d.contexto);
            UnaVez u = d.new UnaVez(respuesta, r);
            u.trasEsperar(ESPERA_CONSULTA, "unavailable");
            r.checkRecognitionSupport(pedido(idiomas.get(0)), d.principal::post, new RecognitionSupportCallback() {
                @Override
                public void onSupportResult(RecognitionSupport s) {
                    String listo = elegir(idiomas, s.getInstalledOnDeviceLanguages());
                    if (listo != null) {
                        u.con("available", listo);
                        return;
                    }
                    String bajando = elegir(idiomas, s.getPendingOnDeviceLanguages());
                    if (bajando != null) {
                        u.con("downloading", bajando);
                        return;
                    }
                    String falta = elegir(idiomas, s.getSupportedOnDeviceLanguages());
                    u.con(falta != null ? "downloadable" : "unavailable", falta);
                }

                @Override
                public void onError(int error) {
                    u.trasEsperar(100, "unavailable");   // el de Google a veces avisa un error y luego sí contesta
                }
            });
        }

        static void bajar(Dictado d, String idioma, Respuesta respuesta) {
            SpeechRecognizer r = SpeechRecognizer.createOnDeviceSpeechRecognizer(d.contexto);
            r.triggerModelDownload(pedido(idioma));
            respuesta.con("ventana", idioma);
            d.principal.postDelayed(() -> destruir(r), ESPERA_BAJAR);
        }
    }

    @RequiresApi(34)
    private static final class Catorce {
        static void bajar(Dictado d, String idioma, Respuesta respuesta) {
            SpeechRecognizer r = SpeechRecognizer.createOnDeviceSpeechRecognizer(d.contexto);
            UnaVez u = d.new UnaVez(respuesta, r);
            u.trasEsperar(ESPERA_BAJAR, "programado");
            r.triggerModelDownload(pedido(idioma), d.principal::post, new ModelDownloadListener() {
                @Override
                public void onProgress(int porciento) {
                }

                @Override
                public void onSuccess() {
                    u.con("listo", idioma);
                }

                @Override
                public void onScheduled() {
                    u.con("programado", idioma);
                }

                @Override
                public void onError(int error) {
                    // Sí puede bajarlo, pero no contar cómo va: igual que en Android 13
                    if (error == SpeechRecognizer.ERROR_CANNOT_LISTEN_TO_DOWNLOAD_EVENTS) u.con("ventana", idioma);
                    else u.con(null, null);
                }
            });
        }
    }

    // ---------- Escuchar ----------
    /** Escucha hasta parar(sesion). Hace falta el permiso del micrófono. Si ya había otra sesión, la cierra. */
    public void empezar(int sesion, String idioma, boolean enAparato) {
        principal.post(() -> {
            if (actual != null) actual.cerrar(null);
            actual = new Sesion(sesion, idioma, enAparato && hayEnAparato());
            actual.escuchar();
        });
    }

    /** Desde el hilo principal. */
    public boolean escuchando() {
        return actual != null;
    }

    /** Deja de oír. La última frase todavía llega a alOir y después alTerminar. */
    public void parar(int sesion) {
        principal.post(() -> { if (actual != null && actual.id == sesion) actual.parar(); });
    }

    /**
     * Corta ya, entregando lo que iba a medias. Hay que llamarlo desde el hilo principal al salir de la app o apagar la
     * pantalla (Android ya no presta el micrófono), con «pausa» como error.
     */
    public void cerrar(String error) {
        if (actual != null) actual.cerrar(error);
    }

    // Desde que tocas «Dictar» hasta que lo paras. Puede llevar varias vueltas: el reconocedor se apaga y se vuelve a encender.
    private final class Sesion {
        final int id;
        final String idioma;
        final boolean enAparato;
        boolean conTubo, huboTexto, parando, cerrada;
        int vacias, fallos;
        Vuelta vuelta;

        Sesion(int id, String idioma, boolean enAparato) {
            this.id = id;
            this.idioma = idioma;
            this.enAparato = enAparato;
            ComponentName servicio = servicioDeVoz();
            // El tubo lo entienden el reconocedor del teléfono y el de Google
            conTubo = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && (enAparato || (servicio != null && servicio.getPackageName().startsWith("com.google.")));
        }

        void escuchar() {
            if (cerrada) return;
            if (parando) {
                cerrar(null);
                return;
            }
            vuelta = new Vuelta(this);
            try {
                vuelta.empezar();
            } catch (Exception e) {
                cerrar("audio-capture");
            }
        }

        void entregar(String texto) {
            if (cerrada || texto == null || texto.trim().isEmpty()) return;
            huboTexto = true;
            vacias = 0;
            fallos = 0;
            oyente.alOir(id, texto.trim());
        }

        void otraVuelta() {
            if (parando) cerrar(null);
            else principal.postDelayed(this::escuchar, 100);
        }

        // Nadie habló en toda la vuelta
        void enSilencio() {
            vacias++;
            if (conTubo && !huboTexto && vacias >= 2) {   // quizá este reconocedor no oye el tubo: que abra él el micrófono
                conTubo = false;
                vacias = 0;
            }
            if (!conTubo && vacias >= VUELTAS_VACIAS) cerrar("silencio");
            else otraVuelta();
        }

        void fallar(int codigo, boolean rapido) {
            if (parando) {
                cerrar(null);
                return;
            }
            switch (codigo) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                    if (rapido && ++fallos >= FALLOS_SEGUIDOS) cerrar("se-detuvo");
                    else enSilencio();
                    return;
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                case SpeechRecognizer.ERROR_SERVER:
                    cerrar(enAparato ? "se-detuvo" : "network");
                    return;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:   // Ucoral sí tiene permiso: le falta al servicio de voz
                    cerrar("servicio-sin-permiso");
                    return;
                case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
                case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
                    cerrar(enAparato ? "service-not-allowed" : "language-not-supported");   // «service-not-allowed»: falta el idioma en el aparato
                    return;
                default:   // ocupado, desconectado, error de audio…: se intenta otra vez, sin el tubo si nunca funcionó
                    if (conTubo && !huboTexto) conTubo = false;
                    if (++fallos >= FALLOS_SEGUIDOS) cerrar(codigo == SpeechRecognizer.ERROR_AUDIO ? "audio-capture" : "se-detuvo");
                    else otraVuelta();
            }
        }

        void parar() {
            if (cerrada || parando) return;
            parando = true;
            if (vuelta == null || !vuelta.viva) {
                cerrar(null);
                return;
            }
            vuelta.dejarDeOir();
            principal.postDelayed(() -> cerrar(null), ESPERA_ULTIMA_FRASE);
        }

        // error: null si tú lo paraste
        void cerrar(String error) {
            if (cerrada) return;
            if (vuelta != null && vuelta.viva) {
                entregar(vuelta.parcial);   // lo que iba a medias no se pierde
                vuelta.soltar();
            }
            cerrada = true;
            if (actual == this) actual = null;
            oyente.alTerminar(id, error);
        }
    }

    // Una vez que el reconocedor se enciende
    private final class Vuelta implements RecognitionListener {
        final Sesion s;
        boolean viva = true;
        String parcial = "";
        long inicio;
        SpeechRecognizer r;
        Microfono microfono;

        Vuelta(Sesion s) {
            this.s = s;
        }

        void empezar() throws IOException {
            Intent i = pedido(s.idioma);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, contexto.getPackageName());
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            if (s.enAparato) i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                i.putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY);   // con puntos y comas, si sabe
                if (s.conTubo) {
                    microfono = new Microfono();
                    i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, microfono.salida);
                    i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
                    i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
                    i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, HZ);
                    i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
                }
            }
            r = s.enAparato && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? SpeechRecognizer.createOnDeviceSpeechRecognizer(contexto) : SpeechRecognizer.createSpeechRecognizer(contexto);
            r.setRecognitionListener(this);
            inicio = SystemClock.elapsedRealtime();
            r.startListening(i);
        }

        // Se acabó el sonido: con el tubo cerrado, el reconocedor entrega lo último y termina
        void dejarDeOir() {
            if (microfono != null) microfono.cerrar();
            try {
                r.stopListening();
            } catch (Exception e) {
                // ya se había apagado solo
            }
        }

        void soltar() {
            if (!viva) return;
            viva = false;
            if (microfono != null) microfono.cerrar();
            try {
                r.cancel();
            } catch (Exception e) {
                // ya se había apagado solo
            }
            destruir(r);
            if (microfono != null) microfono.soltarTubo();
        }

        private String leer(Bundle b) {
            List<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0);
        }

        // Entrega la frase; si llegó vacía pero ya se había oído algo, lo que se había oído (hay teléfonos que la mandan así)
        private boolean frase(String texto) {
            String t = texto.trim().isEmpty() ? parcial : texto;
            parcial = "";
            s.entregar(t);
            return !t.trim().isEmpty();
        }

        @Override
        public void onPartialResults(Bundle b) {
            if (!viva) return;
            String t = leer(b);
            if (!t.trim().isEmpty()) parcial = t;
        }

        @Override
        public void onSegmentResults(Bundle b) {
            if (viva) frase(leer(b));
        }

        @Override
        public void onEndOfSegmentedSession() {
            if (!viva) return;
            boolean hubo = frase("");
            boolean rapido = SystemClock.elapsedRealtime() - inicio < 1000;
            soltar();
            if (!hubo && !s.huboTexto) s.fallar(SpeechRecognizer.ERROR_NO_MATCH, rapido);
            else if (rapido && ++s.fallos >= FALLOS_SEGUIDOS) s.cerrar("se-detuvo");
            else s.otraVuelta();
        }

        @Override
        public void onResults(Bundle b) {
            if (!viva) return;
            boolean hubo = frase(leer(b)), rapido = SystemClock.elapsedRealtime() - inicio < 1000;
            soltar();
            if (hubo) s.otraVuelta();
            else s.fallar(SpeechRecognizer.ERROR_NO_MATCH, rapido);
        }

        @Override
        public void onError(int codigo) {
            if (!viva) return;
            boolean hubo = frase(""), rapido = SystemClock.elapsedRealtime() - inicio < 1000;
            soltar();
            if (hubo && (codigo == SpeechRecognizer.ERROR_NO_MATCH || codigo == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) s.otraVuelta();
            else s.fallar(codigo, rapido);
        }

        @Override public void onReadyForSpeech(Bundle b) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float db) { }
        @Override public void onBufferReceived(byte[] b) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onEvent(int tipo, Bundle b) { }
    }

    // El micrófono y el tubo por donde pasa el sonido al reconocedor. No se guarda nada.
    private static final class Microfono {
        final ParcelFileDescriptor salida;
        private final OutputStream entrada;
        private final AudioRecord grabadora;
        private volatile boolean abierto = true;

        @SuppressLint("MissingPermission")   // lo pide quien llama a empezar()
        Microfono() throws IOException {
            int minimo = AudioRecord.getMinBufferSize(HZ, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            grabadora = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, HZ, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, Math.max(minimo, HZ));   // medio segundo de holgura
            if (grabadora.getState() != AudioRecord.STATE_INITIALIZED) {
                grabadora.release();
                throw new IOException("No se pudo abrir el micrófono");
            }
            ParcelFileDescriptor[] tubo = ParcelFileDescriptor.createPipe();
            salida = tubo[0];
            entrada = new ParcelFileDescriptor.AutoCloseOutputStream(tubo[1]);
            grabadora.startRecording();
            new Thread(this::pasar, "ucoral-dictado").start();
        }

        private void pasar() {
            byte[] pedazo = new byte[HZ / 5];   // 100 ms
            try {
                while (abierto) {
                    int n = grabadora.read(pedazo, 0, pedazo.length);
                    if (n < 0) break;
                    if (n > 0) entrada.write(pedazo, 0, n);
                }
            } catch (IOException e) {
                // el reconocedor cerró su lado
            } finally {
                abierto = false;
                try { grabadora.stop(); } catch (IllegalStateException e) { /* ya estaba parada */ }
                grabadora.release();
                try { entrada.close(); } catch (IOException e) { /* ya estaba cerrado */ }
            }
        }

        // El hilo termina el pedazo que lleva (100 ms), suelta el micrófono y cierra su lado del tubo
        void cerrar() {
            abierto = false;
        }

        void soltarTubo() {
            try { salida.close(); } catch (IOException e) { /* ya estaba cerrado */ }
        }
    }
}
