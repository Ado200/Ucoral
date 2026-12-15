package io.github.ado200.ucoral;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Guardar archivos e imprimir en la app de Android, donde el WebView no descarga ni imprime (lo llama js/guardar.js:
 * la copia de seguridad, exportar una materia, el PDF de un apunte, las notas de voz y las hojas a mano).
 * - guardar({ nombre, tipo, datos }): datos en base64. Abre «Guardar como» de Android (tú eliges la carpeta) y responde
 *   { guardado: true }, o { guardado: false } si cancelaste. Sin permisos: Android solo deja escribir donde elegiste.
 * - imprimir({ nombre }): abre la ventana de imprimir de Android con la hoja para imprimir de la app (#imprimible),
 *   donde eliges «Guardar como PDF».
 */
@CapacitorPlugin(name = "UcoralArchivos")
public class ArchivosPlugin extends Plugin {

    private File pendiente() {
        File carpeta = new File(getContext().getCacheDir(), "exportar");
        carpeta.mkdirs();
        return new File(carpeta, "pendiente");
    }

    @PluginMethod
    public void guardar(PluginCall call) {
        String datos = call.getString("datos");
        if (datos == null) {
            call.reject("Faltan los datos del archivo");
            return;
        }
        // Mientras eliges dónde guardarlo, el archivo espera en la caché de la app (no en la memoria)
        try (OutputStream out = new FileOutputStream(pendiente())) {
            out.write(Base64.decode(datos, Base64.DEFAULT));
        } catch (Exception e) {
            call.reject("No se pudo preparar el archivo", e);
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("tipo", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("nombre", "Ucoral"));
        startActivityForResult(call, intent, "alElegir");
    }

    @ActivityCallback
    private void alElegir(PluginCall call, ActivityResult resultado) {
        File archivo = pendiente();
        Intent elegido = resultado.getData();
        JSObject r = new JSObject();
        if (resultado.getResultCode() != Activity.RESULT_OK || elegido == null || elegido.getData() == null) {
            archivo.delete();
            r.put("guardado", false);
            call.resolve(r);
            return;
        }
        try (InputStream in = new FileInputStream(archivo);
             OutputStream out = getContext().getContentResolver().openOutputStream(elegido.getData())) {
            if (out == null) throw new IllegalStateException("Android no abrió el archivo elegido");
            byte[] bufer = new byte[64 * 1024];
            int n;
            while ((n = in.read(bufer)) > 0) out.write(bufer, 0, n);
            r.put("guardado", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("No se pudo guardar el archivo", e);
        } finally {
            archivo.delete();
        }
    }

    @PluginMethod
    public void imprimir(PluginCall call) {
        String nombre = call.getString("nombre", "Ucoral");
        getActivity().runOnUiThread(() -> {
            try {
                WebView web = getBridge().getWebView();
                PrintManager impresion = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                PrintDocumentAdapter hoja = web.createPrintDocumentAdapter(nombre);
                impresion.print(nombre, hoja, new PrintAttributes.Builder().build());
                call.resolve();
            } catch (Exception e) {
                call.reject("No se pudo abrir la ventana de imprimir", e);
            }
        });
    }
}
