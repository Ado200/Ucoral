package io.github.ado200.ucoral;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

// La actividad de Ucoral (la crea «npx cap add android»; scripts/ajustar-android.mjs la cambia por esta).
// Registra el plugin del widget «Hoy», que vive en la app y no en npm.
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetPlugin.class);   // antes de super.onCreate, que arranca Capacitor
        super.onCreate(savedInstanceState);
    }
}
