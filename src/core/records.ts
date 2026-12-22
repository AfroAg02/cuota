import { OTHER_CATEGORY_ID, type AppData, type Budget, type Category, type Expense, type Product } from '../lib/types';
import { validateBudget, validateCategory, validateExpense, validateProduct } from './normalize';
import { authorOf, parseStamp } from './stamp';

export type Kind = 'budget' | 'category' | 'product' | 'expense';

/** Un registro tal como viaja por la red: es una "foto" completa, no una operación. */
export interface WireRecord {
  k: Kind;
  id: string;
  v: string;
  /** true = borrado (marca de borrado). */
  del?: boolean;
  /** Contenido (sin id ni v). */
  d?: unknown;
}

export const BUDGET_ID = '0';
export const keyOf = (k: Kind, id: string) => `${k}:${id}`;

const strip = <T extends { id: string; v: string }>(r: T) => {
  const { id: _id, v: _v, ...rest } = r;
  return rest;
};

const toWire = {
  category: (c: Category): WireRecord => ({ k: 'category', id: c.id, v: c.v, d: strip(c) }),
  product: (p: Product): WireRecord => ({ k: 'product', id: p.id, v: p.v, d: strip(p) }),
  expense: (e: Expense): WireRecord => ({ k: 'expense', id: e.id, v: e.v, d: strip(e) }),
  budget: (b: Budget, v: string): WireRecord => ({ k: 'budget', id: BUDGET_ID, v, d: b }),
};

/** Todos los registros del estado: vivos y marcas de borrado. */
export function allRecords(s: AppData): WireRecord[] {
  const out: WireRecord[] = [];
  if (s.budget) out.push(toWire.budget(s.budget, s.budgetV));
  for (const c of s.categories) out.push(toWire.category(c));
  for (const p of s.products) out.push(toWire.product(p));
  for (const e of s.expenses) out.push(toWire.expense(e));
  for (const [key, v] of Object.entries(s.tombs)) {
    const i = key.indexOf(':');
    out.push({ k: key.slice(0, i) as Kind, id: key.slice(i + 1), v, del: true });
  }
  return out;
}

/** La versión que tiene este estado de un registro ('' si no lo conoce). */
export function versionOf(s: AppData, k: Kind, id: string): string {
  if (k === 'budget') return s.budget ? s.budgetV : '';
  const live = (k === 'category' ? s.categories : k === 'product' ? s.products : s.expenses).find((x) => x.id === id)?.v ?? '';
  const tomb = s.tombs[keyOf(k, id)] ?? '';
  return live > tomb ? live : tomb;
}

/**
 * Registros escritos por `deviceId` con versión mayor que `watermark`, de menor a mayor.
 * El tope no parte nunca un grupo de registros con la misma versión (una acción puede escribir varios a la vez),
 * porque la marca de agua avanza hasta esa versión y lo que quedara fuera no se volvería a enviar.
 */
export function authoredAfter(s: AppData, deviceId: string, watermark: string, limit = Infinity): { records: WireRecord[]; more: boolean } {
  const mine = allRecords(s).filter((r) => r.v > watermark && authorOf(r.v) === deviceId);
  mine.sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : a.id < b.id ? -1 : 1));
  if (mine.length <= limit) return { records: mine, more: false };
  let end = limit;
  while (end < mine.length && mine[end].v === mine[end - 1].v) end++;
  return { records: mine.slice(0, end), more: end < mine.length };
}

export interface ApplyResult {
  state: AppData;
  applied: number;
  rejected: number;
  /** La mayor versión recibida (para adelantar el reloj local). */
  maxV: string;
}

/**
 * Mezcla registros remotos. Es idempotente (aplicar dos veces lo mismo da lo mismo), conmutativa y asociativa:
 * el resultado no depende del orden, de los duplicados ni de los reintentos. Gana la versión más alta de cada registro.
 */
export function applyRecords(s: AppData, recs: WireRecord[]): ApplyResult {
  const cats = new Map(s.categories.map((c) => [c.id, c]));
  const prods = new Map(s.products.map((p) => [p.id, p]));
  const exps = new Map(s.expenses.map((e) => [e.id, e]));
  const tombs = { ...s.tombs };
  let budget = s.budget;
  let budgetV = s.budgetV;
  let applied = 0;
  let rejected = 0;
  let maxV = '';

  for (const r of recs) {
    if (!r || typeof r.id !== 'string' || !r.id || r.id.length > 200 || !parseStamp(r.v)) { rejected++; continue; }
    if (r.v > maxV) maxV = r.v;

    if (r.k === 'budget') {
      if (r.v <= (budget ? budgetV : '')) continue;
      const b = validateBudget(r.d);
      if (!b) { rejected++; continue; }
      budget = b; budgetV = r.v; applied++;
      continue;
    }
    const map = r.k === 'category' ? cats : r.k === 'product' ? prods : r.k === 'expense' ? exps : null;
    if (!map) { rejected++; continue; }
    const key = keyOf(r.k, r.id);
    const cur = (map.get(r.id) as { v: string } | undefined)?.v ?? '';
    const tomb = tombs[key] ?? '';
    if (r.v <= (cur > tomb ? cur : tomb)) continue;

    if (r.del) {
      if (r.k === 'category' && r.id === OTHER_CATEGORY_ID) { rejected++; continue; }
      map.delete(r.id);
      tombs[key] = r.v;
      applied++;
    } else {
      const clean = r.k === 'category' ? validateCategory(r.id, r.v, r.d)
        : r.k === 'product' ? validateProduct(r.id, r.v, r.d)
        : validateExpense(r.id, r.v, r.d);
      if (!clean) { rejected++; continue; }
      (map as Map<string, unknown>).set(r.id, clean);
      delete tombs[key];
      applied++;
    }
  }
  if (applied === 0) return { state: s, applied, rejected, maxV };
  return {
    state: {
      ...s,
      budget, budgetV,
      categories: [...cats.values()],
      products: [...prods.values()],
      expenses: [...exps.values()],
      tombs,
    },
    applied, rejected, maxV,
  };
}
