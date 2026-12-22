import { dailyBase, dayResult } from '../lib/budget';
import { addDays, minKey, todayKey, type DayKey } from '../lib/dates';
import type { AppData } from '../lib/types';

/** Un valor de celda CSV: comillas escapadas y sin que Excel lo interprete como fórmula. */
function cell(v: string | number): string {
  let s = typeof v === 'number' ? String(v).replace('.', ',') : v;
  if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (cells: (string | number)[]) => cells.map(cell).join(';');
/** BOM + CRLF + ';' como separador y coma decimal: así Excel en español lo abre bien sin asistente. */
const csv = (lines: string[]) => `﻿${lines.join('\r\n')}\r\n`;

const iso = (t: number) => (t > 0 ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : '');

export function exportExpensesCsv(s: AppData): string {
  const cat = new Map(s.categories.map((c) => [c.id, c.name]));
  const rows = [...s.expenses].sort((a, b) => (a.day === b.day ? a.createdAt - b.createdAt : a.day < b.day ? -1 : 1));
  return csv([
    row(['Fecha', 'Producto', 'Categoría', 'Monto (pesos)', 'Registrado']),
    ...rows.map((e) => row([e.day, e.name, cat.get(e.categoryId) ?? 'Sin categoría', e.amount, iso(e.createdAt)])),
  ]);
}

export function exportDaysCsv(s: AppData, today: DayKey = todayKey()): string {
  const header = row(['Fecha', 'Gastado (pesos)', 'Cuota del día (pesos)', 'Diferencia (pesos)', 'Resultado']);
  if (!s.budget) return csv([header]);
  const b = s.budget;
  const last = minKey(today, b.end);
  const lines: string[] = [];
  for (let d = b.start; d <= last; d = addDays(d, 1)) {
    const r = dayResult(b, s.expenses, d);
    const label = d === today ? 'En curso' : r.kind === 'over' ? 'Te pasaste' : r.kind === 'exact' ? 'Justo' : r.kind === 'empty' ? 'Sin gastos' : 'Ahorro';
    lines.push(row([d, r.spent, dailyBase(b), r.diff, label]));
  }
  return csv([header, ...lines]);
}

export function exportJson(s: AppData, version: string, now: number = Date.now()): string {
  return JSON.stringify({
    format: 'cuota-export',
    version: 1,
    app: version,
    exportedAt: new Date(now).toISOString(),
    budget: s.budget,
    categories: s.categories.map(({ v: _v, ...c }) => c),
    products: s.products.map(({ v: _v, lastAmount, ...p }) => ({ ...p, lastAmount })),
    expenses: s.expenses.map(({ v: _v, ...e }) => e),
  }, null, 2);
}
