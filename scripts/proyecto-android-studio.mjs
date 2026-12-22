// Arma un proyecto de Ucoral que se abre directo en Android Studio: sin Node, sin npm y sin GitHub.
// Uso: npm install && node scripts/proyecto-android-studio.mjs [carpeta de salida]   (por omisión, proyecto/Ucoral)
//
// Qué hace: crea el proyecto con Capacitor en una carpeta aparte, le pone lo de Ucoral (ajustar-android.mjs) y luego
// lo deja «suelto»: las piezas de Capacitor que estaban en node_modules/ se copian a capacitor/, y las páginas de la app
// quedan en app/src/main/assets/public/, que desde entonces es donde se editan.
//
// - UCORAL_APP_ID: el nombre interno de la app (por omisión com.ucoral.apuntes). Es distinto del de la app que arma GitHub,
//   así las dos caben en el mismo teléfono y nadie tiene que desinstalar la de antes para probar la nueva.
// - UCORAL_FIRMA: ruta de la llave .p12. Si está, va en firma/ y todas las versiones salen con la misma firma.
import { readFile, writeFile, mkdir, rm, cp, symlink, access, mkdtemp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SALIDA = resolve(process.argv[2] || join(RAIZ, "proyecto", "Ucoral"));
const APP_ID = process.env.UCORAL_APP_ID || "com.ucoral.apuntes";
const FIRMA = process.env.UCORAL_FIRMA ? resolve(process.env.UCORAL_FIRMA) : "";
const GRADLE = "9.1.0";   // corre con el Java 21 y con el 25, los dos que ha traído Android Studio

if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(APP_ID)) throw new Error("UCORAL_APP_ID no es válido: " + APP_ID);
const existe = ruta => access(ruta).then(() => true, () => false);
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
// Cambia un texto y se queja si no lo encuentra: así, si Capacitor cambia su plantilla, no sale un proyecto a medias
function cambiar(texto, de, a, que) {
  const nuevo = texto.replace(de, a);
  if (nuevo === texto) throw new Error("La plantilla de Capacitor cambió: no encontré " + que);
  return nuevo;
}

// ---------- 1. El proyecto de siempre, en una carpeta aparte ----------
const T = await mkdtemp(join(tmpdir(), "ucoral-android-"));
const correr = (orden, args, env = {}) => execFileSync(orden, args, { cwd: T, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, ...env }, shell: process.platform === "win32" });
execFileSync(process.execPath, [join(RAIZ, "scripts/preparar-www.mjs")], { stdio: "ignore" });
await cp(join(RAIZ, "www"), join(T, "www"), { recursive: true });
await cp(join(RAIZ, "package.json"), join(T, "package.json"));
await cp(join(RAIZ, "scripts"), join(T, "scripts"), { recursive: true });
await mkdir(join(T, "js"));
await cp(join(RAIZ, "js/app.js"), join(T, "js/app.js"));   // de aquí sale el número de versión
await symlink(join(RAIZ, "node_modules"), join(T, "node_modules"), "junction");
const config = JSON.parse(await readFile(join(RAIZ, "capacitor.config.json"), "utf8"));
await writeFile(join(T, "capacitor.config.json"), JSON.stringify({ ...config, appId: APP_ID }, null, 2));
correr(npx, ["cap", "add", "android"]);
correr(process.execPath, ["scripts/ajustar-android.mjs"], { UCORAL_FIRMA: "", GITHUB_RUN_NUMBER: "1" });
await mkdir(join(T, "assets"));
await cp(join(RAIZ, "iconos/mascara-512.png"), join(T, "assets/icon-only.png"));
correr(npx, ["--yes", "@capacitor/assets@3", "generate", "--android", "--iconBackgroundColor", "#f4ede1", "--iconBackgroundColorDark", "#041419", "--splashBackgroundColor", "#f4ede1", "--splashBackgroundColorDark", "#041419"]);
correr(npx, ["cap", "sync", "android"]);
const A = join(T, "android");

