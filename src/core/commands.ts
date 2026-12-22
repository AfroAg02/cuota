import type { DayKey } from '../lib/dates';
import type { AppData, Budget, Category, Expense, PaletteId, Product } from '../lib/types';
import { categoryIdFor, type Action } from './reducer';
import { makeStamp, maxClock, newId, tick } from './stamp';
import type { Clock } from '../lib/types';

/** Genera versiones estrictamente crecientes para este dispositivo (nunca repite ni retrocede). */
export class Stamper {
  deviceId: string;
  clock: Clock;
  constructor(deviceId: string, clock: Clock) {
    this.deviceId = deviceId;
    this.clock = clock;
  }

  next(now: number = Date.now(), floor?: Clock): string {
    this.clock = tick(floor ? maxClock(this.clock, floor) : this.clock, now);
    return makeStamp(this.clock, this.deviceId);
  }
}

export interface StampSource {
  next(now?: number, floor?: Clock): string;
}

export interface Commands {
  setBudget(b: Budget): void;
  addExpense(input: { day: DayKey; amount: number; name: string; categoryId: string }): Expense;
  updateExpense(id: string, patch: Partial<Pick<Expense, 'amount' | 'day' | 'name' | 'categoryId'>>): void;
  deleteExpense(id: string): Expense | undefined;
  restoreExpense(e: Expense): void;
  addCategory(name: string, color: PaletteId): Category;
  updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'color'>>): void;
  deleteCategory(id: string): void;
  updateProduct(id: string, patch: Partial<Pick<Product, 'name' | 'categoryId'>>): void;
  deleteProduct(id: string): void;
}

/**
 * Las operaciones de la app. Cada una arma una acción con su versión y la envía: a un reducer local (teléfono)
 * o al proceso principal del PC. El `Stamper` toma como mínimo el reloj del estado, que incluye todo lo ya mezclado.
 */
export function createCommands(d: {
  stamper: StampSource;
  getState: () => AppData;
  send: (a: Action) => void;
  now?: () => number;
}): Commands {
  const now = d.now ?? Date.now;
  const stamp = () => d.stamper.next(now(), d.getState().device.clock);
  return {
    setBudget: (budget) => d.send({ t: 'setBudget', budget, v: stamp() }),
    addExpense: (input) => {
      const v = stamp();
      const expense: Expense = {
        id: newId(), day: input.day, amount: input.amount, name: input.name.trim(),
        productId: null, categoryId: input.categoryId, createdAt: now(), v,
      };
      d.send({ t: 'addExpense', expense, fallbackId: newId() });
      return expense;
    },
    updateExpense: (id, patch) => d.send({ t: 'updateExpense', id, patch, v: stamp(), fallbackId: newId() }),
    deleteExpense: (id) => {
      const e = d.getState().expenses.find((x) => x.id === id);
      if (e) d.send({ t: 'deleteExpense', id, v: stamp() });
      return e;
    },
    restoreExpense: (e) => d.send({ t: 'restoreExpense', expense: { ...e, v: stamp() } }),
    addCategory: (name, color) => {
      const s = d.getState();
      const category: Category = { id: categoryIdFor(s, name.trim(), newId()), name: name.trim(), color, v: stamp() };
      d.send({ t: 'addCategory', category });
      return category;
    },
    updateCategory: (id, patch) => d.send({ t: 'updateCategory', id, patch, v: stamp() }),
    deleteCategory: (id) => d.send({ t: 'deleteCategory', id, v: stamp() }),
    updateProduct: (id, patch) => d.send({ t: 'updateProduct', id, patch, v: stamp() }),
    deleteProduct: (id) => d.send({ t: 'deleteProduct', id, v: stamp() }),
  };
}
