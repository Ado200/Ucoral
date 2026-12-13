package io.github.ado200.ucoral;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * El widget «Hoy» de Ucoral para la pantalla de inicio.
 *
 * La app le deja tu día guardado en el teléfono (WidgetPlugin.actualizar), con horas fijas, y aquí se dibuja:
 * la clase de ahora o la que sigue, tus entregas, cuántas tarjetas te tocan y botones para un apunte o una nota de voz.
 * Se vuelve a dibujar solo cuando algo cambia (empieza o termina una clase, se vence una entrega, toca una tarjeta o
 * cambia el día) y sin despertar al teléfono. Nunca lleva el Diario ni el texto de tus apuntes.
 *
 * Vive en scripts/android/java/ y scripts/ajustar-android.mjs lo copia al proyecto de Android.
 */
public class UcoralWidget extends AppWidgetProvider {

    /** Lo que tocaste en el widget; lo lee WidgetPlugin cuando se abre la app. */
    static final String ACCION = "ucoral.accion";

    private static final String PREFERENCIAS = "ucoral_widget";
    private static final String DATOS = "datos";
    private static final String REPINTAR = ".widget.REPINTAR";
    private static final Locale ES = new Locale("es", "MX");
    private static final long DIA = 86400000L;

    // ---------- Lo que pide la app (WidgetPlugin) ----------

