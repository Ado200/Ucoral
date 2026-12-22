// Ajusta el proyecto de Android que crea «npx cap add android» (la carpeta android/ no está en el repositorio).
// Lo usa .github/workflows/android.yml; también sirve en tu compu: npm run preparar && npx cap add android && node scripts/ajustar-android.mjs
// - Permiso para avisar a la hora exacta (Android 12 o más nuevo; si no, el teléfono puede retrasar los avisos).
// - Número de versión: el de js/app.js y, si existe, el número de la compilación de GitHub (para que cada APK actualice al anterior).
// - Firma fija si hay una llave (variable UCORAL_FIRMA con la ruta del archivo .p12): así cada APK nuevo se instala encima
//   del anterior sin borrar tus apuntes. Sin llave, cada APK sale con una firma distinta.
// - El widget «Hoy» para la pantalla de inicio (scripts/android/): su dibujo y sus botones en Java, sus colores y textos,
//   y el plugin que lo une con la app (MainActivity lo registra).
// - El plugin para guardar archivos e imprimir (ArchivosPlugin.java): el WebView de Android no descarga ni imprime,
//   así que la copia, exportar, las notas de voz, las hojas a mano y los PDF pasan por «Guardar como» y la ventana de imprimir de Android.
// - El plugin para dictar (DictadoPlugin.java): el WebView no reconoce la voz; lo hace el teléfono, dentro del aparato si puede.
import { readFile, writeFile, readdir, mkdir, cp } from "node:fs/promises";

const MANIFIESTO = "android/app/src/main/AndroidManifest.xml";
const GRADLE = "android/app/build.gradle";
const APP_ID = JSON.parse(await readFile("capacitor.config.json", "utf8")).appId;
const PAQUETE = "android/app/src/main/java/" + APP_ID.replaceAll(".", "/");

let m = await readFile(MANIFIESTO, "utf8");
// RECORD_AUDIO y MODIFY_AUDIO_SETTINGS: las notas de voz y dictar (la app pide permiso la primera vez que grabas o dictas)
// USE_BIOMETRIC: abrir el Diario con tu huella (no pide nada: Android lo da al instalar)
for (const permiso of ["android.permission.SCHEDULE_EXACT_ALARM", "android.permission.POST_NOTIFICATIONS", "android.permission.RECEIVE_BOOT_COMPLETED", "android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS", "android.permission.USE_BIOMETRIC"]) {
  if (!m.includes(`"${permiso}"`)) m = m.replace("</manifest>", `    <uses-permission android:name="${permiso}" />\n</manifest>`);
}
// El widget «Hoy»: Android lo encuentra por este receptor (no se abre a otras apps)
if (!m.includes(".UcoralWidget\"")) m = m.replace("</application>", `    <receiver android:name="${APP_ID}.UcoralWidget" android:exported="false" android:label="@string/uw_nombre">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/ucoral_widget_info" />
        </receiver>
    </application>`);
// Dictar: desde Android 11, una app solo ve los servicios de voz del teléfono si dice que los va a buscar
if (!m.includes("android.speech.RecognitionService")) m = m.replace("</manifest>", `    <queries>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
    </queries>
</manifest>`);
await writeFile(MANIFIESTO, m);

// El código del widget va en el paquete de la app (MainActivity.java reemplaza a la que crea Capacitor)
await mkdir(PAQUETE, { recursive: true });
for (const archivo of await readdir("scripts/android/java")) {
  const java = await readFile(`scripts/android/java/${archivo}`, "utf8");
  await writeFile(`${PAQUETE}/${archivo}`, java.replace(/^package [\w.]+;/m, `package ${APP_ID};`));
}
await cp("scripts/android/res", "android/app/src/main/res", { recursive: true });

const version = ((await readFile("js/app.js", "utf8")).match(/VERSION = "([\d.]+)"/) || [])[1] || "1.0.0";
const compilacion = Number(process.env.GITHUB_RUN_NUMBER || 1);
let g = await readFile(GRADLE, "utf8");
g = g.replace(/versionCode \d+/, `versionCode ${compilacion}`).replace(/versionName "[^"]*"/, `versionName "${version}"`);
if (!g.includes("signingConfigs.ucoral")) g += `
// Firma fija de Ucoral (scripts/ajustar-android.mjs): solo si existe la llave
android {
    signingConfigs {
        ucoral {
            storeFile file(System.getenv("UCORAL_FIRMA") ?: "sin-llave.p12")
            storePassword System.getenv("UCORAL_FIRMA_CLAVE") ?: "ucoral"
            keyAlias "ucoral"
            keyPassword System.getenv("UCORAL_FIRMA_CLAVE") ?: "ucoral"
            storeType "pkcs12"
        }
    }
    buildTypes {
        debug {
            if (System.getenv("UCORAL_FIRMA")) signingConfig signingConfigs.ucoral
        }
    }
}
`;
await writeFile(GRADLE, g);
console.log(`Android listo: versión ${version} (${compilacion}), avisos a la hora exacta, widget «Hoy»${process.env.UCORAL_FIRMA ? ", firma fija" : ", sin firma fija"}.`);
