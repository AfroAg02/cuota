import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE } from './lib/palette';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}
const lightBlock = css.slice(css.indexOf(':root {'), css.indexOf(":root[data-scheme='dark']"));
const darkBlock = css.slice(css.indexOf(":root[data-scheme='dark']"), css.indexOf('@media (prefers-contrast'));
const light = tokens(lightBlock);
const dark = { ...light, ...tokens(darkBlock) };

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// [primer plano, fondo, mínimo, para qué]
const PAIRS: [string, string, number, string][] = [
  ['ink', 'bg', 4.5, 'texto principal'],
  ['ink', 'surface', 4.5, 'texto en tarjeta'],
  ['ink', 'surface-2', 4.5, 'texto sobre contenedor'],
  ['ink-2', 'bg', 4.5, 'texto secundario'],
  ['ink-2', 'surface', 4.5, 'texto secundario en tarjeta'],
  ['ink-2', 'surface-2', 4.5, 'texto secundario sobre contenedor'],
  ['outline', 'bg', 3, 'borde de control sobre fondo'],
  ['outline', 'surface', 3, 'borde de control sobre tarjeta'],
  ['brand', 'bg', 4.5, 'texto de botón de texto'],
  ['brand', 'surface', 4.5, 'texto de marca en tarjeta'],
  ['brand', 'surface-2', 3, 'barra de progreso'],
  ['on-brand', 'brand', 4.5, 'botón principal'],
  ['on-brand-c', 'brand-c', 4.5, 'botón tonal / resumen de ahorro'],
  ['ink', 'brand-c', 4.5, 'texto sobre tonal'],
  ['warn', 'bg', 4.5, 'texto de aviso'],
  ['warn', 'surface', 4.5, 'texto de aviso en tarjeta'],
  ['warn', 'surface-2', 3, 'barra y marcas de exceso'],
  ['on-warn-c', 'warn-c', 4.5, 'resumen de exceso'],
  ['alert', 'bg', 4.5, 'texto de error'],
  ['alert', 'surface', 4.5, 'texto de error en tarjeta'],
  ['alert', 'surface-2', 3, 'barra de semana superada'],
  ['on-alert-c', 'alert-c', 4.5, 'alerta de semana'],
  ['inv-ink', 'inv-bg', 4.5, 'snackbar'],
  ['inv-accent', 'inv-bg', 4.5, 'acción del snackbar'],
  ['focus', 'bg', 3, 'indicador de foco'],
  ['focus', 'surface', 3, 'indicador de foco en tarjeta'],
];

describe.each([
  ['claro', light],
  ['oscuro', dark],
] as const)('contraste tema %s', (_name, t) => {
  it.each(PAIRS)('%s sobre %s ≥ %s:1 (%s)', (fg, bg, min) => {
    expect(t[fg], `falta --${fg}`).toBeTruthy();
    expect(t[bg], `falta --${bg}`).toBeTruthy();
    expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });

  it('los 10 colores de categoría llegan a 3:1 sobre fondo, tarjeta y contenedor', () => {
    for (const p of PALETTE) {
      const c = t[`cat-${p.id}`];
      expect(c, p.id).toBeTruthy();
      for (const bg of ['bg', 'surface', 'surface-2']) {
        expect(ratio(c, t[bg]), `${p.id} sobre ${bg}`).toBeGreaterThanOrEqual(3);
      }
      expect(ratio(t['on-cat'], c), `marca sobre ${p.id}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('paleta', () => {
  it('el CSS y palette.ts usan los mismos colores', () => {
    for (const p of PALETTE) {
      expect(light[`cat-${p.id}`].toLowerCase()).toBe(p.light.toLowerCase());
      expect(dark[`cat-${p.id}`].toLowerCase()).toBe(p.dark.toLowerCase());
    }
  });
});
