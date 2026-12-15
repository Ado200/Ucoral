package io.github.ado200.ucoral;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

// La actividad de Ucoral (la crea «npx cap add android»; scripts/ajustar-android.mjs la cambia por esta).
// Registra los plugins que viven en la app y no en npm: el widget «Hoy» y guardar archivos e imprimir (js/guardar.js).
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetPlugin.class);   // antes de super.onCreate, que arranca Capacitor
        registerPlugin(ArchivosPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
