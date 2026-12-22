import type { PaletteId } from './types';

/**
 * Colores de categoría. Cada uno tiene un tono para tema claro y otro para oscuro,
 * elegidos para llegar a 3:1 contra la superficie (se comprueba en palette.test.ts).
 * El color nunca va solo: siempre acompaña al nombre de la categoría.
 */
export const PALETTE: { id: PaletteId; label: string; light: string; dark: string }[] = [
  { id: 'esmeralda', label: 'Esmeralda', light: '#0B7A5A', dark: '#43D0A6' },
  { id: 'azul', label: 'Azul', light: '#2A62C9', dark: '#7FAAF5' },
  { id: 'violeta', label: 'Violeta', light: '#7646D6', dark: '#B596F6' },
  { id: 'rosa', label: 'Rosa', light: '#BE2F5C', dark: '#F27FA3' },
  { id: 'coral', label: 'Coral', light: '#C23C25', dark: '#F28B77' },
  { id: 'naranja', label: 'Naranja', light: '#B3560A', dark: '#F5A862' },
  { id: 'mostaza', label: 'Mostaza', light: '#85650A', dark: '#E3BE4A' },
  { id: 'oliva', label: 'Oliva', light: '#587509', dark: '#A8CC52' },
  { id: 'turquesa', label: 'Turquesa', light: '#0A7584', dark: '#4FCADB' },
  { id: 'pizarra', label: 'Pizarra', light: '#566474', dark: '#A8B4C3' },
];

export function paletteLabel(id: PaletteId): string {
  return PALETTE.find((p) => p.id === id)?.label ?? id;
}

/** Variable CSS para un color de categoría, resuelta según el tema. */
export const catVar = (id: PaletteId) => `var(--cat-${id})`;
