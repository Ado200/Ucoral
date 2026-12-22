package io.github.ado200.ucoral;

import android.Manifest;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;

/**
 * Une Dictado.java (el reconocedor de voz de Android) con la app web, donde el WebView no reconoce la voz. Lo llama
 * js/dictado-app.js:
 * - capacidades(): { dicta, enAparato, conServicio, servicio }
 * - consultar({ idiomas }) y bajar({ idioma }): { estado, idioma }
 * - empezar({ sesion, idioma, enAparato }): pide el micrófono si hace falta y escucha hasta parar({ sesion })
 * Lo que oye llega en el evento «texto» ({ sesion, texto }) y al acabar, «fin» ({ sesion, error }).
 */
@CapacitorPlugin(name = "UcoralDictado", permissions = @Permission(alias = "microfono", strings = { Manifest.permission.RECORD_AUDIO }))
public class DictadoPlugin extends Plugin implements Dictado.Oyente {

    private Dictado dictado;

    @Override
    public void load() {
        dictado = new Dictado(getContext(), this);
    }

    @PluginMethod
    public void capacidades(PluginCall call) {
        // La página pregunta esto al abrirse: si se recargó mientras dictabas, ya nadie espera ese texto
        getBridge().executeOnMainThread(() -> dictado.cerrar(null));
        boolean enAparato = dictado.hayEnAparato(), conServicio = dictado.hayServicio();
        JSObject r = new JSObject();
        r.put("dicta", enAparato || conServicio);
        r.put("enAparato", enAparato);
        r.put("conServicio", conServicio);
        r.put("servicio", dictado.nombreDelServicio());
        call.resolve(r);
    }

    private static Dictado.Respuesta para(PluginCall call) {
        return (estado, idioma) -> {
            if (estado == null) {
                call.reject("El teléfono no pudo bajar el idioma");
                return;
            }
            JSObject r = new JSObject();
            r.put("estado", estado);
            if (idioma != null) r.put("idioma", idioma);
            call.resolve(r);
        };
    }

    @PluginMethod
    public void consultar(PluginCall call) {
        List<String> idiomas = new ArrayList<>();
        try {
            JSArray a = call.getArray("idiomas", new JSArray());
            for (int i = 0; i < a.length(); i++) idiomas.add(a.getString(i));
        } catch (JSONException e) {
            // sin idiomas: contesta que no hay
        }
        dictado.consultar(idiomas, para(call));
    }

    @PluginMethod
    public void bajar(PluginCall call) {
        dictado.bajar(call.getString("idioma"), para(call));
    }

    @PluginMethod
    public void empezar(PluginCall call) {
        if (getPermissionState("microfono") == PermissionState.GRANTED) iniciar(call);
        else requestPermissionForAlias("microfono", call, "alPermitir");
    }

    @PermissionCallback
    private void alPermitir(PluginCall call) {
        if (getPermissionState("microfono") == PermissionState.GRANTED) iniciar(call);
        else call.reject("Sin permiso para usar el micrófono", "not-allowed");
    }

    private void iniciar(PluginCall call) {
        dictado.empezar(call.getInt("sesion", 0), call.getString("idioma", "es-MX"), Boolean.TRUE.equals(call.getBoolean("enAparato", false)));
        cuidarPantalla();
        call.resolve();
    }

    @PluginMethod
    public void parar(PluginCall call) {
        dictado.parar(call.getInt("sesion", 0));
        call.resolve();
    }

    @Override
    public void alOir(int sesion, String texto) {
        JSObject d = new JSObject();
        d.put("sesion", sesion);
        d.put("texto", texto);
        notifyListeners("texto", d);
    }

    @Override
    public void alTerminar(int sesion, String error) {
        cuidarPantalla();
        JSObject d = new JSObject();
        d.put("sesion", sesion);
        if (error != null) d.put("error", error);
        notifyListeners("fin", d);
    }

    // Mientras dictas no tocas la pantalla: que no se apague sola a media frase
    private void cuidarPantalla() {
        getBridge().executeOnMainThread(() -> {
            if (getActivity() == null) return;
            if (dictado.escuchando()) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    // Al salir de la app o apagar la pantalla se deja de escuchar: Android ya no le presta el micrófono
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        dictado.cerrar("pausa");
    }

    @Override
    protected void handleOnDestroy() {
        dictado.cerrar(null);
        super.handleOnDestroy();
    }
}
