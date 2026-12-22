// Prepara la carpeta desktop-app/ (dos package.json: la app de escritorio no arrastra las dependencias del teléfono).
//   node scripts/build-desktop.mjs          → compila interfaz + proceso principal y deja desktop-app/ lista
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = join(root, 'desktop-app');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// 1) Interfaz (la misma del teléfono).
const vite = spawnSync('npx', ['vite', 'build'], { cwd: root, stdio: 'inherit', shell: true });
if (vite.status !== 0) process.exit(vite.status ?? 1);

// 2) Proceso principal y preload, en un solo archivo cada uno.
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const [entry, file] of [['desktop/main.ts', 'main.js'], ['desktop/preload.ts', 'preload.js']]) {
  await build({
    entryPoints: [join(root, entry)], outfile: join(out, file), bundle: true, platform: 'node', format: 'cjs',
    target: 'node22', external: ['electron'], minify: false, sourcemap: false, logLevel: 'warning',
  });
}

// 3) Interfaz, iconos y package.json de la app.
cpSync(join(root, 'dist'), join(out, 'dist'), { recursive: true });
cpSync(join(root, 'desktop', 'assets'), join(out, 'assets'), { recursive: true });
writeFileSync(join(out, 'package.json'), JSON.stringify({
  name: 'cuota', productName: 'Cuota', version: pkg.version, description: 'Cuota: presupuesto diario, en tu PC',
  author: 'Cuota', main: 'main.js', private: true,
}, null, 2));
console.log('desktop-app listo');
