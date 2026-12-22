import { isValidKey } from '../lib/dates';
import {
  OTHER_CATEGORY_ID,
  type AppData, type Budget, type Category, type Clock, type Expense, type LinkState, type PaletteId, type Product,
} from '../lib/types';
import { SEED_V, makeStamp, newDeviceId, parseStamp } from './stamp';

const PALETTE_IDS: PaletteId[] = ['esmeralda', 'azul', 'violeta', 'rosa', 'coral', 'naranja', 'mostaza', 'oliva', 'turquesa', 'pizarra'];

/** Estas categorías existen igual en todos los dispositivos (mismo id y versión mínima), así que nunca se duplican. */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'comida', name: 'Comida', color: 'esmeralda', v: SEED_V },
  { id: 'transporte', name: 'Transporte', color: 'azul', v: SEED_V },
  { id: 'hogar', name: 'Hogar', color: 'mostaza', v: SEED_V },
  { id: 'salud', name: 'Salud', color: 'rosa', v: SEED_V },
  { id: 'ocio', name: 'Ocio', color: 'violeta', v: SEED_V },
  { id: OTHER_CATEGORY_ID, name: 'Otros', color: 'pizarra', v: SEED_V },
];

export function defaultData(now: number = Date.now(), deviceName = 'Dispositivo'): AppData {
  return {
    v: 2,
    budget: null,
    budgetV: SEED_V,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    products: [],
    expenses: [],
    tombs: {},
    device: { id: newDeviceId(), name: deviceName, clock: { t: now, c: 0 } },
    recapSeenUntil: null,
    prefs: { theme: 'system', reduceMotion: false },
    link: null,
  };
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const isStr = (s: unknown): s is string => typeof s === 'string';
const isObj = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);

// ───────── Validadores (también se usan con datos que llegan por la red: nunca se confía en ellos) ─────────

export function validateBudget(d: unknown): Budget | null {
  if (!isObj(d)) return null;
  if (isNum(d.total) && d.total > 0 && d.total < 1e12 && isValidKey(d.start) && isValidKey(d.end) && d.end >= d.start) {
    return { total: d.total, start: d.start, end: d.end };
  }
  return null;
}

export function validateCategory(id: string, v: string, d: unknown): Category | null {
  if (!isObj(d) || !isStr(d.name) || !d.name.trim() || d.name.length > 40) return null;
  const color = PALETTE_IDS.includes(d.color as PaletteId) ? (d.color as PaletteId) : 'pizarra';
  return { id, name: d.name.trim(), color, v };
}

export function validateProduct(id: string, v: string, d: unknown): Product | null {
  if (!isObj(d) || !isStr(d.name) || !d.name.trim() || d.name.length > 80 || !isStr(d.categoryId)) return null;
  return {
    id, v, name: d.name.trim(), categoryId: d.categoryId,
    lastAmount: isNum(d.lastAmount) ? d.lastAmount : 0,
    uses: isNum(d.uses) ? d.uses : 0,
    lastUsed: isNum(d.lastUsed) ? d.lastUsed : 0,
  };
}

export function validateExpense(id: string, v: string, d: unknown): Expense | null {
  if (!isObj(d) || !isNum(d.amount) || d.amount <= 0 || d.amount >= 1e12 || !isValidKey(d.day)) return null;
  if (!isStr(d.name) || !d.name.trim() || d.name.length > 80 || !isStr(d.categoryId)) return null;
  return {
    id, v, day: d.day, amount: d.amount, name: d.name.trim(), categoryId: d.categoryId,
    productId: isStr(d.productId) ? d.productId : null,
    createdAt: isNum(d.createdAt) ? d.createdAt : 0,
  };
}