// ---------- 2. Suelto: todo lo que necesita queda dentro ----------
await rm(SALIDA, { recursive: true, force: true });
await mkdir(SALIDA, { recursive: true });
for (const f of ["app", "gradle", "gradlew", "gradlew.bat", "gradle.properties", "variables.gradle"]) await cp(join(A, f), join(SALIDA, f), { recursive: true });
await rm(join(SALIDA, "app/build"), { recursive: true, force: true });

// Las piezas de Capacitor: de node_modules/ a capacitor/, con el nombre que ya usan entre ellas
const ajustes = await readFile(join(A, "capacitor.settings.gradle"), "utf8");
const modulos = [...ajustes.matchAll(/project\(':([^']+)'\)\.projectDir = new File\('([^']+)'\)/g)].map(m => ({ nombre: m[1], ruta: resolve(A, m[2]) }));
if (!modulos.some(m => m.nombre === "capacitor-android")) throw new Error("No encontré las piezas de Capacitor en capacitor.settings.gradle");
modulos.push({ nombre: "capacitor-cordova-android-plugins", ruta: join(A, "capacitor-cordova-android-plugins") });
for (const m of modulos) await cp(m.ruta, join(SALIDA, "capacitor", m.nombre), { recursive: true, dereference: true, filter: o => !/[\\/](build|src[\\/](test|androidTest))$/.test(o) });

await writeFile(join(SALIDA, "settings.gradle"), `rootProject.name = "Ucoral"

include ':app'

// Las piezas que conectan las páginas de Ucoral con el teléfono (avisos, huella…). No hace falta tocarlas.
${modulos.map(m => `include ':${m.nombre}'\nproject(':${m.nombre}').projectDir = file('capacitor/${m.nombre}')`).join("\n")}
`);

const agp = (await readFile(join(A, "build.gradle"), "utf8")).match(/com\.android\.tools\.build:gradle:([\d.]+)/)[1];
await writeFile(join(SALIDA, "build.gradle"), `// Lo común a todo el proyecto. Las versiones de las piezas de Android están en variables.gradle.
buildscript {
    ext.kotlin_version = '2.2.20'
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath 'com.android.tools.build:gradle:${agp}'
        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlin_version"
    }
}

apply from: "variables.gradle"

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}
`);

let props = await readFile(join(SALIDA, "gradle/wrapper/gradle-wrapper.properties"), "utf8");
props = cambiar(props, /gradle-[\d.]+-all\.zip/, `gradle-${GRADLE}-bin.zip`, "la versión de Gradle");
await writeFile(join(SALIDA, "gradle/wrapper/gradle-wrapper.properties"), props);
let gp = await readFile(join(SALIDA, "gradle.properties"), "utf8");
await writeFile(join(SALIDA, "gradle.properties"), cambiar(gp, /org\.gradle\.jvmargs=.*/, "org.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8", "la memoria de Gradle"));

