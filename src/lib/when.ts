import { fmtDayShort, toKey } from './dates';

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtClock = (ts: number): string => {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "hace un momento", "hace 5 min", "hoy 14:10", "ayer 09:30", "28 nov 14:10". */
export function fmtWhen(ts: number | null, now: number = Date.now()): string {
  if (ts === null) return 'nunca';
  const diff = now - ts;
  if (diff < 0) return `hoy ${fmtClock(ts)}`;
  if (diff < 60_000) return 'hace un momento';
  if (diff < 3_600_000) return `hace ${Math.floor(diff / 60_000)} min`;
  const key = toKey(new Date(ts));
  const today = toKey(new Date(now));
  if (key === today) return `hoy ${fmtClock(ts)}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key === toKey(y)) return `ayer ${fmtClock(ts)}`;
  return `${fmtDayShort(key)} ${fmtClock(ts)}`;
}

/** Fecha y hora exactas, para detalles. */
export const fmtExact = (ts: number | null): string => (ts === null ? 'nunca' : `${fmtDayShort(toKey(new Date(ts)))} ${fmtClock(ts)}`);
