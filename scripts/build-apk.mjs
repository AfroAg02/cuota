// Compila el APK de depuración con Gradle y lo copia a dist-apk/cuota-debug.apk
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const android = join(root, 'android');

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if (!sdk) {
  console.error('Falta ANDROID_HOME. Apunta a tu Android SDK.');
  process.exit(1);
}
writeFileSync(join(android, 'local.properties'), `sdk.dir=${sdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:')}\n`);

// Capacitor 8 declara Java 21, pero su código compila igual con 17. Si solo hay JDK < 21,
// se baja el nivel declarado (cap sync regenera estos archivos, por eso se hace cada vez).
const ver = spawnSync('java', ['-version'], { encoding: 'utf8', shell: true });
const major = Number(/version "(\d+)/.exec(`${ver.stderr}${ver.stdout}`)?.[1] ?? 0);
if (major && major < 21) {
  const files = [
    join(android, 'app', 'capacitor.build.gradle'),
    ...['android/capacitor', 'app/android', 'haptics/android', 'preferences/android'].map((p) =>
      join(root, 'node_modules', '@capacitor', p, 'build.gradle'),
    ),
  ];
  for (const f of files) {
    if (!existsSync(f)) continue;
    const src = readFileSync(f, 'utf8');
    const out = src.replaceAll('JavaVersion.VERSION_21', `JavaVersion.VERSION_${major}`);
    if (out !== src) {
      writeFileSync(f, out);
      console.log(`Java ${major}: ajustado ${f.replace(root, '')}`);
    }
  }
}

const gradle = process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew';
const r = spawnSync(gradle, ['assembleDebug', '--console=plain'], { cwd: android, stdio: 'inherit', shell: true });
if (r.status !== 0) process.exit(r.status ?? 1);

const buildBase = process.env.CUOTA_BUILD_DIR ? join(process.env.CUOTA_BUILD_DIR, 'app') : join(android, 'app', 'build');
const apk = join(buildBase, 'outputs', 'apk', 'debug', 'app-debug.apk');
if (!existsSync(apk)) {
  console.error('No se generó el APK en', apk);
  process.exit(1);
}
mkdirSync(join(root, 'dist-apk'), { recursive: true });
copyFileSync(apk, join(root, 'dist-apk', 'cuota-debug.apk'));
console.log('APK listo: dist-apk/cuota-debug.apk');
