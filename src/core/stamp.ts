import type { Clock } from '../lib/types';

/**
 * Versión de un registro = reloj lógico híbrido (HLC) + id del dispositivo, como texto comparable:
 *   "000001764000000.000003.a1b2c3d4e5f6"  (milisegundos . contador . dispositivo)
 * Comparar dos versiones como texto equivale a compararlas en orden; el id desempata de forma estable.
 */
export const SEED_DEVICE = 'seed';
export const SEED_V = `${'0'.repeat(15)}.${'0'.repeat(6)}.${SEED_DEVICE}`;

const T_W = 15;
const C_W = 6;
const pad = (n: number, w: number) => String(n).padStart(w, '0');

export function makeStamp(clk: Clock, deviceId: string): string {
  return `${pad(clk.t, T_W)}.${pad(clk.c, C_W)}.${deviceId}`;
}

export interface ParsedStamp { t: number; c: number; d: string }

export function parseStamp(v: unknown): ParsedStamp | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{15})\.(\d{6})\.([A-Za-z0-9_-]{1,32})$/.exec(v);
  return m ? { t: Number(m[1]), c: Number(m[2]), d: m[3] } : null;
}

/** Quién escribió esta versión. */
export const authorOf = (v: string): string => parseStamp(v)?.d ?? '';

/** Avanza el reloj para un evento local. Nunca retrocede, aunque el reloj del sistema lo haga. */
export function tick(clk: Clock, now: number): Clock {
  return now > clk.t ? { t: now, c: 0 } : { t: clk.t, c: clk.c + 1 };
}

/** Incorpora una versión remota: el reloj local queda por encima de todo lo que ya vio. */
export function observe(clk: Clock, remoteV: string, now: number): Clock {
  const r = parseStamp(remoteV);
  if (!r) return clk;
  const t = Math.max(clk.t, r.t, now);
  if (t === clk.t && t === r.t) return { t, c: Math.max(clk.c, r.c) + 1 };
  if (t === clk.t) return { t, c: clk.c + 1 };
  if (t === r.t) return { t, c: r.c + 1 };
  return { t, c: 0 };
}

export const maxClock = (a: Clock, b: Clock): Clock => (a.t > b.t || (a.t === b.t && a.c >= b.c) ? a : b);

/** Un reloj con más de este desfase hacia el futuro se rechaza: contaminaría la ordenación de todos. */
export const MAX_FUTURE_MS = 24 * 3600 * 1000;

export function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newDeviceId = (): string => randomHex(6);

export function newId(): string {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
  return typeof c.randomUUID === 'function' ? c.randomUUID() : `${Date.now().toString(36)}-${randomHex(8)}`;
}
