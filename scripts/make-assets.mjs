// Genera el ícono y la pantalla de arranque (PNG) a partir de SVG. Uso: node scripts/make-assets.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const out = new URL('../assets/', import.meta.url);
mkdirSync(out, { recursive: true });

const GREEN = '#0B6B57';
const COIN = '#F1B72C';
const EDGE = '#A87100';
const INK = '#0A3A2F';

/** Frasco con monedas centrado; `s` es la escala sobre un lienzo de 1024. */
function jar(s, { glass = 'rgba(255,255,255,0.55)', stroke = INK, lid = '#FFFFFF' } = {}) {
  const coin = (x, y) =>
    `<g transform="translate(${x} ${y})"><circle r="46" fill="${COIN}" stroke="${EDGE}" stroke-width="8"/><circle r="28" fill="none" stroke="${EDGE}" stroke-width="6" opacity=".65"/></g>`;
  return `
  <g transform="translate(512 540) scale(${s}) translate(-512 -540)">
    <rect x="312" y="400" width="400" height="400" rx="96" fill="${glass}"/>
    ${coin(392, 730)}${coin(512, 730)}${coin(632, 730)}${coin(452, 640)}${coin(572, 640)}${coin(512, 550)}
    <rect x="312" y="400" width="400" height="400" rx="96" fill="none" stroke="${stroke}" stroke-width="16"/>
    <rect x="352" y="312" width="320" height="76" rx="26" fill="${lid}" stroke="${stroke}" stroke-width="16"/>
  </g>`;
}

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const png = async (name, s) => sharp(Buffer.from(s)).png().toFile(new URL(name, out).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

await png('icon-background.png', svg(1024, 1024, `<rect width="1024" height="1024" fill="${GREEN}"/>`));
await png('icon-foreground.png', svg(1024, 1024, jar(1.0)));
await png('icon-only.png', svg(1024, 1024, `<rect width="1024" height="1024" fill="${GREEN}"/>${jar(1.0)}`));

const splash = (bg, glass, stroke, lid) =>
  svg(2732, 2732, `<rect width="2732" height="2732" fill="${bg}"/><g transform="translate(1366 1366) scale(1.1) translate(-512 -540)">${jar(1, { glass, stroke, lid }).replace(/^\s*<g[^>]*>/, '<g>')}</g>`);
await png('splash.png', splash('#F6F2EA', 'rgba(255,255,255,0.7)', INK, '#FFFFFF'));
await png('splash-dark.png', splash('#111715', 'rgba(255,255,255,0.10)', '#C9F3E5', '#26302C'));

// Iconos de la app de escritorio (icono de instalador, ventana y bandeja del sistema).
const rootUrl = new URL('../', import.meta.url);
const fix = (u) => u.pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(new URL('desktop/assets/', rootUrl), { recursive: true });
mkdirSync(new URL('build/', rootUrl), { recursive: true });
const iconSvg = svg(1024, 1024, `<rect width="1024" height="1024" rx="200" fill="${GREEN}"/>${jar(1.12)}`);
await sharp(Buffer.from(iconSvg)).png().toFile(fix(new URL('build/icon.png', rootUrl)));
await sharp(Buffer.from(iconSvg)).resize(256, 256).png().toFile(fix(new URL('desktop/assets/icon.png', rootUrl)));
await sharp(Buffer.from(iconSvg)).resize(64, 64).png().toFile(fix(new URL('desktop/assets/tray.png', rootUrl)));

// icon.ico (varios tamaños, cada uno en PNG): para el .exe y el instalador de Windows.
const sizes = [256, 128, 64, 48, 32, 16];
const pngs = await Promise.all(sizes.map((s) => sharp(Buffer.from(iconSvg)).resize(s, s).png().toBuffer()));
const head = Buffer.alloc(6);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const dir = Buffer.concat(sizes.map((s, i) => {
  const e = Buffer.alloc(16);
  e[0] = s === 256 ? 0 : s; e[1] = s === 256 ? 0 : s; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
  e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return e;
}));
writeFileSync(fix(new URL('build/icon.ico', rootUrl)), Buffer.concat([head, dir, ...pngs]));

writeFileSync(new URL('README.txt', out), 'Generado por scripts/make-assets.mjs\n');
console.log('assets listos');
