import type { Expense, Product } from './types';
import { productKey } from './stats';

export interface ProductUse {
  uses: number;
  lastAmount: number;
  lastUsed: number;
}

/**
 * Cuántas veces se usó cada producto y su último monto, calculado a partir de los gastos.
 * Así el dato es igual en todos los dispositivos aunque los gastos se hayan creado en otro.
 */
export function productUsage(expenses: Expense[], products: Product[]): Map<string, ProductUse> {
  const out = new Map<string, ProductUse>();
  const lastKey = new Map<string, string>();
  for (const e of expenses) {
    const k = productKey(e.name);
    const cur = out.get(k) ?? { uses: 0, lastAmount: 0, lastUsed: 0 };
    cur.uses += 1;
    const order = `${e.day}|${String(e.createdAt).padStart(15, '0')}|${e.id}`;
    if (order > (lastKey.get(k) ?? '')) {
      lastKey.set(k, order);
      cur.lastAmount = e.amount;
      cur.lastUsed = e.createdAt;
    }
    out.set(k, cur);
  }
  for (const p of products) {
    const k = productKey(p.name);
    if (!out.has(k)) out.set(k, { uses: 0, lastAmount: p.lastAmount, lastUsed: p.lastUsed });
  }
  return out;
}
