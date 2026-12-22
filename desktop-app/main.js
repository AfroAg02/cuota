"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// desktop/main.ts
var import_electron = require("electron");
var import_node_fs2 = require("node:fs");
var import_node_os2 = __toESM(require("node:os"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
var import_node_url = require("node:url");

// src/lib/dates.ts
var pad = (n) => String(n).padStart(2, "0");
function toKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function todayKey(now = /* @__PURE__ */ new Date()) {
  return toKey(now);
}
function isValidKey(k) {
  if (typeof k !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const [y, m, d] = k.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function dayNum(k) {
  const [y, m, d] = k.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
}
function fromDayNum(n) {
  const dt = new Date(n * 864e5);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
var diffDays = (a, b) => dayNum(a) - dayNum(b);
var addDays = (k, n) => fromDayNum(dayNum(k) + n);
var minKey = (a, b) => a <= b ? a : b;

// src/lib/budget.ts
var round2 = (n) => Math.round(n * 100) / 100;
function periodDays(b) {
  return diffDays(b.end, b.start) + 1;
}
function dailyBase(b) {
  return Math.floor(b.total / periodDays(b));
}
function spentOn(expenses, day) {
  let sum = 0;
  for (const e of expenses) if (e.day === day) sum += e.amount;
  return round2(sum);
}
function dayResult(b, expenses, day) {
  const spent = spentOn(expenses, day);
  const allowance = dailyBase(b);
  const diff = round2(allowance - spent);
  const kind = spent === 0 ? "empty" : diff > 0 ? "saved" : diff < 0 ? "over" : "exact";
  return { day, spent, allowance, diff, kind };
}

// src/core/export.ts
function cell(v) {
  let s = typeof v === "number" ? String(v).replace(".", ",") : v;
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
var row = (cells) => cells.map(cell).join(";");
var csv = (lines) => `\uFEFF${lines.join("\r\n")}\r
`;
var iso = (t) => t > 0 ? new Date(t).toISOString().replace("T", " ").slice(0, 19) : "";
function exportExpensesCsv(s) {
  const cat = new Map(s.categories.map((c) => [c.id, c.name]));
  const rows = [...s.expenses].sort((a, b) => a.day === b.day ? a.createdAt - b.createdAt : a.day < b.day ? -1 : 1);
  return csv([
    row(["Fecha", "Producto", "Categor\xEDa", "Monto (pesos)", "Registrado"]),
    ...rows.map((e) => row([e.day, e.name, cat.get(e.categoryId) ?? "Sin categor\xEDa", e.amount, iso(e.createdAt)]))
  ]);
}
function exportDaysCsv(s, today = todayKey()) {
  const header = row(["Fecha", "Gastado (pesos)", "Cuota del d\xEDa (pesos)", "Diferencia (pesos)", "Resultado"]);
  if (!s.budget) return csv([header]);
  const b = s.budget;
  const last = minKey(today, b.end);
  const lines = [];
  for (let d = b.start; d <= last; d = addDays(d, 1)) {
    const r = dayResult(b, s.expenses, d);
    const label = d === today ? "En curso" : r.kind === "over" ? "Te pasaste" : r.kind === "exact" ? "Justo" : r.kind === "empty" ? "Sin gastos" : "Ahorro";
    lines.push(row([d, r.spent, dailyBase(b), r.diff, label]));
  }
  return csv([header, ...lines]);
}
function exportJson(s, version, now = Date.now()) {
  return JSON.stringify({
    format: "cuota-export",
    version: 1,
    app: version,
    exportedAt: new Date(now).toISOString(),
    budget: s.budget,
    categories: s.categories.map(({ v: _v, ...c }) => c),
    products: s.products.map(({ v: _v, lastAmount, ...p }) => ({ ...p, lastAmount })),
    expenses: s.expenses.map(({ v: _v, ...e }) => e)
  }, null, 2);
}

// src/core/crypto.ts
var subtle = () => globalThis.crypto.subtle;
var enc = new TextEncoder();
var dec = new TextDecoder();
function b64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
  return btoa(s);
}
function unb64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function randomBytes(n) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return a;
}
async function deriveKey(secret, info) {
  const base = await subtle().importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("cuota-v1"), info: enc.encode(info) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
async function seal(key, obj, aad) {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(obj)))
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return b64(out);
}
async function open(key, sealed, aad) {
  const all = unb64(sealed);
  if (all.length < 28) throw new Error("mensaje demasiado corto");
  const pt = await subtle().decrypt(
    { name: "AES-GCM", iv: all.slice(0, 12), additionalData: enc.encode(aad) },
    key,
    all.slice(12)
  );
  return JSON.parse(dec.decode(pt));
}
var ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
var CODE_LEN = 16;
function generateCode() {
  const bytes = randomBytes(CODE_LEN);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % 32];
  return out;
}
var pairKey = (code) => deriveKey(enc.encode(code), "pair");
var deviceKey = (secretB64) => deriveKey(unb64(secretB64), "sync");
var aadPair = () => "cuota|1|pair";
var aadPairRes = (deviceId) => `cuota|1|pair-r|${deviceId}`;
var aadSync = (deviceId) => `cuota|1|sync|${deviceId}`;
var aadSyncRes = (deviceId, nonce) => `cuota|1|sync-r|${deviceId}|${nonce}`;

// src/lib/stats.ts
var productKey = (name) => name.trim().toLowerCase();

// src/lib/types.ts
var OTHER_CATEGORY_ID = "otros";

// src/core/stamp.ts
var SEED_DEVICE = "seed";
var SEED_V = `${"0".repeat(15)}.${"0".repeat(6)}.${SEED_DEVICE}`;
var T_W = 15;
var C_W = 6;
var pad2 = (n, w) => String(n).padStart(w, "0");
function makeStamp(clk, deviceId) {
  return `${pad2(clk.t, T_W)}.${pad2(clk.c, C_W)}.${deviceId}`;
}
function parseStamp(v) {
  if (typeof v !== "string") return null;
  const m = /^(\d{15})\.(\d{6})\.([A-Za-z0-9_-]{1,32})$/.exec(v);
  return m ? { t: Number(m[1]), c: Number(m[2]), d: m[3] } : null;
}
var authorOf = (v) => parseStamp(v)?.d ?? "";
function tick(clk, now) {
  return now > clk.t ? { t: now, c: 0 } : { t: clk.t, c: clk.c + 1 };
}
function observe(clk, remoteV, now) {
  const r = parseStamp(remoteV);
  if (!r) return clk;
  const t = Math.max(clk.t, r.t, now);
  if (t === clk.t && t === r.t) return { t, c: Math.max(clk.c, r.c) + 1 };
  if (t === clk.t) return { t, c: clk.c + 1 };
  if (t === r.t) return { t, c: r.c + 1 };
  return { t, c: 0 };
}
var MAX_FUTURE_MS = 24 * 3600 * 1e3;
function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
var newDeviceId = () => randomHex(6);

// src/core/normalize.ts
var PALETTE_IDS = ["esmeralda", "azul", "violeta", "rosa", "coral", "naranja", "mostaza", "oliva", "turquesa", "pizarra"];
var DEFAULT_CATEGORIES = [
  { id: "comida", name: "Comida", color: "esmeralda", v: SEED_V },
  { id: "transporte", name: "Transporte", color: "azul", v: SEED_V },
  { id: "hogar", name: "Hogar", color: "mostaza", v: SEED_V },
  { id: "salud", name: "Salud", color: "rosa", v: SEED_V },
  { id: "ocio", name: "Ocio", color: "violeta", v: SEED_V },
  { id: OTHER_CATEGORY_ID, name: "Otros", color: "pizarra", v: SEED_V }
];
function defaultData(now = Date.now(), deviceName = "Dispositivo") {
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
    prefs: { theme: "system", reduceMotion: false },
    link: null
  };
}
var isNum = (n) => typeof n === "number" && Number.isFinite(n);
var isStr = (s) => typeof s === "string";
var isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
function validateBudget(d) {
  if (!isObj(d)) return null;
  if (isNum(d.total) && d.total > 0 && d.total < 1e12 && isValidKey(d.start) && isValidKey(d.end) && d.end >= d.start) {
    return { total: d.total, start: d.start, end: d.end };
  }
  return null;
}
function validateCategory(id, v, d) {
  if (!isObj(d) || !isStr(d.name) || !d.name.trim() || d.name.length > 40) return null;
  const color = PALETTE_IDS.includes(d.color) ? d.color : "pizarra";
  return { id, name: d.name.trim(), color, v };
}
function validateProduct(id, v, d) {
  if (!isObj(d) || !isStr(d.name) || !d.name.trim() || d.name.length > 80 || !isStr(d.categoryId)) return null;
  return {
    id,
    v,
    name: d.name.trim(),
    categoryId: d.categoryId,
    lastAmount: isNum(d.lastAmount) ? d.lastAmount : 0,
    uses: isNum(d.uses) ? d.uses : 0,
    lastUsed: isNum(d.lastUsed) ? d.lastUsed : 0
  };
}
function validateExpense(id, v, d) {
  if (!isObj(d) || !isNum(d.amount) || d.amount <= 0 || d.amount >= 1e12 || !isValidKey(d.day)) return null;
  if (!isStr(d.name) || !d.name.trim() || d.name.length > 80 || !isStr(d.categoryId)) return null;
  return {
    id,
    v,
    day: d.day,
    amount: d.amount,
    name: d.name.trim(),
    categoryId: d.categoryId,
    productId: isStr(d.productId) ? d.productId : null,
    createdAt: isNum(d.createdAt) ? d.createdAt : 0
  };
}
function normalizeLink(l) {
  if (!isObj(l) || !Array.isArray(l.addresses) || !isStr(l.secret) || !isStr(l.serverId) || !isStr(l.epoch)) return null;
  const addresses = l.addresses.filter(isStr).slice(0, 6);
  if (!addresses.length) return null;
  return {
    addresses,
    serverId: l.serverId,
    serverName: isStr(l.serverName) ? l.serverName : "PC",
    epoch: l.epoch,
    secret: l.secret,
    cursor: isNum(l.cursor) && l.cursor >= 0 ? l.cursor : 0,
    watermark: parseStamp(l.watermark) ? l.watermark : "",
    lastSyncAt: isNum(l.lastSyncAt) ? l.lastSyncAt : null,
    lastAttemptAt: isNum(l.lastAttemptAt) ? l.lastAttemptAt : null,
    lastError: isStr(l.lastError) ? l.lastError : null,
    lastPushed: isNum(l.lastPushed) ? l.lastPushed : 0,
    lastPulled: isNum(l.lastPulled) ? l.lastPulled : 0,
    invalid: l.invalid === true ? true : void 0
  };
}
function normalize(raw, now = Date.now(), deviceName = "Dispositivo") {
  const base = defaultData(now, deviceName);
  if (!isObj(raw)) return base;
  const dev = raw.device;
  if (isObj(dev) && isStr(dev.id) && /^[A-Za-z0-9_-]{1,32}$/.test(dev.id) && dev.id !== "seed") {
    const c = isObj(dev.clock) && isNum(dev.clock.t) && isNum(dev.clock.c) ? { t: dev.clock.t, c: dev.clock.c } : { t: now, c: 0 };
    base.device = { id: dev.id, name: isStr(dev.name) && dev.name.trim() ? dev.name.trim() : deviceName, clock: c };
  }
  const migrated = makeStamp({ t: Math.max(now, base.device.clock.t), c: 0 }, base.device.id);
  const ver = (v) => parseStamp(v) ? v : migrated;
  const b = validateBudget(raw.budget);
  if (b) {
    base.budget = b;
    base.budgetV = ver(raw.budgetV);
  }
  if (Array.isArray(raw.categories)) {
    const cats = [];
    for (const c of raw.categories) {
      if (isObj(c) && isStr(c.id)) {
        const ok = validateCategory(c.id, ver(c.v), c);
        if (ok) cats.push(ok);
      }
    }
    if (cats.length) base.categories = cats;
  }
  if (!base.categories.some((c) => c.id === OTHER_CATEGORY_ID)) {
    base.categories.push({ id: OTHER_CATEGORY_ID, name: "Otros", color: "pizarra", v: SEED_V });
  }
  if (Array.isArray(raw.products)) {
    for (const p2 of raw.products) {
      if (isObj(p2) && isStr(p2.id)) {
        const ok = validateProduct(p2.id, ver(p2.v), p2);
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
    for (const [k, v] of Object.entries(raw.tombs)) if (/^(expense|category|product):.+/.test(k) && parseStamp(v)) base.tombs[k] = v;
  }
  if (isValidKey(raw.recapSeenUntil)) base.recapSeenUntil = raw.recapSeenUntil;
  const p = raw.prefs;
  if (isObj(p)) {
    if (p.theme === "light" || p.theme === "dark" || p.theme === "system") base.prefs.theme = p.theme;
    if (typeof p.reduceMotion === "boolean") base.prefs.reduceMotion = p.reduceMotion;
  }
  base.link = normalizeLink(raw.link);
  for (const v of [base.budgetV, ...base.categories.map((c) => c.v), ...base.products.map((x) => x.v), ...base.expenses.map((x) => x.v), ...Object.values(base.tombs)]) {
    const s = parseStamp(v);
    if (s && s.d === base.device.id && (s.t > base.device.clock.t || s.t === base.device.clock.t && s.c >= base.device.clock.c)) {
      base.device.clock = { t: s.t, c: s.c + 1 };
    }
  }
  return base;
}

// src/core/records.ts
var BUDGET_ID = "0";
var keyOf = (k, id) => `${k}:${id}`;
var strip = (r) => {
  const { id: _id, v: _v, ...rest } = r;
  return rest;
};
var toWire = {
  category: (c) => ({ k: "category", id: c.id, v: c.v, d: strip(c) }),
  product: (p) => ({ k: "product", id: p.id, v: p.v, d: strip(p) }),
  expense: (e) => ({ k: "expense", id: e.id, v: e.v, d: strip(e) }),
  budget: (b, v) => ({ k: "budget", id: BUDGET_ID, v, d: b })
};
function allRecords(s) {
  const out = [];
  if (s.budget) out.push(toWire.budget(s.budget, s.budgetV));
  for (const c of s.categories) out.push(toWire.category(c));
  for (const p of s.products) out.push(toWire.product(p));
  for (const e of s.expenses) out.push(toWire.expense(e));
  for (const [key, v] of Object.entries(s.tombs)) {
    const i = key.indexOf(":");
    out.push({ k: key.slice(0, i), id: key.slice(i + 1), v, del: true });
  }
  return out;
}
function applyRecords(s, recs) {
  const cats = new Map(s.categories.map((c) => [c.id, c]));
  const prods = new Map(s.products.map((p) => [p.id, p]));
  const exps = new Map(s.expenses.map((e) => [e.id, e]));
  const tombs = { ...s.tombs };
  let budget = s.budget;
  let budgetV = s.budgetV;
  let applied = 0;
  let rejected = 0;
  let maxV = "";
  for (const r of recs) {
    if (!r || typeof r.id !== "string" || !r.id || r.id.length > 200 || !parseStamp(r.v)) {
      rejected++;
      continue;
    }
    if (r.v > maxV) maxV = r.v;
    if (r.k === "budget") {
      if (r.v <= (budget ? budgetV : "")) continue;
      const b = validateBudget(r.d);
      if (!b) {
        rejected++;
        continue;
      }
      budget = b;
      budgetV = r.v;
      applied++;
      continue;
    }
    const map = r.k === "category" ? cats : r.k === "product" ? prods : r.k === "expense" ? exps : null;
    if (!map) {
      rejected++;
      continue;
    }
    const key = keyOf(r.k, r.id);
    const cur = map.get(r.id)?.v ?? "";
    const tomb = tombs[key] ?? "";
    if (r.v <= (cur > tomb ? cur : tomb)) continue;
    if (r.del) {
      if (r.k === "category" && r.id === OTHER_CATEGORY_ID) {
        rejected++;
        continue;
      }
      map.delete(r.id);
      tombs[key] = r.v;
      applied++;
    } else {
      const clean = r.k === "category" ? validateCategory(r.id, r.v, r.d) : r.k === "product" ? validateProduct(r.id, r.v, r.d) : validateExpense(r.id, r.v, r.d);
      if (!clean) {
        rejected++;
        continue;
      }
      map.set(r.id, clean);
      delete tombs[key];
      applied++;
    }
  }
  if (applied === 0) return { state: s, applied, rejected, maxV };
  return {
    state: {
      ...s,
      budget,
      budgetV,
      categories: [...cats.values()],
      products: [...prods.values()],
      expenses: [...exps.values()],
      tombs
    },
    applied,
    rejected,
    maxV
  };
}

// src/core/reducer.ts
function withClock(s, v) {
  const p = parseStamp(v);
  if (!p) return s;
  const cur = s.device.clock;
  if (p.t > cur.t || p.t === cur.t && p.c >= cur.c) return { ...s, device: { ...s.device, clock: { t: p.t, c: p.c + 1 } } };
  return s;
}
function stableId(prefix, name, taken, fallback) {
  const id = `${prefix}:${productKey(name)}`;
  return taken(id) ? fallback : id;
}
function ensureProduct(s, name, categoryId, amount, v, fallbackId, countUse) {
  const key = productKey(name);
  const found = s.products.find((p) => productKey(p.name) === key);
  const now = Date.now();
  if (found) {
    const changedCat = found.categoryId !== categoryId;
    return {
      productId: found.id,
      products: s.products.map(
        (p) => p.id === found.id ? { ...p, categoryId, lastAmount: amount, uses: p.uses + (countUse ? 1 : 0), lastUsed: countUse ? now : p.lastUsed, v: changedCat ? v : p.v } : p
      )
    };
  }
  const id = stableId("p", name, (x) => s.products.some((p) => p.id === x) || keyOf("product", x) in s.tombs, fallbackId);
  const created = { id, name: name.trim(), categoryId, lastAmount: amount, uses: countUse ? 1 : 0, lastUsed: now, v };
  return { productId: id, products: [...s.products, created] };
}
function dropTomb(tombs, key) {
  if (!(key in tombs)) return tombs;
  const { [key]: _gone, ...rest } = tombs;
  return rest;
}
function reducer(state, a) {
  switch (a.t) {
    case "load":
      return a.data;
    case "setBudget": {
      const next = { ...state, budget: a.budget, budgetV: a.v, recapSeenUntil: state.budget?.start === a.budget.start ? state.recapSeenUntil : null };
      return withClock(next, a.v);
    }
    case "addExpense": {
      const { products, productId } = ensureProduct(state, a.expense.name, a.expense.categoryId, a.expense.amount, a.expense.v, a.fallbackId, true);
      const expense = { ...a.expense, productId };
      return withClock({
        ...state,
        products,
        expenses: [...state.expenses, expense],
        tombs: dropTomb(state.tombs, keyOf("expense", expense.id))
      }, a.expense.v);
    }
    case "updateExpense": {
      const cur = state.expenses.find((e) => e.id === a.id);
      if (!cur) return state;
      const next = { ...cur, ...a.patch, name: (a.patch.name ?? cur.name).trim(), v: a.v };
      const { products, productId } = ensureProduct(state, next.name, next.categoryId, next.amount, a.v, a.fallbackId, false);
      return withClock({
        ...state,
        products,
        expenses: state.expenses.map((e) => e.id === a.id ? { ...next, productId } : e)
      }, a.v);
    }
    case "deleteExpense": {
      if (!state.expenses.some((e) => e.id === a.id)) return state;
      return withClock({
        ...state,
        expenses: state.expenses.filter((e) => e.id !== a.id),
        tombs: { ...state.tombs, [keyOf("expense", a.id)]: a.v }
      }, a.v);
    }
    case "restoreExpense": {
      if (state.expenses.some((e) => e.id === a.expense.id)) return state;
      return withClock({
        ...state,
        expenses: [...state.expenses, a.expense],
        tombs: dropTomb(state.tombs, keyOf("expense", a.expense.id))
      }, a.expense.v);
    }
    case "addCategory":
      return withClock({
        ...state,
        categories: [...state.categories.filter((c) => c.id !== a.category.id), a.category],
        tombs: dropTomb(state.tombs, keyOf("category", a.category.id))
      }, a.category.v);
    case "updateCategory":
      return withClock({
        ...state,
        categories: state.categories.map((c) => c.id === a.id ? { ...c, ...a.patch, v: a.v } : c)
      }, a.v);
    case "deleteCategory": {
      if (a.id === OTHER_CATEGORY_ID || !state.categories.some((c) => c.id === a.id)) return state;
      return withClock({
        ...state,
        categories: state.categories.filter((c) => c.id !== a.id),
        tombs: { ...state.tombs, [keyOf("category", a.id)]: a.v },
        products: state.products.map((p) => p.categoryId === a.id ? { ...p, categoryId: OTHER_CATEGORY_ID, v: a.v } : p),
        expenses: state.expenses.map((e) => e.categoryId === a.id ? { ...e, categoryId: OTHER_CATEGORY_ID, v: a.v } : e)
      }, a.v);
    }
    case "updateProduct": {
      const cur = state.products.find((p) => p.id === a.id);
      if (!cur) return state;
      const name = (a.patch.name ?? cur.name).trim() || cur.name;
      const categoryId = a.patch.categoryId ?? cur.categoryId;
      const oldKey = productKey(cur.name);
      return withClock({
        ...state,
        products: state.products.map((p) => p.id === a.id ? { ...p, name, categoryId, v: a.v } : p),
        // Los gastos se enlazan por nombre: así el cambio llega igual a gastos creados en otro dispositivo.
        expenses: state.expenses.map((e) => productKey(e.name) === oldKey ? { ...e, name, categoryId, v: a.v } : e)
      }, a.v);
    }
    case "deleteProduct": {
      if (!state.products.some((p) => p.id === a.id)) return state;
      return withClock({
        ...state,
        products: state.products.filter((p) => p.id !== a.id),
        tombs: { ...state.tombs, [keyOf("product", a.id)]: a.v }
      }, a.v);
    }
    case "markRecapSeen":
      return state.recapSeenUntil && state.recapSeenUntil >= a.day ? state : { ...state, recapSeenUntil: a.day };
    case "setPrefs":
      return { ...state, prefs: { ...state.prefs, ...a.patch } };
    case "renameDevice":
      return { ...state, device: { ...state.device, name: a.name.trim() || state.device.name } };
    case "resetAll": {
      const fresh = defaultData(a.now, a.deviceName);
      return { ...fresh, device: { ...fresh.device, id: newDeviceId() }, prefs: state.prefs };
    }
    case "setLink":
      return { ...state, link: a.link };
    case "patchLink":
      return state.link ? { ...state, link: { ...state.link, ...a.patch } } : state;
    case "applyRemote": {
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

// src/core/protocol.ts
var PROTO = 1;
var DEFAULT_PORT = 47890;
var PAGE = 400;

// src/core/hub.ts
var DEVICE_ID = /^[A-Za-z0-9_-]{4,32}$/;
var MAX_CHANGES = 5e3;
var NONCE_TTL = 15 * 60 * 1e3;
var HubCore = class {
  state;
  meta;
  pairing = null;
  keys = /* @__PURE__ */ new Map();
  nonces = /* @__PURE__ */ new Map();
  failures = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  now;
  opts;
  constructor(persisted, opts) {
    this.opts = opts;
    this.now = opts.now ?? Date.now;
    if (persisted && persisted.v === 1 && persisted.meta && persisted.app) {
      this.state = persisted.app;
      this.meta = persisted.meta;
    } else {
      this.state = defaultData(this.now(), opts.serverName);
      this.meta = { serverId: randomHex(8), epoch: randomHex(8), seq: 0, index: {}, devices: {}, log: [] };
      this.reindex();
      this.persist();
    }
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    for (const l of this.listeners) {
      try {
        l();
      } catch {
      }
    }
  }
  persist() {
    this.opts.save({ v: 1, meta: this.meta, app: this.state });
  }
  /** Asigna un número de secuencia nuevo a cada registro cuya versión cambió desde la última vez. */
  reindex() {
    for (const r of allRecords(this.state)) {
      const key = keyOf(r.k, r.id);
      const cur = this.meta.index[key];
      if (!cur || cur.v !== r.v) this.meta.index[key] = { v: r.v, seq: ++this.meta.seq };
    }
  }
  /** Acción local del propio PC (su interfaz). */
  dispatch(action) {
    const next = reducer(this.state, action);
    if (next === this.state) return this.state;
    this.state = next;
    this.reindex();
    this.persist();
    this.emit();
    return this.state;
  }
  // ───────── Vinculación ─────────
  startPairing(ttlMs = 10 * 60 * 1e3) {
    this.pairing = { code: generateCode(), expiresAt: this.now() + ttlMs, attempts: 0 };
    this.emit();
    return { code: this.pairing.code, expiresAt: this.pairing.expiresAt };
  }
  cancelPairing() {
    if (this.pairing) {
      this.pairing = null;
      this.emit();
    }
  }
  currentPairing() {
    if (this.pairing && this.pairing.expiresAt <= this.now()) this.pairing = null;
    return this.pairing ? { code: this.pairing.code, expiresAt: this.pairing.expiresAt } : null;
  }
  hello() {
    return { app: "cuota-hub", proto: PROTO, serverId: this.meta.serverId, name: this.opts.serverName, pairing: !!this.currentPairing(), time: this.now() };
  }
  /** Límite de intentos fallidos por IP, para que adivinar claves a ciegas por la red no sea práctico. */
  tooManyFailures(ip) {
    const f = this.failures.get(ip);
    return !!f && f.resetAt > this.now() && f.n >= 30;
  }
  noteFailure(ip) {
    const t = this.now();
    const f = this.failures.get(ip);
    if (!f || f.resetAt <= t) this.failures.set(ip, { n: 1, resetAt: t + 6e4 });
    else f.n++;
    if (this.failures.size > 500) {
      for (const [k, v] of this.failures) if (v.resetAt <= t) this.failures.delete(k);
    }
  }
  async handlePair(deviceId, ct, ip) {
    if (this.tooManyFailures(ip)) return { status: 429, body: { error: "rate-limit" } };
    const p = this.currentPairing();
    if (!p) return { status: 409, body: { error: "not-pairing" } };
    if (typeof deviceId !== "string" || !DEVICE_ID.test(deviceId) || typeof ct !== "string" || ct.length > 4e3) {
      return { status: 400, body: { error: "bad-request" } };
    }
    let req;
    try {
      req = await open(await pairKey(p.code), ct, aadPair());
    } catch {
      this.noteFailure(ip);
      if (this.pairing && ++this.pairing.attempts >= 5) this.pairing = null;
      this.emit();
      return { status: 403, body: { error: "bad-code" } };
    }
    if (!this.pairing || this.pairing.code !== p.code) return { status: 409, body: { error: "not-pairing" } };
    if (req.deviceId !== deviceId || !DEVICE_ID.test(req.deviceId)) return { status: 400, body: { error: "bad-request" } };
    const secret = b64(randomBytes(32));
    const prev = this.meta.devices[deviceId];
    this.meta.devices[deviceId] = {
      id: deviceId,
      name: String(req.name ?? "Dispositivo").slice(0, 40) || "Dispositivo",
      secret,
      pairedAt: this.now(),
      lastSyncAt: null,
      lastSeenAt: this.now(),
      lastCursor: 0,
      lastPending: 0,
      lastPushed: 0,
      lastPulled: 0,
      lastIp: ip,
      appVersion: String(req.appVersion ?? "").slice(0, 20),
      clockDriftMs: null,
      syncCount: 0,
      lastError: null
    };
    if (prev) this.keys.delete(deviceId);
    this.pairing = null;
    this.persist();
    this.emit();
    const res = { serverId: this.meta.serverId, serverName: this.opts.serverName, epoch: this.meta.epoch, secret };
    return { status: 200, body: { ct: await seal(await pairKey(p.code), res, aadPairRes(deviceId)) } };
  }
  // ───────── Sincronización ─────────
  keyFor(dev) {
    let k = this.keys.get(dev.id);
    if (!k) {
      k = deviceKey(dev.secret);
      this.keys.set(dev.id, k);
    }
    return k;
  }
  seenNonce(deviceId, nonce) {
    const t = this.now();
    let m = this.nonces.get(deviceId);
    if (!m) {
      m = /* @__PURE__ */ new Map();
      this.nonces.set(deviceId, m);
    }
    if (m.size > 200) {
      for (const [n, exp] of m) if (exp <= t) m.delete(n);
    }
    if (m.has(nonce)) return true;
    m.set(nonce, t + NONCE_TTL);
    return false;
  }
  async handleSync(deviceId, ct, ip) {
    if (this.tooManyFailures(ip)) return { status: 429, body: { error: "rate-limit" } };
    if (typeof deviceId !== "string" || typeof ct !== "string" || ct.length > 12e6) return { status: 400, body: { error: "bad-request" } };
    const dev = this.meta.devices[deviceId];
    if (!dev) {
      this.noteFailure(ip);
      return { status: 401, body: { error: "unknown-device" } };
    }
    const key = await this.keyFor(dev);
    let req;
    try {
      req = await open(key, ct, aadSync(deviceId));
    } catch {
      this.noteFailure(ip);
      return { status: 401, body: { error: "bad-auth" } };
    }
    if (this.meta.devices[deviceId]?.secret !== dev.secret) return { status: 401, body: { error: "unknown-device" } };
    const t0 = this.now();
    if (typeof req.nonce !== "string" || req.nonce.length < 8 || req.nonce.length > 64 || typeof req.since !== "number" || !Number.isFinite(req.since) || req.since < 0 || typeof req.epoch !== "string" || !Array.isArray(req.changes) || req.changes.length > MAX_CHANGES) return { status: 400, body: { error: "bad-request" } };
    if (this.seenNonce(deviceId, req.nonce)) return { status: 409, body: { error: "replay" } };
    const drift = typeof req.clientTime === "number" ? req.clientTime - t0 : null;
    if (drift !== null && Math.abs(drift) > MAX_FUTURE_MS) {
      this.recordSync(dev, { ok: false, pushed: 0, pulled: 0, ms: 0, error: "Reloj del dispositivo muy desajustado", ip, req, drift });
      return { status: 422, body: { error: "clock" } };
    }
    let res;
    if (req.epoch !== this.meta.epoch || req.since > this.meta.seq) {
      res = { serverId: this.meta.serverId, epoch: this.meta.epoch, epochMismatch: true, records: [], cursor: 0, hasMore: false, seq: this.meta.seq, serverTime: t0, accepted: 0, rejected: 0 };
    } else {
      const limit = Math.max(1, Math.min(PAGE, Math.floor(Number(req.limit) || PAGE)));
      const okRecs = [];
      let rejected = 0;
      for (const r of req.changes) {
        const s = r && parseStamp(r.v);
        if (!s || s.t > t0 + MAX_FUTURE_MS) rejected++;
        else okRecs.push(r);
      }
      const before = this.meta.seq;
      this.state = reducer(this.state, { t: "applyRemote", records: okRecs, now: t0 });
      this.reindex();
      const accepted = this.meta.seq - before;
      const recMap = /* @__PURE__ */ new Map();
      for (const r of allRecords(this.state)) recMap.set(keyOf(r.k, r.id), r);
      const due = Object.entries(this.meta.index).filter(([, e]) => e.seq > req.since && authorOf(e.v) !== deviceId).sort((a, b) => a[1].seq - b[1].seq);
      const page = due.slice(0, limit);
      const hasMore = due.length > page.length;
      const records = page.map(([k]) => recMap.get(k)).filter((r) => !!r);
      const cursor = hasMore ? page[page.length - 1][1].seq : this.meta.seq;
      res = { serverId: this.meta.serverId, epoch: this.meta.epoch, records, cursor, hasMore, seq: this.meta.seq, serverTime: t0, accepted, rejected };
      this.recordSync(dev, { ok: true, pushed: req.changes.length, pulled: records.length, ms: this.now() - t0, ip, req, drift, cursor });
    }
    this.persist();
    this.emit();
    return { status: 200, body: { ct: await seal(key, res, aadSyncRes(deviceId, req.nonce)) } };
  }
  recordSync(dev, r) {
    const t = this.now();
    const live = this.meta.devices[dev.id];
    if (!live) return;
    live.lastSeenAt = t;
    live.lastIp = r.ip;
    live.name = typeof r.req.name === "string" && r.req.name.trim() ? r.req.name.trim().slice(0, 40) : live.name;
    live.appVersion = String(r.req.appVersion ?? "").slice(0, 20);
    live.clockDriftMs = r.drift;
    const sentNow = r.ok && Array.isArray(r.req.changes) ? r.req.changes.length : 0;
    live.lastPending = Number.isFinite(r.req.pending) ? Math.max(0, Math.floor(r.req.pending) - sentNow) : 0;
    if (r.ok) {
      live.lastSyncAt = t;
      live.lastCursor = r.cursor ?? live.lastCursor;
      live.lastPushed = r.pushed;
      live.lastPulled = r.pulled;
      live.syncCount++;
      live.lastError = null;
    } else {
      live.lastError = r.error ?? "Error";
    }
    this.meta.log.push({ t, deviceId: dev.id, name: live.name, ok: r.ok, pushed: r.pushed, pulled: r.pulled, ms: r.ms, error: r.error });
    if (this.meta.log.length > 120) this.meta.log.splice(0, this.meta.log.length - 120);
  }
  // ───────── Administración ─────────
  status() {
    const devices = Object.values(this.meta.devices).map((d) => {
      const behind = Object.values(this.meta.index).filter((e) => e.seq > d.lastCursor && authorOf(e.v) !== d.id).length;
      const state = d.lastSyncAt === null ? "never" : behind > 0 ? "behind" : d.lastPending > 0 ? "pending" : "synced";
      return { ...d, secret: "", behind, state };
    });
    devices.sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0));
    return {
      serverId: this.meta.serverId,
      epoch: this.meta.epoch,
      seq: this.meta.seq,
      serverName: this.opts.serverName,
      devices,
      pairing: this.currentPairing(),
      log: [...this.meta.log].reverse()
    };
  }
  renameDevice(id, name) {
    const d = this.meta.devices[id];
    if (!d || !name.trim()) return;
    d.name = name.trim().slice(0, 40);
    this.persist();
    this.emit();
  }
  /** Desvincula: el dispositivo conserva sus datos, pero el PC deja de aceptarlo. */
  revokeDevice(id) {
    if (!this.meta.devices[id]) return;
    delete this.meta.devices[id];
    this.keys.delete(id);
    this.nonces.delete(id);
    this.persist();
    this.emit();
  }
  /** Borra todos los datos del PC y desvincula a todos (nueva "historia": nadie reenvía datos viejos por error). */
  resetAll() {
    const fresh = defaultData(this.now(), this.opts.serverName);
    this.state = { ...fresh, prefs: this.state.prefs };
    this.meta = { serverId: this.meta.serverId, epoch: randomHex(8), seq: 0, index: {}, devices: {}, log: [] };
    this.keys.clear();
    this.nonces.clear();
    this.pairing = null;
    this.reindex();
    this.persist();
    this.emit();
  }
};

// src/core/http.ts
var import_node_http = require("node:http");
var MAX_BODY = 12 * 1024 * 1024;
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("too-large"), { code: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
function send(res, status, body, cors) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
    "cache-control": "no-store",
    ...cors ? { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST,OPTIONS" } : {}
  });
  res.end(text);
}
var HubServer = class {
  server = null;
  listening = false;
  lastError = null;
  hub;
  opts;
  constructor(hub2, opts) {
    this.hub = hub2;
    this.opts = opts;
  }
  start() {
    if (this.server) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const server2 = (0, import_node_http.createServer)((req, res) => {
        void this.handle(req, res);
      });
      server2.headersTimeout = 1e4;
      server2.requestTimeout = 3e4;
      server2.keepAliveTimeout = 5e3;
      server2.maxHeadersCount = 40;
      server2.once("error", (e) => {
        this.server = null;
        this.listening = false;
        this.lastError = e.code === "EADDRINUSE" ? `El puerto ${this.opts.port} ya est\xE1 en uso por otro programa.` : e.code === "EACCES" ? `No hay permiso para usar el puerto ${this.opts.port}.` : e.message;
        reject(new Error(this.lastError));
      });
      server2.listen(this.opts.port, this.opts.host, () => {
        this.server = server2;
        this.listening = true;
        this.lastError = null;
        server2.on("error", (e) => {
          this.lastError = e.message;
        });
        resolve();
      });
    });
  }
  stop() {
    const s = this.server;
    this.server = null;
    this.listening = false;
    if (!s) return Promise.resolve();
    return new Promise((resolve) => {
      s.close(() => resolve());
      s.closeAllConnections?.();
    });
  }
  get port() {
    const a = this.server?.address();
    return a && typeof a === "object" ? a.port : this.opts.port;
  }
  async handle(req, res) {
    const cors = !!this.opts.devCors;
    try {
      const url = (req.url ?? "").split("?")[0];
      const ip = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
      if (req.method === "OPTIONS" && cors) return send(res, 204, {}, cors);
      if (req.method === "GET" && url === "/v1/hello") return send(res, 200, this.hub.hello(), cors);
      if (req.method === "POST" && (url === "/v1/pair" || url === "/v1/sync")) {
        let json;
        try {
          json = JSON.parse(await readBody(req));
        } catch (e) {
          return send(res, e.code === 413 ? 413 : 400, { error: "bad-request" }, cors);
        }
        const out = url === "/v1/pair" ? await this.hub.handlePair(json.d, json.ct, ip) : await this.hub.handleSync(json.d, json.ct, ip);
        return send(res, out.status, out.body, cors);
      }
      return send(res, 404, { error: "not-found" }, cors);
    } catch {
      if (!res.headersSent) send(res, 500, { error: "internal" }, cors);
      else res.end();
    }
  }
};

// desktop/network.ts
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var VIRTUAL = /vmware|virtualbox|vethernet|hyper-v|wsl|docker|loopback|vbox|npcap|teredo|isatap/i;
function classify(name) {
  if (/bluetooth|\bpan\b/i.test(name)) return "bluetooth";
  if (/rndis|remote ndis|android|usb|tether/i.test(name)) return "usb";
  if (/wi-?fi|wlan|wireless|inal[aá]mbric/i.test(name)) return "wifi";
  if (/ethernet|^eth|^en\d|lan/i.test(name)) return "ethernet";
  return "other";
}
var ORDER = ["wifi", "ethernet", "usb", "bluetooth", "other"];
function listAddresses(scope) {
  if (scope === "local") return [{ name: "Solo este equipo", address: "localhost", kind: "other" }];
  const out = [];
  for (const [name, list] of Object.entries(import_node_os.default.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal || a.address.startsWith("169.254.")) continue;
      out.push({ name, address: a.address, kind: classify(name) });
    }
  }
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
var adbCache;
function findAdb() {
  if (adbCache !== void 0) return adbCache;
  const exe = process.platform === "win32" ? "adb.exe" : "adb";
  const roots = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && import_node_path.default.join(process.env.LOCALAPPDATA, "Android", "Sdk")];
  for (const r of roots) {
    if (!r) continue;
    const p = import_node_path.default.join(r, "platform-tools", exe);
    if ((0, import_node_fs.existsSync)(p)) return adbCache = p;
  }
  try {
    const found = (0, import_node_child_process.execFileSync)(process.platform === "win32" ? "where" : "which", ["adb"], { encoding: "utf8", timeout: 3e3 }).split(/\r?\n/)[0].trim();
    if (found && (0, import_node_fs.existsSync)(found)) return adbCache = found;
  } catch {
  }
  return adbCache = null;
}
var run = (file, args) => new Promise((resolve) => {
  (0, import_node_child_process.execFile)(file, args, { timeout: 1e4, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}${stderr}`.trim() }));
});
async function adbReverse(port) {
  const adb = findAdb();
  if (!adb) return { ok: false, message: "No se encontr\xF3 adb. Instala las herramientas de Android o usa la conexi\xF3n por USB (anclaje) del tel\xE9fono." };
  const devices = await run(adb, ["devices"]);
  const ready = devices.out.split(/\r?\n/).slice(1).filter((l) => /\tdevice$/.test(l.trim()) || /\sdevice$/.test(l.trim()));
  if (ready.length === 0) {
    const unauthorized = /unauthorized/.test(devices.out);
    return { ok: false, message: unauthorized ? "El tel\xE9fono pide permiso: acepta \xABPermitir depuraci\xF3n USB\xBB en su pantalla." : "No hay ning\xFAn tel\xE9fono conectado por cable con la depuraci\xF3n USB activada." };
  }
  const r = await run(adb, ["reverse", `tcp:${port}`, `tcp:${port}`]);
  return r.ok ? { ok: true, message: `Cable listo. En el tel\xE9fono usa la direcci\xF3n localhost:${port}.` } : { ok: false, message: `No se pudo preparar el cable: ${r.out || "error desconocido"}` };
}

// desktop/main.ts
var dataDir = () => import_electron.app.getPath("userData");
var hubFile = () => import_node_path2.default.join(dataDir(), "cuota-pc.json");
var settingsFile = () => import_node_path2.default.join(dataDir(), "settings.json");
function writeAtomic(file, text) {
  const tmp = `${file}.tmp`;
  const bak = `${file}.bak`;
  (0, import_node_fs2.writeFileSync)(tmp, text, "utf8");
  if ((0, import_node_fs2.existsSync)(file)) {
    try {
      (0, import_node_fs2.copyFileSync)(file, bak);
    } catch {
    }
  }
  (0, import_node_fs2.renameSync)(tmp, file);
}
function readJson(file) {
  for (const f of [file, `${file}.bak`]) {
    try {
      return JSON.parse((0, import_node_fs2.readFileSync)(f, "utf8"));
    } catch {
    }
  }
  return null;
}
var DEFAULTS = { port: DEFAULT_PORT, scope: "lan", enabled: true, autostart: false, closeToTray: true };
function loadSettings() {
  const raw = readJson(settingsFile()) ?? {};
  const port = Number.isInteger(raw.port) && raw.port >= 1024 && raw.port <= 65535 ? raw.port : DEFAULTS.port;
  return {
    port,
    scope: raw.scope === "local" ? "local" : "lan",
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULTS.enabled,
    autostart: typeof raw.autostart === "boolean" ? raw.autostart : DEFAULTS.autostart,
    closeToTray: typeof raw.closeToTray === "boolean" ? raw.closeToTray : DEFAULTS.closeToTray
  };
}
var settings = DEFAULTS;
var hub;
var server = null;
var win = null;
var tray = null;
var quitting = false;
var ack = 0;
var statusTimer = null;
var startHidden = process.argv.includes("--hidden");
var ALLOWED_ACTIONS = /* @__PURE__ */ new Set([
  "setBudget",
  "addExpense",
  "updateExpense",
  "deleteExpense",
  "restoreExpense",
  "addCategory",
  "updateCategory",
  "deleteCategory",
  "updateProduct",
  "deleteProduct",
  "markRecapSeen",
  "setPrefs",
  "renameDevice"
]);
var CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join("; ");
import_electron.protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
async function restartServer() {
  const old = server;
  server = null;
  if (old) await old.stop();
  if (!settings.enabled) return;
  const s = new HubServer(hub, {
    host: settings.scope === "lan" ? "0.0.0.0" : "127.0.0.1",
    port: settings.port,
    devCors: process.env.CUOTA_DEV_CORS === "1"
    // solo para probar la interfaz del teléfono desde un navegador
  });
  server = s;
  try {
    await s.start();
  } catch {
  }
}
function buildStatus() {
  const metrics = import_electron.app.getAppMetrics();
  const kb = metrics.reduce((n, m) => n + (m.memory?.workingSetSize ?? 0), 0);
  return {
    settings,
    server: { listening: !!server?.listening, port: server?.listening ? server.port : settings.port, error: server?.lastError ?? null },
    addresses: listAddresses(settings.scope),
    hub: hub.status(),
    version: import_electron.app.getVersion(),
    dataDir: dataDir(),
    computerName: import_node_os2.default.hostname(),
    adbAvailable: !!findAdb(),
    memoryMb: Math.round(kb / 1024)
  };
}
function broadcastState() {
  for (const w of import_electron.BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send("state:changed", hub.state, ack);
}
function broadcastStatus() {
  if (statusTimer) return;
  statusTimer = setTimeout(() => {
    statusTimer = null;
    const s = buildStatus();
    for (const w of import_electron.BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send("admin:status", s);
    updateTray();
  }, 120);
}
async function applySettings(patch) {
  const prev = settings;
  const next = { ...settings };
  if (typeof patch.port === "number" && Number.isInteger(patch.port) && patch.port >= 1024 && patch.port <= 65535) next.port = patch.port;
  if (patch.scope === "lan" || patch.scope === "local") next.scope = patch.scope;
  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  if (typeof patch.autostart === "boolean") next.autostart = patch.autostart;
  if (typeof patch.closeToTray === "boolean") next.closeToTray = patch.closeToTray;
  settings = next;
  try {
    writeAtomic(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (e) {
    console.error("no se pudo guardar ajustes", e);
  }
  if (next.autostart !== prev.autostart) import_electron.app.setLoginItemSettings({ openAtLogin: next.autostart, args: ["--hidden"] });
  if (next.port !== prev.port || next.scope !== prev.scope || next.enabled !== prev.enabled) await restartServer();
  updateTray();
  const s = buildStatus();
  broadcastStatus();
  return s;
}
function assetPath(name) {
  return import_node_path2.default.join(import_electron.app.getAppPath(), "assets", name);
}
function showWindow() {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  win = new import_electron.BrowserWindow({
    width: 1100,
    height: 820,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: "Cuota",
    backgroundColor: "#F6F2EA",
    autoHideMenuBar: true,
    icon: assetPath("icon.png"),
    webPreferences: {
      preload: import_node_path2.default.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.once("ready-to-show", () => win?.show());
  win.on("closed", () => {
    win = null;
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  void win.loadURL("app://cuota/index.html");
}
function updateTray() {
  if (!tray) return;
  const listening = !!server?.listening;
  tray.setToolTip(listening ? `Cuota: sincronizaci\xF3n activa en el puerto ${server.port}` : settings.enabled ? "Cuota: no se pudo abrir el puerto" : "Cuota: sincronizaci\xF3n apagada");
  tray.setContextMenu(import_electron.Menu.buildFromTemplate([
    { label: "Abrir Cuota", click: showWindow },
    { type: "separator" },
    { label: listening ? `Puerto ${server.port}: escuchando` : settings.enabled ? "Puerto: con error" : "Puerto: apagado", enabled: false },
    { label: settings.enabled ? "Apagar el puerto (ahorrar recursos)" : "Encender el puerto", click: () => {
      void applySettings({ enabled: !settings.enabled });
    } },
    { type: "separator" },
    { label: "Salir de Cuota", click: () => import_electron.app.quit() }
  ]));
}
function createTray() {
  const img = import_electron.nativeImage.createFromPath(assetPath("tray.png"));
  tray = new import_electron.Tray(img.isEmpty() ? import_electron.nativeImage.createEmpty() : img);
  tray.on("click", showWindow);
  updateTray();
}
function registerIpc() {
  import_electron.ipcMain.handle("state:get", () => ({ state: hub.state, ack }));
  import_electron.ipcMain.on("state:apply", (_e, a) => {
    if (a && typeof a === "object" && typeof a.t === "string" && ALLOWED_ACTIONS.has(a.t)) hub.dispatch(a);
    ack += 1;
    broadcastState();
  });
  import_electron.ipcMain.handle("admin:status", () => buildStatus());
  import_electron.ipcMain.handle("admin:settings", (_e, patch) => applySettings(patch ?? {}));
  import_electron.ipcMain.handle("admin:pair-start", () => {
    hub.startPairing();
    return buildStatus();
  });
  import_electron.ipcMain.handle("admin:pair-cancel", () => {
    hub.cancelPairing();
    return buildStatus();
  });
  import_electron.ipcMain.handle("admin:rename", (_e, id, name) => {
    hub.renameDevice(String(id), String(name));
    return buildStatus();
  });
  import_electron.ipcMain.handle("admin:revoke", (_e, id) => {
    hub.revokeDevice(String(id));
    return buildStatus();
  });
  import_electron.ipcMain.handle("admin:reset", () => {
    hub.resetAll();
    broadcastState();
    return buildStatus();
  });
  import_electron.ipcMain.handle("admin:adb", () => server?.listening ? adbReverse(server.port) : { ok: false, message: "Enciende el puerto de sincronizaci\xF3n primero." });
  import_electron.ipcMain.handle("admin:open-data", async () => {
    await import_electron.shell.openPath(dataDir());
  });
  import_electron.ipcMain.on("admin:copy", (_e, text) => import_electron.clipboard.writeText(String(text).slice(0, 500)));
  import_electron.ipcMain.on("admin:quit", () => import_electron.app.quit());
  import_electron.ipcMain.handle("admin:export", async (_e, kind) => {
    const day = todayKey();
    const specs = {
      json: { name: `cuota-copia-${day}.json`, label: "Copia completa (JSON)", ext: "json", data: () => exportJson(hub.state, import_electron.app.getVersion()) },
      "csv-expenses": { name: `cuota-gastos-${day}.csv`, label: "Gastos (CSV)", ext: "csv", data: () => exportExpensesCsv(hub.state) },
      "csv-days": { name: `cuota-resumen-diario-${day}.csv`, label: "Resumen por d\xEDa (CSV)", ext: "csv", data: () => exportDaysCsv(hub.state, day) }
    };
    const spec = specs[kind];
    if (!spec) return { ok: false, error: "Tipo de exportaci\xF3n desconocido." };
    const opts = { defaultPath: import_node_path2.default.join(import_electron.app.getPath("documents"), spec.name), filters: [{ name: spec.label, extensions: [spec.ext] }] };
    const parent = win && !win.isDestroyed() ? win : void 0;
    const r = parent ? await import_electron.dialog.showSaveDialog(parent, opts) : await import_electron.dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return { ok: false };
    try {
      (0, import_node_fs2.writeFileSync)(r.filePath, spec.data(), "utf8");
      return { ok: true, path: r.filePath };
    } catch (e) {
      return { ok: false, error: `No se pudo guardar el archivo: ${e instanceof Error ? e.message : "error desconocido"}` };
    }
  });
}
if (!import_electron.app.requestSingleInstanceLock()) {
  import_electron.app.quit();
} else {
  import_electron.app.on("second-instance", () => showWindow());
  import_electron.app.disableHardwareAcceleration();
  void import_electron.app.whenReady().then(async () => {
    (0, import_node_fs2.mkdirSync)(dataDir(), { recursive: true });
    settings = loadSettings();
    const root = import_node_path2.default.join(import_electron.app.getAppPath(), "dist");
    import_electron.protocol.handle("app", async (req) => {
      const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, "") || "index.html";
      const file = import_node_path2.default.normalize(import_node_path2.default.join(root, rel));
      if (!file.startsWith(root)) return new Response("No encontrado", { status: 404 });
      const r = await import_electron.net.fetch((0, import_node_url.pathToFileURL)(file).toString());
      const headers = new Headers(r.headers);
      headers.set("Content-Security-Policy", CSP);
      return new Response(r.body, { status: r.status, headers });
    });
    const persisted = readJson(hubFile());
    const name = import_node_os2.default.hostname();
    if (persisted?.app) persisted.app = normalize(persisted.app, Date.now(), name);
    hub = new HubCore(persisted, {
      serverName: name,
      appVersion: import_electron.app.getVersion(),
      save: (p) => {
        try {
          writeAtomic(hubFile(), JSON.stringify(p));
        } catch (e) {
          console.error("no se pudo guardar", e);
        }
      }
    });
    hub.onChange(() => {
      broadcastState();
      broadcastStatus();
    });
    registerIpc();
    createTray();
    await restartServer();
    updateTray();
    if (!startHidden) showWindow();
  });
  import_electron.app.on("window-all-closed", () => {
    if (!settings.closeToTray) import_electron.app.quit();
  });
  import_electron.app.on("before-quit", () => {
    quitting = true;
    void server?.stop();
  });
  import_electron.app.on("activate", () => {
    if (!quitting) showWindow();
  });
}