function normalizeLink(l: unknown): LinkState | null {
  if (!isObj(l) || !Array.isArray(l.addresses) || !isStr(l.secret) || !isStr(l.serverId) || !isStr(l.epoch)) return null;
  const addresses = l.addresses.filter(isStr).slice(0, 6);
  if (!addresses.length) return null;
  return {
    addresses,
    serverId: l.serverId,
    serverName: isStr(l.serverName) ? l.serverName : 'PC',
    epoch: l.epoch,
    secret: l.secret,
    cursor: isNum(l.cursor) && l.cursor >= 0 ? l.cursor : 0,
    watermark: parseStamp(l.watermark) ? (l.watermark as string) : '',
    lastSyncAt: isNum(l.lastSyncAt) ? l.lastSyncAt : null,
    lastAttemptAt: isNum(l.lastAttemptAt) ? l.lastAttemptAt : null,
    lastError: isStr(l.lastError) ? l.lastError : null,
    lastPushed: isNum(l.lastPushed) ? l.lastPushed : 0,
    lastPulled: isNum(l.lastPulled) ? l.lastPulled : 0,
    invalid: l.invalid === true ? true : undefined,
  };
}

/**
 * Acepta lo guardado aunque venga incompleto o dañado: descarta lo inválido en vez de romper la app.
 * También migra los datos de la versión 1 (sin versiones de registro): se consideran escritos por este dispositivo ahora.
 */
export function normalize(raw: unknown, now: number = Date.now(), deviceName = 'Dispositivo'): AppData {
  const base = defaultData(now, deviceName);
  if (!isObj(raw)) return base;

  const dev = raw.device;
  if (isObj(dev) && isStr(dev.id) && /^[A-Za-z0-9_-]{1,32}$/.test(dev.id) && dev.id !== 'seed') {
    const c = isObj(dev.clock) && isNum(dev.clock.t) && isNum(dev.clock.c) ? ({ t: dev.clock.t, c: dev.clock.c } as Clock) : { t: now, c: 0 };
    base.device = { id: dev.id, name: isStr(dev.name) && dev.name.trim() ? dev.name.trim() : deviceName, clock: c };
  }
  const migrated = makeStamp({ t: Math.max(now, base.device.clock.t), c: 0 }, base.device.id);
  const ver = (v: unknown): string => (parseStamp(v) ? (v as string) : migrated);

  const b = validateBudget(raw.budget);
  if (b) { base.budget = b; base.budgetV = ver(raw.budgetV); }

  if (Array.isArray(raw.categories)) {
    const cats: Category[] = [];
    for (const c of raw.categories) {
      if (isObj(c) && isStr(c.id)) {
        const ok = validateCategory(c.id, ver(c.v), c);
        if (ok) cats.push(ok);
      }
    }
    if (cats.length) base.categories = cats;
  }
  if (!base.categories.some((c) => c.id === OTHER_CATEGORY_ID)) {
    base.categories.push({ id: OTHER_CATEGORY_ID, name: 'Otros', color: 'pizarra', v: SEED_V });
  }

  if (Array.isArray(raw.products)) {
    for (const p of raw.products) {
      if (isObj(p) && isStr(p.id)) {
        const ok = validateProduct(p.id, ver(p.v), p);
        if (ok) base.products.push(ok);
      }
    }
  }
  if (Array.isArray(raw.expenses)) {
    for (const e of raw.expenses) {
      if (isObj(e) && isStr(e.id)) {
        const ok = validateExpense(e.id, ver(e.v), e);
        if (ok) base.expenses.push(ok);
      }
    }
  }

  if (isObj(raw.tombs)) {
    for (const [k, v] of Object.entries(raw.tombs)) if (/^(expense|category|product):.+/.test(k) && parseStamp(v)) base.tombs[k] = v as string;
  }
  if (isValidKey(raw.recapSeenUntil)) base.recapSeenUntil = raw.recapSeenUntil;

  const p = raw.prefs;
  if (isObj(p)) {
    if (p.theme === 'light' || p.theme === 'dark' || p.theme === 'system') base.prefs.theme = p.theme;
    if (typeof p.reduceMotion === 'boolean') base.prefs.reduceMotion = p.reduceMotion;
  }
  base.link = normalizeLink(raw.link);

  // El reloj nunca queda por detrás de lo que ya se escribió.
  for (const v of [base.budgetV, ...base.categories.map((c) => c.v), ...base.products.map((x) => x.v), ...base.expenses.map((x) => x.v), ...Object.values(base.tombs)]) {
    const s = parseStamp(v);
    if (s && s.d === base.device.id && (s.t > base.device.clock.t || (s.t === base.device.clock.t && s.c >= base.device.clock.c))) {
      base.device.clock = { t: s.t, c: s.c + 1 };
    }
  }
  return base;
}
