import { productKey } from '../lib/stats';
import {
  OTHER_CATEGORY_ID,
  type AppData, type Budget, type Category, type Expense, type LinkState, type Prefs, type Product,
} from '../lib/types';
import { defaultData } from './normalize';
import { applyRecords, keyOf, type WireRecord } from './records';
import { newDeviceId, observe, parseStamp, tick } from './stamp';

export type Action =
  | { t: 'load'; data: AppData }
  | { t: 'setBudget'; budget: Budget; v: string }
  | { t: 'addExpense'; expense: Expense; fallbackId: string }
  | { t: 'updateExpense'; id: string; patch: Partial<Pick<Expense, 'amount' | 'day' | 'name' | 'categoryId'>>; v: string; fallbackId: string }
  | { t: 'deleteExpense'; id: string; v: string }
  | { t: 'restoreExpense'; expense: Expense }
  | { t: 'addCategory'; category: Category }
  | { t: 'updateCategory'; id: string; patch: Partial<Pick<Category, 'name' | 'color'>>; v: string }
  | { t: 'deleteCategory'; id: string; v: string }
  | { t: 'updateProduct'; id: string; patch: Partial<Pick<Product, 'name' | 'categoryId'>>; v: string }
  | { t: 'deleteProduct'; id: string; v: string }
  | { t: 'markRecapSeen'; day: string }
  | { t: 'setPrefs'; patch: Partial<Prefs> }
  | { t: 'renameDevice'; name: string }
  | { t: 'resetAll'; now: number; deviceName: string }
  | { t: 'setLink'; link: LinkState | null }
  | { t: 'patchLink'; patch: Partial<LinkState> }
  | { t: 'applyRemote'; records: WireRecord[]; now: number; linkPatch?: Partial<LinkState> };

/** El reloj del dispositivo siempre queda por encima de la versión que acaba de escribir. */
function withClock(s: AppData, v: string): AppData {
  const p = parseStamp(v);
  if (!p) return s;
  const cur = s.device.clock;
  if (p.t > cur.t || (p.t === cur.t && p.c >= cur.c)) return { ...s, device: { ...s.device, clock: { t: p.t, c: p.c + 1 } } };
  return s;
}

/** Id determinista por nombre ("p:pan"): dos dispositivos que crean el mismo producto a la vez producen el mismo registro. */
function stableId(prefix: 'p' | 'c', name: string, taken: (id: string) => boolean, fallback: string): string {
  const id = `${prefix}:${productKey(name)}`;
  return taken(id) ? fallback : id;
}

function ensureProduct(
  s: AppData, name: string, categoryId: string, amount: number, v: string, fallbackId: string, countUse: boolean,
): { products: Product[]; productId: string } {
  const key = productKey(name);
  const found = s.products.find((p) => productKey(p.name) === key);
  const now = Date.now();
  if (found) {
    const changedCat = found.categoryId !== categoryId;
    return {
      productId: found.id,
      products: s.products.map((p) =>
        p.id === found.id
          ? { ...p, categoryId, lastAmount: amount, uses: p.uses + (countUse ? 1 : 0), lastUsed: countUse ? now : p.lastUsed, v: changedCat ? v : p.v }
          : p,
      ),
    };
  }
  const id = stableId('p', name, (x) => s.products.some((p) => p.id === x) || keyOf('product', x) in s.tombs, fallbackId);
  const created: Product = { id, name: name.trim(), categoryId, lastAmount: amount, uses: countUse ? 1 : 0, lastUsed: now, v };
  return { productId: id, products: [...s.products, created] };
}

/** Nombre de categoría nuevo: mismo criterio de id determinista. */
export const categoryIdFor = (s: AppData, name: string, fallback: string): string =>
  stableId('c', name, (x) => s.categories.some((c) => c.id === x) || keyOf('category', x) in s.tombs, fallback);

function dropTomb(tombs: Record<string, string>, key: string): Record<string, string> {
  if (!(key in tombs)) return tombs;
  const { [key]: _gone, ...rest } = tombs;
  return rest;
}

