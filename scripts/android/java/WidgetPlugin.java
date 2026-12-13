package io.github.ado200.ucoral;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * El puente entre la app (js/widget.js) y el widget «Hoy» (UcoralWidget).
 * - actualizar({ datos }): guarda tu día en el teléfono y vuelve a dibujar el widget.
 * - estado(): cuántos widgets hay en tu pantalla de inicio y si el teléfono deja ponerlo desde la app.
 * - fijar(): le pide al teléfono que lo ponga en tu pantalla de inicio (Android 8 o más nuevo; tú confirmas).
 * - Evento «accion»: lo que tocaste en el widget. Si la app estaba cerrada, espera a que la app lo escuche.
 */
@CapacitorPlugin(name = "UcoralWidget")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void actualizar(PluginCall call) {
        String datos = call.getString("datos");
        if (datos == null) {
            call.reject("Faltan los datos del widget");
            return;
        }
        UcoralWidget.guardar(getContext(), datos);
        call.resolve();
    }

    @PluginMethod
    public void estado(PluginCall call) {
        JSObject r = new JSObject();
        r.put("puestos", UcoralWidget.puestos(getContext()));
        r.put("puedeFijar", puedeFijar());
        call.resolve(r);
    }

    @PluginMethod
    public void fijar(PluginCall call) {
        boolean pedido = false;
        if (Build.VERSION.SDK_INT >= 26 && puedeFijar()) {
            ComponentName widget = new ComponentName(getContext(), UcoralWidget.class);
            pedido = AppWidgetManager.getInstance(getContext()).requestPinAppWidget(widget, null, null);
        }
        JSObject r = new JSObject();
        r.put("pedido", pedido);
        call.resolve(r);
    }

    private boolean puedeFijar() {
        if (Build.VERSION.SDK_INT < 26) return false;
        AppWidgetManager m = AppWidgetManager.getInstance(getContext());
        return m != null && m.isRequestPinAppWidgetSupported();
    }

    // También llega al abrir la app desde el widget con la app cerrada (Capacitor la pasa al arrancar)
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        String accion = intent.getStringExtra(UcoralWidget.ACCION);
        if (accion == null) return;
        intent.removeExtra(UcoralWidget.ACCION);
        // Al volver desde «Recientes», Android repite cómo se abrió la app: eso no es tocar el widget otra vez
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject datos = new JSObject();
        datos.put("accion", accion);
        notifyListeners("accion", datos, true);
    }
}