// app/build.gradle: la firma sale de firma/ (en la computadora de Ado, no en un secreto de GitHub) y sin lo de Firebase
let g = await readFile(join(SALIDA, "app/build.gradle"), "utf8");
g = cambiar(g, /\n\/\/ Firma fija de Ucoral[\s\S]*$/, "\n", "la firma de ajustar-android.mjs");
g = cambiar(g, /\ntry \{\s*def servicesJSON[\s\S]*?\n\}\n/, "\n", "lo de google-services");
g = cambiar(g, /\nrepositories \{\s*flatDir\{[\s\S]*?\n\}\n/, "\n", "flatDir");
g = cambiar(g, "apply plugin: 'com.android.application'\n", `apply plugin: 'com.android.application'

// La llave con la que se firma la app. Sin ella, Android Studio usa una de prueba.
def firma = new Properties()
def datosFirma = rootProject.file('firma/firma.properties')
if (datosFirma.exists()) datosFirma.withInputStream { firma.load(it) }
`, "el inicio de app/build.gradle");
g = cambiar(g, /(\s+)versionCode \d+/, "$1// Para Google Play: súbelo en 1 cada vez que mandes una versión nueva$1versionCode 1", "versionCode");
g = cambiar(g, /\n    buildTypes \{\n        release \{/, `
    signingConfigs {
        ucoral {
            if (firma.archivo) {
                storeFile rootProject.file("firma/" + firma.archivo)
                storeType 'pkcs12'
                storePassword firma.clave
                keyAlias firma.alias
                keyPassword firma.clave
            }
        }
    }
    buildTypes {
        debug {
            if (firma.archivo) signingConfig signingConfigs.ucoral
        }
        release {
            if (firma.archivo) signingConfig signingConfigs.ucoral`, "buildTypes");
g = cambiar(g, "getDefaultProguardFile('proguard-android.txt')", "getDefaultProguardFile('proguard-android-optimize.txt')", "proguard");
await writeFile(join(SALIDA, "app/build.gradle"), g.trimEnd() + "\n");
let cb = await readFile(join(SALIDA, "app/capacitor.build.gradle"), "utf8");
cb = cambiar(cb, /\/\/ DO NOT EDIT.*\n/, "// Conecta la app con las piezas de capacitor/. No hace falta tocarlo.\n", "el aviso de capacitor.build.gradle");
await writeFile(join(SALIDA, "app/capacitor.build.gradle"), cambiar(cb, "../capacitor-cordova-android-plugins/", "../capacitor/capacitor-cordova-android-plugins/", "cordova.variables.gradle"));

if (FIRMA) {
  await mkdir(join(SALIDA, "firma"));
  await cp(FIRMA, join(SALIDA, "firma/ucoral-firma.p12"));
  await writeFile(join(SALIDA, "firma/firma.properties"), `# La llave de Ucoral. Guarda una copia de esta carpeta en un lugar seguro y no la compartas.\narchivo=ucoral-firma.p12\nalias=ucoral\nclave=${process.env.UCORAL_FIRMA_CLAVE || "ucoral"}\n`);
}

// Lo que no va en una copia del código: lo que se genera solo y la llave
await writeFile(join(SALIDA, ".gitignore"), `.gradle/
build/
local.properties
.idea/
*.iml
.kotlin/
captures/
*.apk
*.aab
# La llave para firmar nunca se sube a ningún lado
firma/
`);
await rm(join(SALIDA, "app/.gitignore"), { force: true });

const version = (await readFile(join(RAIZ, "js/app.js"), "utf8")).match(/VERSION = "([\d.]+)"/)?.[1] || "";
await writeFile(join(SALIDA, "LEEME.txt"), `Ucoral ${version} para Android Studio

1. En Android Studio toca Open y elige esta carpeta. Espera a que termine Gradle Sync.
2. Conecta tu teléfono con la depuración USB activada y toca Run.

Dónde está cada cosa
- app/src/main/assets/public   las páginas de Ucoral (index.html, css, js): aquí se cambia la app
- app/src/main/java            el widget «Hoy» y guardar archivos
- app/build.gradle             el número de versión (versionCode sube en 1 con cada versión para Google Play)
- capacitor                    las piezas que la conectan con el teléfono; no hace falta tocarlas
- firma                        la llave de la app: guarda una copia y no la compartas
`.replaceAll("\n", "\r\n"));

// ---------- 3. Revisar que de verdad quedó suelto ----------
const faltan = [];
for (const f of ["app/src/main/assets/public/index.html", "app/src/main/assets/public/js/app.js", "app/src/main/assets/capacitor.config.json", "app/src/main/assets/capacitor.plugins.json",
  `app/src/main/java/${APP_ID.replaceAll(".", "/")}/MainActivity.java`, `app/src/main/java/${APP_ID.replaceAll(".", "/")}/UcoralWidget.java`, "app/src/main/res/mipmap-xxxhdpi/ic_launcher.png", "gradle/wrapper/gradle-wrapper.jar"])
  if (!await existe(join(SALIDA, f))) faltan.push(f);
if (faltan.length) throw new Error("Al proyecto le falta: " + faltan.join(", "));
for (const f of ["settings.gradle", "build.gradle", "app/build.gradle", "app/capacitor.build.gradle"])
  if ((await readFile(join(SALIDA, f), "utf8")).includes("node_modules")) throw new Error(f + " todavía busca node_modules");
await rm(T, { recursive: true, force: true });
console.log(`Proyecto listo en ${SALIDA}: ${APP_ID}, ${modulos.length} piezas de Capacitor${FIRMA ? ", con tu llave" : ", sin llave (firma de prueba)"}.`);