export function reducer(state: AppData, a: Action): AppData {
  switch (a.t) {
    case 'load':
      return a.data;

    case 'setBudget': {
      // Si cambia el inicio es otro período: los resúmenes empiezan de cero.
      const next = { ...state, budget: a.budget, budgetV: a.v, recapSeenUntil: state.budget?.start === a.budget.start ? state.recapSeenUntil : null };
      return withClock(next, a.v);
    }

    case 'addExpense': {
      const { products, productId } = ensureProduct(state, a.expense.name, a.expense.categoryId, a.expense.amount, a.expense.v, a.fallbackId, true);
      const expense = { ...a.expense, productId };
      return withClock({
        ...state, products,
        expenses: [...state.expenses, expense],
        tombs: dropTomb(state.tombs, keyOf('expense', expense.id)),
      }, a.expense.v);
    }

    case 'updateExpense': {
      const cur = state.expenses.find((e) => e.id === a.id);
      if (!cur) return state;
      const next = { ...cur, ...a.patch, name: (a.patch.name ?? cur.name).trim(), v: a.v };
      const { products, productId } = ensureProduct(state, next.name, next.categoryId, next.amount, a.v, a.fallbackId, false);
      return withClock({
        ...state, products,
        expenses: state.expenses.map((e) => (e.id === a.id ? { ...next, productId } : e)),
      }, a.v);
    }

    case 'deleteExpense': {
      if (!state.expenses.some((e) => e.id === a.id)) return state;
      return withClock({
        ...state,
        expenses: state.expenses.filter((e) => e.id !== a.id),
        tombs: { ...state.tombs, [keyOf('expense', a.id)]: a.v },
      }, a.v);
    }

    case 'restoreExpense': {
      if (state.expenses.some((e) => e.id === a.expense.id)) return state;
      return withClock({
        ...state,
        expenses: [...state.expenses, a.expense],
        tombs: dropTomb(state.tombs, keyOf('expense', a.expense.id)),
      }, a.expense.v);
    }

    case 'addCategory':
      return withClock({
        ...state,
        categories: [...state.categories.filter((c) => c.id !== a.category.id), a.category],
        tombs: dropTomb(state.tombs, keyOf('category', a.category.id)),
      }, a.category.v);

    case 'updateCategory':
      return withClock({
        ...state,
        categories: state.categories.map((c) => (c.id === a.id ? { ...c, ...a.patch, v: a.v } : c)),
      }, a.v);

    case 'deleteCategory': {
      if (a.id === OTHER_CATEGORY_ID || !state.categories.some((c) => c.id === a.id)) return state;
      return withClock({
        ...state,
        categories: state.categories.filter((c) => c.id !== a.id),
        tombs: { ...state.tombs, [keyOf('category', a.id)]: a.v },
        products: state.products.map((p) => (p.categoryId === a.id ? { ...p, categoryId: OTHER_CATEGORY_ID, v: a.v } : p)),
        expenses: state.expenses.map((e) => (e.categoryId === a.id ? { ...e, categoryId: OTHER_CATEGORY_ID, v: a.v } : e)),
      }, a.v);
    }

    case 'updateProduct': {
      const cur = state.products.find((p) => p.id === a.id);
      if (!cur) return state;
      const name = (a.patch.name ?? cur.name).trim() || cur.name;
      const categoryId = a.patch.categoryId ?? cur.categoryId;
      const oldKey = productKey(cur.name);
      return withClock({
        ...state,
        products: state.products.map((p) => (p.id === a.id ? { ...p, name, categoryId, v: a.v } : p)),
        // Los gastos se enlazan por nombre: así el cambio llega igual a gastos creados en otro dispositivo.
        expenses: state.expenses.map((e) => (productKey(e.name) === oldKey ? { ...e, name, categoryId, v: a.v } : e)),
      }, a.v);
    }

    case 'deleteProduct': {
      if (!state.products.some((p) => p.id === a.id)) return state;
      return withClock({
        ...state,
        products: state.products.filter((p) => p.id !== a.id),
        tombs: { ...state.tombs, [keyOf('product', a.id)]: a.v },
      }, a.v);
    }

    case 'markRecapSeen':
      return state.recapSeenUntil && state.recapSeenUntil >= a.day ? state : { ...state, recapSeenUntil: a.day };

    case 'setPrefs':
      return { ...state, prefs: { ...state.prefs, ...a.patch } };

    case 'renameDevice':
      return { ...state, device: { ...state.device, name: a.name.trim() || state.device.name } };

    case 'resetAll': {
      // Identidad nueva: para el PC es un dispositivo distinto, y no arrastra versiones viejas.
      const fresh = defaultData(a.now, a.deviceName);
      return { ...fresh, device: { ...fresh.device, id: newDeviceId() }, prefs: state.prefs };
    }

    case 'setLink':
      return { ...state, link: a.link };

    case 'patchLink':
      return state.link ? { ...state, link: { ...state.link, ...a.patch } } : state;

    case 'applyRemote': {
      const prevStart = state.budget?.start;
      const res = applyRecords(state, a.records);
      let next = res.state;
      if (res.applied > 0 && res.maxV) next = { ...next, device: { ...next.device, clock: observe(tick(next.device.clock, a.now), res.maxV, a.now) } };
      if (next.budget?.start !== prevStart) next = { ...next, recapSeenUntil: null };
      if (a.linkPatch && next.link) next = { ...next, link: { ...next.link, ...a.linkPatch } };
      return next;
    }
  }
}
