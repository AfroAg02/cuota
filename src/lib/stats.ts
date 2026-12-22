import { addDays, diffDays, weekdayIndex, type DayKey } from './dates';
import type { Category, Expense, PaletteId } from './types';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface CategoryStat {
  id: string;
  name: string;
  color: PaletteId;
  total: number;
  count: number;
  share: number;
}

export function byCategory(expenses: Expense[], categories: Category[]): CategoryStat[] {
  const map = new Map<string, { total: number; count: number }>();
  let all = 0;
  for (const e of expenses) {
    const cur = map.get(e.categoryId) ?? { total: 0, count: 0 };
    cur.total += e.amount;
    cur.count += 1;
    map.set(e.categoryId, cur);
    all += e.amount;
  }
  const out: CategoryStat[] = [];
  for (const [id, v] of map) {
    const cat = categories.find((c) => c.id === id);
    out.push({
      id,
      name: cat?.name ?? 'Sin categoría',
      color: cat?.color ?? 'pizarra',
      total: round2(v.total),
      count: v.count,
      share: all > 0 ? v.total / all : 0,
    });
  }
  return out.sort((a, b) => b.total - a.total);
}

export interface ProductStat {
  key: string;
  name: string;
  categoryId: string;
  total: number;
  count: number;
  avg: number;
}

export const productKey = (name: string) => name.trim().toLowerCase();

export function byProduct(expenses: Expense[]): ProductStat[] {
  const map = new Map<string, ProductStat>();
  for (const e of expenses) {
    const key = productKey(e.name);
    const cur = map.get(key) ?? { key, name: e.name, categoryId: e.categoryId, total: 0, count: 0, avg: 0 };
    cur.total += e.amount;
    cur.count += 1;
    map.set(key, cur);
  }
  const out = [...map.values()].map((p) => ({ ...p, total: round2(p.total), avg: round2(p.total / p.count) }));
  return out.sort((a, b) => b.total - a.total);
}

export interface WeekdayStat {
  weekday: number;
  total: number;
  count: number;
  /** Días de ese tipo que ya pasaron en el rango. */
  occurrences: number;
  avg: number;
}

/** Gasto por día de la semana (lunes = 0) dentro de [from, to]. */
export function byWeekday(expenses: Expense[], from: DayKey, to: DayKey): WeekdayStat[] {
  const stats: WeekdayStat[] = Array.from({ length: 7 }, (_, weekday) => ({
    weekday, total: 0, count: 0, occurrences: 0, avg: 0,
  }));
  const n = diffDays(to, from);
  for (let i = 0; i <= n; i++) stats[weekdayIndex(addDays(from, i))].occurrences += 1;
  for (const e of expenses) {
    const s = stats[weekdayIndex(e.day)];
    s.total += e.amount;
    s.count += 1;
  }
  for (const s of stats) {
    s.total = round2(s.total);
    s.avg = s.occurrences > 0 ? round2(s.total / s.occurrences) : 0;
  }
  return stats;
}
