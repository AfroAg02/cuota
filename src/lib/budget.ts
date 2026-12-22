import { addDays, diffDays, maxKey, minKey, type DayKey } from './dates';
import type { Budget, Expense } from './types';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Días del período, contando el primero y el último. */
export function periodDays(b: Budget): number {
  return diffDays(b.end, b.start) + 1;
}

/** Cuota diaria en pesos enteros (se redondea hacia abajo para no pasarse). */
export function dailyBase(b: Budget): number {
  return Math.floor(b.total / periodDays(b));
}

export const isFinished = (b: Budget, today: DayKey): boolean => today > b.end;

/** El día "actual" dentro del período (antes del inicio → inicio; después del fin → fin). */
export function currentDay(b: Budget, today: DayKey): DayKey {
  return minKey(maxKey(today, b.start), b.end);
}

export function expensesInPeriod(b: Budget, expenses: Expense[]): Expense[] {
  return expenses.filter((e) => e.day >= b.start && e.day <= b.end);
}

export function spentOn(expenses: Expense[], day: DayKey): number {
  let sum = 0;
  for (const e of expenses) if (e.day === day) sum += e.amount;
  return round2(sum);
}

export function spentBetween(expenses: Expense[], from: DayKey, to: DayKey): number {
  let sum = 0;
  for (const e of expenses) if (e.day >= from && e.day <= to) sum += e.amount;
  return round2(sum);
}

export function totalSpent(b: Budget, expenses: Expense[]): number {
  return spentBetween(expenses, b.start, b.end);
}

// ───────── Semanas (de 7 días contados desde el inicio del período) ─────────

export interface WeekInfo {
  index: number;
  start: DayKey;
  end: DayKey;
  days: number;
  budget: number;
}

export function weeksCount(b: Budget): number {
  return Math.ceil(periodDays(b) / 7);
}

export function weekIndexOf(b: Budget, day: DayKey): number {
  return Math.floor(diffDays(day, b.start) / 7);
}

export function weekInfo(b: Budget, index: number): WeekInfo {
  const start = addDays(b.start, index * 7);
  const end = minKey(addDays(start, 6), b.end);
  const days = diffDays(end, start) + 1;
  return { index, start, end, days, budget: dailyBase(b) * days };
}

export interface WeekResult extends WeekInfo {
  spent: number;
  left: number;
  over: boolean;
  overBy: number;
}

export function weekResult(b: Budget, expenses: Expense[], index: number): WeekResult {
  const info = weekInfo(b, index);
  const spent = spentBetween(expenses, info.start, info.end);
  const left = round2(info.budget - spent);
  return { ...info, spent, left, over: left < 0, overBy: left < 0 ? round2(-left) : 0 };
}

// ───────── Días ─────────

export type DayKind = 'empty' | 'saved' | 'exact' | 'over';

export interface DayResult {
  day: DayKey;
  spent: number;
  allowance: number;
  /** allowance − spent: positivo = ahorro, negativo = exceso. */
  diff: number;
  kind: DayKind;
}

export function dayResult(b: Budget, expenses: Expense[], day: DayKey): DayResult {
  const spent = spentOn(expenses, day);
  const allowance = dailyBase(b);
  const diff = round2(allowance - spent);
  const kind: DayKind = spent === 0 ? 'empty' : diff > 0 ? 'saved' : diff < 0 ? 'over' : 'exact';
  return { day, spent, allowance, diff, kind };
}

/** Ahorro acumulado de los días ya cerrados (anteriores a hoy). Negativo = déficit. */
export function savedBefore(b: Budget, expenses: Expense[], today: DayKey): number {
  const last = minKey(addDays(today, -1), b.end);
  if (last < b.start) return 0;
  const base = dailyBase(b);
  let sum = 0;
  for (let d = b.start; d <= last; d = addDays(d, 1)) sum += base - spentOn(expenses, d);
  return round2(sum);
}

/** Días que quedan del período contando hoy (0 si ya terminó). */
export function daysLeft(b: Budget, today: DayKey): number {
  if (today > b.end) return 0;
  return diffDays(b.end, maxKey(today, b.start)) + 1;
}

export type WeekCellState = 'future' | 'today' | 'saved' | 'exact' | 'over' | 'empty';

export interface WeekCell {
  day: DayKey;
  spent: number;
  allowance: number;
  state: WeekCellState;
}

export function weekCells(b: Budget, expenses: Expense[], index: number, today: DayKey): WeekCell[] {
  const info = weekInfo(b, index);
  const cells: WeekCell[] = [];
  const allowance = dailyBase(b);
  for (let d = info.start; d <= info.end; d = addDays(d, 1)) {
    const spent = spentOn(expenses, d);
    let state: WeekCellState;
    if (d > today) state = 'future';
    else if (d === today) state = 'today';
    else if (spent === 0) state = 'empty';
    else if (spent > allowance) state = 'over';
    else if (spent === allowance) state = 'exact';
    else state = 'saved';
    cells.push({ day: d, spent, allowance, state });
  }
  return cells;
}

// ───────── Cierre del día ─────────

/** El día cerrado más reciente cuyo resumen aún no se mostró, o null. */
export function pendingRecapDay(b: Budget, today: DayKey, seenUntil: DayKey | null): DayKey | null {
  const lastClosed = minKey(addDays(today, -1), b.end);
  if (lastClosed < b.start) return null;
  if (seenUntil && seenUntil >= lastClosed) return null;
  return lastClosed;
}

export interface Recap {
  day: DayKey;
  result: DayResult;
  week: WeekResult;
  /** Solo si ese día cerró una semana. */
  weekClosed: WeekResult | null;
  /** Días anteriores que no se habían revisado. */
  skipped: { days: number; net: number } | null;
  /** Solo si ese día cerró todo el período. */
  final: { total: number; spent: number; left: number } | null;
  /** true cuando es el día de hoy, visto antes de que termine. */
  preview: boolean;
}

export function buildRecap(
  b: Budget,
  expenses: Expense[],
  day: DayKey,
  seenUntil: DayKey | null,
  preview: boolean,
): Recap {
  const result = dayResult(b, expenses, day);
  const wi = weekIndexOf(b, day);
  const week = weekResult(b, expenses, wi);
  const weekClosed = !preview && day === week.end ? week : null;

  let skipped: Recap['skipped'] = null;
  if (!preview) {
    const from = seenUntil ? maxKey(addDays(seenUntil, 1), b.start) : b.start;
    const n = diffDays(day, from);
    if (n > 0) {
      let net = 0;
      for (let d = from; d < day; d = addDays(d, 1)) net += dailyBase(b) - spentOn(expenses, d);
      skipped = { days: n, net: round2(net) };
    }
  }

  let final: Recap['final'] = null;
  if (!preview && day === b.end) {
    const spent = totalSpent(b, expenses);
    final = { total: b.total, spent, left: round2(b.total - spent) };
  }
  return { day, result, week, weekClosed, skipped, final, preview };
}
