/** Fechas como claves 'YYYY-MM-DD' locales. Los cálculos van en UTC para no sufrir por cambios de hora. */
export type DayKey = string;

const pad = (n: number) => String(n).padStart(2, '0');

export const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
/** Lunes primero. */
export const WEEKDAYS_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const WEEKDAYS_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
export const WEEKDAYS_INITIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export function toKey(d: Date): DayKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayKey(now: Date = new Date()): DayKey {
  return toKey(now);
}

export function isValidKey(k: unknown): k is DayKey {
  if (typeof k !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const [y, m, d] = k.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function dayNum(k: DayKey): number {
  const [y, m, d] = k.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

function fromDayNum(n: number): DayKey {
  const dt = new Date(n * 86400000);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** a - b en días. */
export const diffDays = (a: DayKey, b: DayKey): number => dayNum(a) - dayNum(b);
export const addDays = (k: DayKey, n: number): DayKey => fromDayNum(dayNum(k) + n);
export const minKey = (a: DayKey, b: DayKey): DayKey => (a <= b ? a : b);
export const maxKey = (a: DayKey, b: DayKey): DayKey => (a >= b ? a : b);

/** 0 = lunes … 6 = domingo. */
export function weekdayIndex(k: DayKey): number {
  const dt = new Date(dayNum(k) * 86400000);
  return (dt.getUTCDay() + 6) % 7;
}

function parts(k: DayKey): [number, number, number] {
  const [y, m, d] = k.split('-').map(Number);
  return [y, m, d];
}

/** "28 nov" */
export function fmtDayShort(k: DayKey): string {
  const [, m, d] = parts(k);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
}

/** "28 nov 2026" */
export function fmtDayWithYear(k: DayKey): string {
  const [y] = parts(k);
  return `${fmtDayShort(k)} ${y}`;
}

/** "sábado 28 de noviembre" */
export function fmtDayLong(k: DayKey): string {
  const [, m, d] = parts(k);
  return `${WEEKDAYS_LONG[weekdayIndex(k)]} ${d} de ${MONTHS_LONG[m - 1]}`;
}

/** "sáb 28 nov" */
export function fmtDayMedium(k: DayKey): string {
  return `${WEEKDAYS_SHORT[weekdayIndex(k)]} ${fmtDayShort(k)}`;
}

export function capitalize(s: string): string {
  return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}
