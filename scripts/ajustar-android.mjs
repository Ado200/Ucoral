// Ajusta el proyecto de Android que crea «npx cap add android» (la carpeta android/ no está en el repositorio).
// Lo usa .github/workflows/android.yml; también sirve en tu compu: npm run preparar && npx cap add android && node scripts/ajustar-android.mjs
// - Permiso para avisar a la hora exacta (Android 12 o más nuevo; si no, el teléfono puede retrasar los avisos).
// - Número de versión: el de js/app.js y, si existe, el número de la compilación de GitHub (para que cada APK actualice al anterior).
// - Firma fija si hay una llave (variable UCORAL_FIRMA con la ruta del archivo .p12): así cada APK nuevo se instala encima
//   del anterior sin borrar tus apuntes. Sin llave, cada APK sale con una firma distinta.
import { readFile, writeFile } from "node:fs/promises";

const MANIFIESTO = "android/app/src/main/AndroidManifest.xml";
const GRADLE = "android/app/build.gradle";

let m = await readFile(MANIFIESTO, "utf8");
// RECORD_AUDIO y MODIFY_AUDIO_SETTINGS: las notas de voz (la app pide permiso la primera vez que grabas)
// USE_BIOMETRIC: abrir el Diario con tu huella (no pide nada: Android lo da al instalar)
for (const permiso of ["android.permission.SCHEDULE_EXACT_ALARM", "android.permission.POST_NOTIFICATIONS", "android.permission.RECEIVE_BOOT_COMPLETED", "android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS", "android.permission.USE_BIOMETRIC"]) {
  if (!m.includes(`"${permiso}"`)) m = m.replace("</manifest>", `    <uses-permission android:name="${permiso}" />\n</manifest>`);
}
await writeFile(MANIFIESTO, m);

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
console.log(`Android listo: versión ${version} (${compilacion}), avisos a la hora exacta${process.env.UCORAL_FIRMA ? ", firma fija" : ", sin firma fija"}.`);