    static void guardar(Context ctx, String datos) {
        ctx.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE).edit().putString(DATOS, datos).apply();
        actualizarTodos(ctx);
    }

    /** Cuántos widgets de Ucoral hay en la pantalla de inicio. */
    static int puestos(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        return m == null ? 0 : m.getAppWidgetIds(new ComponentName(ctx, UcoralWidget.class)).length;
    }

    static void actualizarTodos(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, UcoralWidget.class));
        for (int id : ids) dibujar(ctx, m, id);
        programar(ctx, ids.length > 0);
    }

    // ---------- Lo que pide Android ----------

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) {
        for (int id : ids) dibujar(ctx, m, id);
        programar(ctx, true);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager m, int id, Bundle opciones) {
        dibujar(ctx, m, id);
    }

    @Override
    public void onDisabled(Context ctx) {
        programar(ctx, false);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent != null && (ctx.getPackageName() + REPINTAR).equals(intent.getAction())) actualizarTodos(ctx);
        else super.onReceive(ctx, intent);
    }

    // ---------- El dibujo ----------

    private static void dibujar(Context ctx, AppWidgetManager m, int id) {
        JSONObject d = leer(ctx);
        long ahora = System.currentTimeMillis();
        float[] altos = altos(ctx);
        RemoteViews rv;
        if (Build.VERSION.SDK_INT >= 31) {
            // Una versión por alto: Android usa la que cabe y cambia sola al girar el teléfono o al estirar el widget
            Map<SizeF, RemoteViews> porAlto = new HashMap<>();
            for (int k = 0; k < altos.length; k++) porAlto.put(new SizeF(150f, altos[k]), vista(ctx, d, ahora, k));
            rv = new RemoteViews(porAlto);
        } else {
            rv = vista(ctx, d, ahora, nivel(ctx, m.getAppWidgetOptions(id), altos));
        }
        m.updateAppWidget(id, rv);
    }

    /**
     * Desde qué alto (dp) cabe cada nivel: 0 encabezado y clase · 1 + hora y salón · 2 + entregas · 3 + botón de repasar.
     * Los textos crecen si en el teléfono pusiste letra más grande.
     */
    private static float[] altos(Context ctx) {
        float s = Math.max(1f, ctx.getResources().getConfiguration().fontScale);
        float a0 = 22 + 36 + 2 + (15 + 23) * s, a1 = a0 + 18 * s, a2 = a1 + 8 + 36 * s, a3 = a2 + 8 + Math.max(32, 18 * s + 12);
        return new float[] { 40f, a1, a2, a3 };
    }

    /** Antes de Android 12 hay que adivinar el alto: de pie se usa el más alto que da el teléfono; acostado, el más bajo. */
    private static int nivel(Context ctx, Bundle o, float[] altos) {
        int alto = 0;
        if (o != null) {
            boolean acostado = ctx.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
            alto = o.getInt(acostado ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        }
        if (alto <= 0) return altos.length - 1;
        int n = 0;
        for (int k = 1; k < altos.length; k++) if (alto >= altos[k]) n = k;
        return n;
    }

    private static RemoteViews vista(Context ctx, JSONObject d, long ahora, int nivel) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.ucoral_widget);
        boolean h24 = DateFormat.is24HourFormat(ctx);   // la hora como la tengas en el teléfono
        v.setTextViewText(R.id.uw_fecha, fecha(ahora));

        String[] clase = clase(d, ahora, h24);
        v.setTextViewText(R.id.uw_clase_etiqueta, clase[0]);
        v.setTextViewText(R.id.uw_clase, clase[1]);
        v.setTextViewText(R.id.uw_clase_detalle, clase[2]);
        v.setViewVisibility(R.id.uw_clase_detalle, nivel >= 1 && !clase[2].isEmpty() ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.uw_clase_hora, " · " + clase[3]);   // chico: la hora va junto a «SIGUE»
        v.setViewVisibility(R.id.uw_clase_hora, nivel == 0 && !clase[3].isEmpty() ? View.VISIBLE : View.GONE);

        boolean conEntregas = nivel >= 2 && d != null;
        if (conEntregas) entregas(v, textoEntregas(d, ahora, h24));
        v.setViewVisibility(R.id.uw_entregas_caja, conEntregas ? View.VISIBLE : View.GONE);

        int tarjetas = tarjetas(d, ahora);
        v.setTextViewText(R.id.uw_repasar, tarjetas == 1 ? "Repasar 1 tarjeta" : "Repasar " + tarjetas + " tarjetas");
        v.setViewVisibility(R.id.uw_repasar, nivel >= 3 && tarjetas > 0 ? View.VISIBLE : View.GONE);

        v.setOnClickPendingIntent(android.R.id.background, abrir(ctx, "hoy", 0));
        v.setOnClickPendingIntent(R.id.uw_clase_caja, d == null ? abrir(ctx, "hoy", 0) : abrir(ctx, "horario", 1));
        v.setOnClickPendingIntent(R.id.uw_entregas_caja, abrir(ctx, "entregas", 2));
        v.setOnClickPendingIntent(R.id.uw_nuevo, abrir(ctx, "apunte", 3));
        v.setOnClickPendingIntent(R.id.uw_voz, abrir(ctx, "voz", 4));
        v.setOnClickPendingIntent(R.id.uw_repasar, abrir(ctx, "repasar", 5));
        return v;
    }

    /** La clase de ahora, la que sigue o la próxima: { etiqueta, materia, hora y salón, solo la hora (para el widget chico) }. */
    static String[] clase(JSONObject d, long ahora, boolean h24) {
        if (d == null) return new String[] { "HOY", "Abre Ucoral para ver tu día aquí", "", "" };
        JSONArray c = d.optJSONArray("c");
        JSONObject ya = null, sigue = null;
        for (int k = 0; c != null && k < c.length(); k++) {
            JSONObject x = c.optJSONObject(k);
            if (x == null || x.optLong("f") <= ahora) continue;
            if (x.optLong("i") <= ahora) {
                if (ya == null) ya = x;
            } else {
                sigue = x;   // vienen en orden: la primera que no ha empezado es la que sigue
                break;
            }
        }
        if (ya != null) {
            String hastaCuando = hasta(ya.optLong("f"), h24);
            return new String[] { "AHORA", ya.optString("n"), hastaCuando + salon(ya), minuscula(hastaCuando) };
        }
        if (sigue != null) {
            long i = sigue.optLong("i");
            String horas = hora(i, h24) + "–" + hora(sigue.optLong("f"), h24);
            if (i < inicioDia(ahora, 1)) return new String[] { "SIGUE", sigue.optString("n"), horas + salon(sigue), horas };
            if (i < inicioDia(ahora, 2)) return new String[] { "MAÑANA", sigue.optString("n"), horas + salon(sigue), horas };
            String dia = diaCorto(i, ahora);
            return new String[] { "PRÓXIMA CLASE", sigue.optString("n"), mayuscula(dia) + ", " + horas + salon(sigue), dia + ", " + hora(i, h24) };
        }
        if (!d.optBoolean("horario")) return new String[] { "HORARIO", "Agrega tu horario", "Y aquí verás qué clase sigue", "" };
        if (ahora - d.optLong("hecho") > 6 * DIA) return new String[] { "HORARIO", "Abre Ucoral para ver tus clases", "", "" };
        return new String[] { "HORARIO", "Sin clases en los próximos días", "", "" };
    }

    /** Vencidas, para hoy, para mañana y la que se vence primero. */
    private static void entregas(RemoteViews v, String[] t) {
        v.setTextViewText(R.id.uw_vencidas, t[0]);
        v.setViewVisibility(R.id.uw_vencidas, t[0].isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.uw_entregas_cuenta, t[1]);
        v.setViewVisibility(R.id.uw_entregas_cuenta, t[1].isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.uw_entrega, t[2]);
        v.setViewVisibility(R.id.uw_entrega, t[2].isEmpty() ? View.GONE : View.VISIBLE);
    }

    /** { vencidas (en rojo), lo demás, la siguiente }. */
    static String[] textoEntregas(JSONObject d, long ahora, boolean h24) {
        JSONArray e = d.optJSONArray("e");
        int vencidas = d.optInt("ev"), hoy = 0, manana = 0, total = vencidas;
        JSONObject siguiente = null;
        long finHoy = inicioDia(ahora, 1), finManana = inicioDia(ahora, 2);
        for (int k = 0; e != null && k < e.length(); k++) {
            JSONObject x = e.optJSONObject(k);
            if (x == null) continue;
            long t = x.optLong("t");
            total++;
            if (t < ahora) {
                vencidas++;
            } else {
                if (siguiente == null) siguiente = x;   // vienen en orden
                if (t < finHoy) hoy++;
                else if (t < finManana) manana++;
            }
        }
        String rojo = vencidas == 0 ? "" : vencidas == 1 ? "1 entrega vencida" : vencidas + " entregas vencidas";
        String resto;
        if (vencidas > 0) resto = (hoy > 0 ? " · " + hoy + " para hoy" : "") + (manana > 0 ? " · " + manana + " para mañana" : "");
        else if (hoy > 0) resto = cuenta(hoy, "para hoy") + (manana > 0 ? " · " + manana + " para mañana" : "");
        else if (manana > 0) resto = cuenta(manana, "para mañana");
        else resto = total == 0 ? "Sin entregas pendientes" : "Nada que entregar hoy ni mañana";
        String sig = "";
        if (siguiente != null) {
            String materia = siguiente.optString("m");
            sig = cuando(siguiente.optLong("t"), ahora, h24) + " · " + siguiente.optString("n") + (materia.isEmpty() ? "" : " (" + materia + ")");
        }
        return new String[] { rojo, resto, sig };
    }

    /** Tarjetas que ya tocan. Llegan juntas por minuto: [[cuándo, cuántas], …], en orden. */
    static int tarjetas(JSONObject d, long ahora) {
        JSONArray r = d == null ? null : d.optJSONArray("r");
        int n = 0;
        for (int k = 0; r != null && k < r.length(); k++) {
            JSONArray x = r.optJSONArray(k);
            if (x == null) continue;
            if (x.optLong(0) > ahora) break;
            n += x.optInt(1);
        }
        return n;
    }

    // ---------- Al tocar ----------

    private static PendingIntent abrir(Context ctx, String accion, int codigo) {
        Intent i = new Intent(ctx, MainActivity.class)
            .setAction(ctx.getPackageName() + ".widget." + accion)   // una acción distinta por botón: Android no los confunde
            .putExtra(ACCION, accion)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, codigo, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ---------- Cuándo volver a dibujar ----------

    // Con RTC (sin _WAKEUP) no despierta al teléfono: si está dormido, se dibuja en cuanto prendes la pantalla.
    private static void programar(Context ctx, boolean hay) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, UcoralWidget.class).setAction(ctx.getPackageName() + REPINTAR);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!hay) {
            am.cancel(pi);
            return;
        }
        am.setWindow(AlarmManager.RTC, proximoCambio(leer(ctx), System.currentTimeMillis()) + 1000, 60000, pi);
    }

    /** Lo primero que cambia después de ahora: una clase empieza o termina, se vence una entrega, toca una tarjeta o es medianoche. */
    static long proximoCambio(JSONObject d, long ahora) {
        long t = inicioDia(ahora, 1);
        if (d == null) return t;
        JSONArray c = d.optJSONArray("c"), e = d.optJSONArray("e"), r = d.optJSONArray("r");
        for (int k = 0; c != null && k < c.length(); k++) {
            JSONObject x = c.optJSONObject(k);
            if (x == null) continue;
            t = antes(t, x.optLong("i"), ahora);
            t = antes(t, x.optLong("f"), ahora);
        }
        for (int k = 0; e != null && k < e.length(); k++) {
            JSONObject x = e.optJSONObject(k);
            if (x != null) t = antes(t, x.optLong("t"), ahora);
        }
        for (int k = 0; r != null && k < r.length(); k++) {
            JSONArray x = r.optJSONArray(k);
            if (x != null) t = antes(t, x.optLong(0), ahora);
        }
        return t;
    }

    private static long antes(long mejor, long t, long ahora) {
        return t > ahora && t < mejor ? t : mejor;
    }

    // ---------- Ayudas ----------

    private static JSONObject leer(Context ctx) {
        String s = ctx.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE).getString(DATOS, null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (Exception e) {
            return null;
        }
    }

    /** «Domingo, 13 de diciembre», como arriba en Hoy dentro de la app. */
    static String fecha(long t) {
        return mayuscula(new SimpleDateFormat("EEEE, d 'de' MMMM", ES).format(new Date(t)));
    }

    /** «4:30 p.m.» o, si en el teléfono usas 24 horas, «16:30». */
    private static String hora(long t, boolean h24) {
        return new SimpleDateFormat(h24 ? "H:mm" : "h:mm a", ES).format(new Date(t));
    }

    /** «Hasta las 11:30 a.m.» (o «Hasta la 1:00 p.m.»). */
    private static String hasta(long t, boolean h24) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(t);
        int h = c.get(Calendar.HOUR_OF_DAY);
        boolean una = h24 ? h == 1 : h % 12 == 1;
        return (una ? "Hasta la " : "Hasta las ") + hora(t, h24);
    }

    /** «Hoy, 11:59 p.m.», «Mañana, 8:00 a.m.» o «Vie 18 dic, 11:59 p.m.», como las fechas límite en la app. */
    private static String cuando(long t, long ahora, boolean h24) {
        String h = hora(t, h24);
        if (t >= inicioDia(ahora, 0) && t < inicioDia(ahora, 1)) return "Hoy, " + h;
        if (t >= inicioDia(ahora, 1) && t < inicioDia(ahora, 2)) return "Mañana, " + h;
        return mayuscula(diaCorto(t, ahora)) + ", " + h;
    }

    private static String diaCorto(long t, long ahora) {
        Calendar a = Calendar.getInstance(), b = Calendar.getInstance();
        a.setTimeInMillis(ahora);
        b.setTimeInMillis(t);
        String patron = a.get(Calendar.YEAR) == b.get(Calendar.YEAR) ? "EEE d MMM" : "EEE d MMM yyyy";
        return new SimpleDateFormat(patron, ES).format(new Date(t)).replace(".", "");
    }

    private static String salon(JSONObject x) {
        String s = x.optString("s").trim();
        return s.isEmpty() ? "" : " · " + s;
    }

    private static String cuenta(int n, String cuando) {
        return n + (n == 1 ? " entrega " : " entregas ") + cuando;
    }

    private static String mayuscula(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    private static String minuscula(String s) {
        return s.isEmpty() ? s : Character.toLowerCase(s.charAt(0)) + s.substring(1);
    }

    static long inicioDia(long t, int dias) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(t);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.DAY_OF_MONTH, dias);
        return c.getTimeInMillis();
    }
}
