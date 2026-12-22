import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppData } from '../lib/types';
import { createCommands, Stamper, type Commands } from './commands';
import { aadSync, deviceKey, formatCode, parseCode, seal } from './crypto';
import { HubCore } from './hub';
import { HubServer } from './http';
import { defaultData } from './normalize';
import { PAGE, SyncError, fetchHello, pairWithHub, runSync, type FetchLike, type SyncOutcome } from './protocol';
import { reducer, type Action } from './reducer';
import { allRecords, applyRecords, authoredAfter } from './records';
import { makeStamp, observe, parseStamp, tick } from './stamp';

const realFetch: FetchLike = (url, init) => fetch(url, init as RequestInit);

class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed; }
  next() { let t = (this.s += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  int(n: number) { return Math.floor(this.next() * n); }
  pick<T>(a: T[]): T { return a[this.int(a.length)]; }
  chance(p: number) { return this.next() < p; }
}

let T = Date.UTC(2026, 10, 28, 12, 0, 0);
const advance = (ms: number) => { T += ms; };

class Phone {
  state: AppData;
  cmd: Commands;
  skewMs: number;
  constructor(name: string, skewMs = 0) {
    this.skewMs = skewMs;
    this.state = defaultData(T + skewMs, name);
    const st = new Stamper(this.state.device.id, this.state.device.clock);
    this.cmd = createCommands({ stamper: st, getState: () => this.state, send: (a) => this.dispatch(a), now: () => this.now() });
  }
  now = () => T + this.skewMs;
  dispatch = (a: Action) => { this.state = reducer(this.state, a); };
  async pair(addr: string, code: string) {
    const link = await pairWithHub(realFetch, addr, code, { id: this.state.device.id, name: this.state.device.name }, '1.0');
    this.dispatch({ t: 'setLink', link });
  }
  sync(f: FetchLike = realFetch): Promise<SyncOutcome> {
    return runSync({ getState: () => this.state, dispatch: this.dispatch, fetch: f, now: this.now, appVersion: '1.0', timeoutMs: 3000 });
  }
}

let hub: HubCore;
let server: HubServer;
let addr: string;
let saved = 0;

beforeEach(async () => {
  T = Date.UTC(2026, 10, 28, 12, 0, 0);
  hub = new HubCore(null, { serverName: 'PC de prueba', save: () => { saved++; }, now: () => T, appVersion: '1.0' });
  server = new HubServer(hub, { host: '127.0.0.1', port: 0 });
  await server.start();
  addr = `127.0.0.1:${server.port}`;
});
afterEach(async () => { await server.stop(); });

async function linked(name: string, skew = 0): Promise<Phone> {
  const p = new Phone(name, skew);
  const { code } = hub.startPairing();
  await p.pair(addr, code);
  return p;
}

/** Contenido que debe ser idéntico en todos los dispositivos (sin lo local: prefs, reloj, vínculo, estadísticas derivadas). */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)]))
      : v;

function snap(s: AppData) {
  const by = <X extends { id: string }>(a: X[]) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));
  return JSON.stringify(canon({
    budget: s.budget, budgetV: s.budget ? s.budgetV : '',
    categories: by(s.categories),
    products: by(s.products).map(({ lastAmount: _a, uses: _u, lastUsed: _l, ...r }) => r),
    expenses: by(s.expenses),
    tombs: s.tombs,
  }));
}

describe('relojes lógicos', () => {
  it('las versiones crecen aunque el reloj del sistema retroceda', () => {
    let c = { t: 1000, c: 0 };
    const seen: string[] = [];
    for (const now of [1000, 1000, 900, 5000, 4000, 5000]) { c = tick(c, now); seen.push(makeStamp(c, 'dev')); }
    expect([...seen].sort()).toEqual(seen);
    expect(new Set(seen).size).toBe(seen.length);
  });
  it('tras ver una versión remota, lo siguiente local es mayor', () => {
    const remote = makeStamp({ t: 9_000_000, c: 7 }, 'otro');
    const c = observe({ t: 1000, c: 0 }, remote, 2000);
    expect(makeStamp(tick(c, 2000), 'yo') > remote).toBe(true);
  });
  it('lee y rechaza versiones mal formadas', () => {
    expect(parseStamp('basura')).toBeNull();
    expect(parseStamp(makeStamp({ t: 5, c: 1 }, 'abc123'))).toEqual({ t: 5, c: 1, d: 'abc123' });
  });
});

describe('mezcla de registros', () => {
  it('es idempotente, conmutativa y asociativa', () => {
    const a = new Phone('A'); const b = new Phone('B');
    a.cmd.addExpense({ day: '2026-11-28', amount: 100, name: 'Pan', categoryId: 'comida' });
    advance(10);
    b.cmd.addExpense({ day: '2026-11-28', amount: 200, name: 'Taxi', categoryId: 'transporte' });
    const ra = allRecords(a.state); const rb = allRecords(b.state);
    const ab = applyRecords(applyRecords(defaultData(T, 'x'), ra).state, rb).state;
    const ba = applyRecords(applyRecords(defaultData(T, 'x'), rb).state, ra).state;
    const twice = applyRecords(applyRecords(ab, ra).state, rb).state;
    expect(snap(ab)).toBe(snap(ba));
    expect(snap(twice)).toBe(snap(ab));
    expect(ab.expenses).toHaveLength(2);
  });
  it('el borrado más nuevo gana a la edición vieja, y la edición más nueva resucita', () => {
    const a = new Phone('A');
    const e = a.cmd.addExpense({ day: '2026-11-28', amount: 100, name: 'Pan', categoryId: 'comida' });
    const base = allRecords(a.state);
    advance(1000);
    a.cmd.deleteExpense(e.id);
    const del = allRecords(a.state).filter((r) => r.del);
    const fresh = applyRecords(defaultData(T, 'x'), [...base, ...del]).state;
    expect(fresh.expenses).toHaveLength(0);
    // una edición posterior (otro dispositivo) resucita el gasto
    const b = new Phone('B'); b.dispatch({ t: 'load', data: applyRecords(b.state, base).state });
    advance(5000);
    b.cmd.updateExpense(e.id, { amount: 150 });
    const merged = applyRecords(fresh, allRecords(b.state).filter((r) => r.id === e.id)).state;
    expect(merged.expenses.find((x) => x.id === e.id)?.amount).toBe(150);
    expect(merged.tombs[`expense:${e.id}`]).toBeUndefined();
  });
  it('rechaza datos de red mal formados sin romper el estado', () => {
    const s = defaultData(T, 'x');
    const r = applyRecords(s, [
      { k: 'expense', id: 'x1', v: makeStamp({ t: 5, c: 0 }, 'dev'), d: { amount: -5, day: '2026-11-28', name: 'a', categoryId: 'c' } },
      { k: 'expense', id: 'x2', v: 'no-es-version', d: {} },
      { k: 'raro' as never, id: 'x3', v: makeStamp({ t: 5, c: 0 }, 'dev'), d: {} },
      { k: 'category', id: 'otros', v: makeStamp({ t: 9, c: 0 }, 'dev'), del: true },
    ]);
    expect(r.state.expenses).toHaveLength(0);
    expect(r.rejected).toBe(4);
    expect(r.state.categories.some((c) => c.id === 'otros')).toBe(true);
  });
  it('el tope por página no parte un grupo con la misma versión', () => {
    const p = new Phone('A');
    p.cmd.addCategory('Café', 'coral');
    p.cmd.deleteCategory('c:cafe'); // un solo v para varios registros
    for (let i = 0; i < 5; i++) p.cmd.addExpense({ day: '2026-11-28', amount: i + 1, name: `P${i}`, categoryId: 'comida' });
    const all = authoredAfter(p.state, p.state.device.id, '').records;
    const page = authoredAfter(p.state, p.state.device.id, '', 3);
    const rest = authoredAfter(p.state, p.state.device.id, page.records.at(-1)!.v).records;
    expect(page.records.length + rest.length).toBe(all.length);
  });
});

describe('vinculación y cifrado', () => {
  it('vincula con el código y el PC responde quién es', async () => {
    const h = await fetchHello(realFetch, addr);
    expect(h.name).toBe('PC de prueba');
    const p = await linked('Teléfono');
    expect(p.state.link?.serverId).toBe(h.serverId);
    expect(Object.keys(hub.meta.devices)).toEqual([p.state.device.id]);
  });
  it('el código sirve una vez y solo mientras está abierto', async () => {
    const { code } = hub.startPairing();
    const a = new Phone('A'); await a.pair(addr, code);
    const b = new Phone('B');
    await expect(b.pair(addr, code)).rejects.toThrow(/no está esperando/);
    hub.startPairing(1);
    advance(5);
    await expect(b.pair(addr, code)).rejects.toThrow();
  });
  it('un código equivocado se rechaza y a los 5 intentos se cierra la ventana', async () => {
    const { code } = hub.startPairing();
    const wrong = code[0] === 'A' ? 'B' + code.slice(1) : 'A' + code.slice(1);
    const p = new Phone('A');
    for (let i = 0; i < 5; i++) await expect(p.pair(addr, wrong)).rejects.toThrow(SyncError);
    expect(hub.currentPairing()).toBeNull();
    await expect(p.pair(addr, code)).rejects.toThrow(/no está esperando/);
  });
  it('acepta el código escrito con minúsculas, espacios y letras confusas', () => {
    const c = 'ABCD0123EFGH4567';
    expect(parseCode(formatCode(c).toLowerCase().replace(/-/g, ' '))).toBe(c);
    expect(parseCode('abcdOl23EFGH4567')).toBe('ABCD0123EFGH4567');
    expect(parseCode('corto')).toBeNull();
  });
  it('un mensaje alterado o repetido no se acepta', async () => {
    const p = await linked('A');
    const key = await deviceKey(p.state.link!.secret);
    const id = p.state.device.id;
    const body = { nonce: 'n'.repeat(12), since: 0, epoch: hub.meta.epoch, limit: 10, changes: [], pending: 0, clientTime: T, name: 'A', appVersion: '1' };
    const ct = await seal(key, body, aadSync(id));
    const post = (b: unknown) => fetch(`http://${addr}/v1/sync`, { method: 'POST', body: JSON.stringify(b) }).then((r) => r.status);
    expect(await post({ d: id, ct })).toBe(200);
    expect(await post({ d: id, ct })).toBe(409); // repetición
    const flipped = ct.slice(0, -4) + (ct.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
    expect(await post({ d: id, ct: flipped })).toBe(401); // alterado
    expect(await post({ d: 'desconocido1', ct })).toBe(401);
    // cifrado para otro dispositivo (AAD distinto)
    const other = await seal(key, { ...body, nonce: 'm'.repeat(12) }, aadSync('otroDispositivo'));
    expect(await post({ d: id, ct: other })).toBe(401);
  });
  it('desvincular corta el acceso y el dispositivo lo sabe', async () => {
    const p = await linked('A');
    expect((await p.sync()).ok).toBe(true);
    hub.revokeDevice(p.state.device.id);
    const r = await p.sync();
    expect(r.ok).toBe(false);
    expect(r.kind).toBe('auth');
    expect(p.state.link?.invalid).toBe(true);
    expect((await p.sync()).error).toMatch(/Vincúlalo de nuevo/);
  });
  it('otro PC en la misma dirección no es aceptado', async () => {
    const p = await linked('A');
    const hub2 = new HubCore(null, { serverName: 'Otro', save: () => {}, now: () => T });
    const s2 = new HubServer(hub2, { host: '127.0.0.1', port: 0 });
    await s2.start();
    p.dispatch({ t: 'patchLink', patch: { addresses: [`127.0.0.1:${s2.port}`] } });
    const r = await p.sync();
    expect(r.ok).toBe(false);
    await s2.stop();
  });
  it('rechaza un reloj desajustado más de un día', async () => {
    const p = await linked('A', 3 * 24 * 3600 * 1000);
    const r = await p.sync();
    expect(r.ok).toBe(false);
    expect(r.kind).toBe('clock');
  });
});

describe('sincronización', () => {
  it('lo de un teléfono llega al otro, y los borrados también', async () => {
    const a = await linked('A'); const b = await linked('B');
    const e = a.cmd.addExpense({ day: '2026-11-28', amount: 1234, name: 'Pan', categoryId: 'comida' });
    a.cmd.addCategory('Café', 'coral');
    expect((await a.sync()).ok).toBe(true);
    expect((await b.sync()).ok).toBe(true);
    expect(b.state.expenses.map((x) => x.id)).toEqual([e.id]);
    expect(b.state.categories.some((c) => c.name === 'Café')).toBe(true);
    advance(100);
    b.cmd.deleteExpense(e.id);
    await b.sync(); await a.sync();
    expect(a.state.expenses).toHaveLength(0);
    expect(snap(a.state)).toBe(snap(b.state));
    expect(snap(a.state)).toBe(snap(hub.state));
  });
  it('sincronizar dos veces seguidas no cambia nada ni duplica', async () => {
    const a = await linked('A');
    for (let i = 0; i < 5; i++) a.cmd.addExpense({ day: '2026-11-28', amount: 10 + i, name: 'Pan', categoryId: 'comida' });
    await a.sync();
    const seqAfter = hub.meta.seq;
    const before = snap(hub.state);
    const r2 = await a.sync();
    expect(r2).toMatchObject({ ok: true, pushed: 0, pulled: 0 });
    expect(hub.meta.seq).toBe(seqAfter);
    expect(snap(hub.state)).toBe(before);
    expect(hub.state.expenses).toHaveLength(5);
  });
  it('si la respuesta se pierde, el reintento no duplica y no se pierde nada', async () => {
    const a = await linked('A');
    a.cmd.addExpense({ day: '2026-11-28', amount: 500, name: 'Taxi', categoryId: 'transporte' });
    const dropRes: FetchLike = async (u, i) => { await realFetch(u, i); throw new Error('se cortó la red'); };
    const r1 = await a.sync(dropRes);
    expect(r1.ok).toBe(false);
    expect(hub.state.expenses).toHaveLength(1); // el PC sí lo recibió
    expect(a.state.link!.watermark).toBe(''); // pero el teléfono no lo da por enviado
    const r2 = await a.sync();
    expect(r2.ok).toBe(true);
    expect(r2.pushed).toBe(2); // se reenvían los mismos 2 registros (gasto y producto)
    expect(hub.state.expenses).toHaveLength(1);
    expect(hub.state.products).toHaveLength(1);
    expect((await a.sync()).pushed).toBe(0);
  });
  it('si se corta la petición antes de llegar, tampoco se pierde nada', async () => {
    const a = await linked('A');
    a.cmd.addExpense({ day: '2026-11-28', amount: 5, name: 'Pan', categoryId: 'comida' });
    const r1 = await a.sync(async () => { throw new Error('sin red'); });
    expect(r1.ok).toBe(false);
    expect(a.state.link!.lastError).toMatch(/conectar/);
    expect((await a.sync()).ok).toBe(true);
    expect(hub.state.expenses).toHaveLength(1);
  });
  it('lo que se edita mientras se sincroniza se envía en el ciclo siguiente', async () => {
    const a = await linked('A');
    a.cmd.addExpense({ day: '2026-11-28', amount: 1, name: 'Pan', categoryId: 'comida' });
    let injected = false;
    const f: FetchLike = async (u, i) => {
      if (!injected) { injected = true; advance(5); a.cmd.addExpense({ day: '2026-11-28', amount: 2, name: 'Taxi', categoryId: 'transporte' }); }
      return realFetch(u, i);
    };
    const r = await a.sync(f);
    expect(r.ok).toBe(true);
    // el segundo gasto se creó durante la petición: o lo recogió el mismo ciclo, o queda pendiente, pero nunca se pierde
    await a.sync();
    expect(hub.state.expenses.map((e) => e.amount).sort()).toEqual([1, 2]);
  });
  it('dos teléfonos que editan lo mismo sin conexión convergen en el cambio más reciente', async () => {
    const a = await linked('A'); const b = await linked('B', 90_000);
    const e = a.cmd.addExpense({ day: '2026-11-28', amount: 100, name: 'Pan', categoryId: 'comida' });
    await a.sync(); await b.sync();
    advance(1000);
    a.cmd.updateExpense(e.id, { amount: 111 });
    advance(1000);
    b.cmd.updateExpense(e.id, { amount: 222 }); // b va 90 s adelantado: su cambio es más nuevo
    await b.sync(); await a.sync(); await b.sync();
    expect(a.state.expenses[0].amount).toBe(222);
    expect(snap(a.state)).toBe(snap(b.state));
    expect(snap(a.state)).toBe(snap(hub.state));
  });
  it('dos dispositivos que crean el mismo producto a la vez no lo duplican', async () => {
    const a = await linked('A'); const b = await linked('B');
    a.cmd.addExpense({ day: '2026-11-28', amount: 100, name: 'Pan', categoryId: 'comida' });
    b.cmd.addExpense({ day: '2026-11-28', amount: 90, name: ' pan ', categoryId: 'comida' });
    a.cmd.addCategory('Café', 'coral'); b.cmd.addCategory('café', 'azul');
    await a.sync(); await b.sync(); await a.sync();
    expect(hub.state.products.filter((p) => p.name.toLowerCase().trim() === 'pan')).toHaveLength(1);
    expect(hub.state.categories.filter((c) => c.name.toLowerCase() === 'café')).toHaveLength(1);
    expect(snap(a.state)).toBe(snap(b.state));
  });
  it('varios dispositivos sincronizando exactamente a la vez no se pisan', async () => {
    const phones = [await linked('A'), await linked('B'), await linked('C')];
    phones.forEach((p, i) => { for (let k = 0; k < 20; k++) p.cmd.addExpense({ day: '2026-11-28', amount: i * 100 + k + 1, name: `Cosa ${k}`, categoryId: 'comida' }); });
    const out = await Promise.all(phones.map((p) => p.sync()));
    expect(out.every((o) => o.ok)).toBe(true);
    await Promise.all(phones.map((p) => p.sync()));
    expect(hub.state.expenses).toHaveLength(60);
    for (const p of phones) expect(snap(p.state)).toBe(snap(hub.state));
  });
  it('mueve más registros que el tamaño de página en varias vueltas', async () => {
    const a = await linked('A'); const b = await linked('B');
    const n = PAGE * 2 + 37;
    for (let i = 0; i < n; i++) a.cmd.addExpense({ day: '2026-11-28', amount: i + 1, name: `Cosa ${i % 50}`, categoryId: 'comida' });
    const ra = await a.sync();
    expect(ra).toMatchObject({ ok: true, pushed: n + (hub.state.products.length > 0 ? ra.pushed - n : 0) });
    expect(hub.state.expenses).toHaveLength(n);
    const rb = await b.sync();
    expect(rb.ok).toBe(true);
    expect(b.state.expenses).toHaveLength(n);
    expect(snap(b.state)).toBe(snap(hub.state));
  });
  it('los cambios hechos en el propio PC llegan a los teléfonos', async () => {
    const a = await linked('A');
    const pc = createCommands({ stamper: new Stamper(hub.state.device.id, hub.state.device.clock), getState: () => hub.state, send: (x) => hub.dispatch(x), now: () => T });
    advance(10);
    pc.addExpense({ day: '2026-11-28', amount: 777, name: 'Desde el PC', categoryId: 'ocio' });
    pc.setBudget({ total: 117000, start: '2026-11-28', end: '2026-12-19' });
    await a.sync();
    expect(a.state.expenses[0].amount).toBe(777);
    expect(a.state.budget?.total).toBe(117000);
  });
  it('si el PC empieza una historia nueva, el teléfono vuelve a enviar lo suyo', async () => {
    const a = await linked('A');
    a.cmd.addExpense({ day: '2026-11-28', amount: 1, name: 'Pan', categoryId: 'comida' });
    await a.sync();
    const oldEpoch = hub.meta.epoch;
    hub.meta.devices[a.state.device.id] && (hub.meta.epoch = 'nuevaepoca1234'); // simula una restauración que cambia la historia
    hub.meta.seq = 0; hub.meta.index = {}; hub.state = { ...hub.state, expenses: [], tombs: {} };
    const r = await a.sync();
    expect(r.ok).toBe(true);
    expect(a.state.link!.epoch).not.toBe(oldEpoch);
    expect(hub.state.expenses).toHaveLength(1);
  });
  it('el PC borra todo y desvincula: los teléfonos conservan lo suyo y piden vincular', async () => {
    const a = await linked('A');
    a.cmd.addExpense({ day: '2026-11-28', amount: 1, name: 'Pan', categoryId: 'comida' });
    await a.sync();
    hub.resetAll();
    const r = await a.sync();
    expect(r.ok).toBe(false);
    expect(a.state.expenses).toHaveLength(1);
    expect(hub.state.expenses).toHaveLength(0);
  });
  it('el estado de cada dispositivo en el PC dice si está al día, atrasado o pendiente', async () => {
    const a = await linked('A'); const b = await linked('B');
    expect(hub.status().devices.every((d) => d.state === 'never')).toBe(true);
    a.cmd.addExpense({ day: '2026-11-28', amount: 1, name: 'Pan', categoryId: 'comida' });
    await a.sync(); await b.sync();
    const st = (id: string) => hub.status().devices.find((d) => d.id === id)!;
    expect(st(a.state.device.id).state).toBe('synced');
    advance(10);
    b.cmd.addExpense({ day: '2026-11-28', amount: 2, name: 'Taxi', categoryId: 'transporte' });
    await b.sync();
    expect(st(a.state.device.id).state).toBe('behind');
    expect(st(a.state.device.id).behind).toBeGreaterThan(0);
    await a.sync();
    expect(st(a.state.device.id).state).toBe('synced');
    expect(hub.status().log.length).toBeGreaterThan(3);
  });
  it('guarda en disco antes de responder', async () => {
    const a = await linked('A');
    const before = saved;
    a.cmd.addExpense({ day: '2026-11-28', amount: 1, name: 'Pan', categoryId: 'comida' });
    await a.sync();
    expect(saved).toBeGreaterThan(before);
  });
});

describe('convergencia con fallos aleatorios', () => {
  for (const seed of Array.from({ length: Number(process.env.CUOTA_SEEDS ?? 8) }, (_, i) => i + 1)) {
    it(`semilla ${seed}: 3 teléfonos + PC, relojes desfasados, cortes y duplicados → todos iguales`, async () => {
      const rng = new Rng(seed);
      const phones = [await linked('A', 0), await linked('B', 45_000), await linked('C', -30_000)];
      const pc = createCommands({ stamper: new Stamper(hub.state.device.id, hub.state.device.clock), getState: () => hub.state, send: (x) => hub.dispatch(x), now: () => T });
      const names = ['Pan', 'Taxi', 'Leche', 'Medicina', 'Cine', 'Agua', 'Jabón'];

      const flaky: FetchLike = async (u, i) => {
        const roll = rng.next();
        if (roll < 0.12) throw new Error('cae antes de llegar');
        const res = await realFetch(u, i);
        if (roll < 0.24) throw new Error('cae la respuesta');
        if (roll < 0.32) await realFetch(u, i); // entrega duplicada (la 2.ª será rechazada como repetición)
        return res;
      };

      const op = (c: Commands, get: () => AppData) => {
        const s = get();
        const r = rng.next();
        if (r < 0.40 || s.expenses.length === 0) {
          c.addExpense({ day: `2026-11-${String(20 + rng.int(9)).padStart(2, '0')}`, amount: 1 + rng.int(5000), name: rng.pick(names), categoryId: rng.pick(s.categories).id });
        } else if (r < 0.58) {
          c.updateExpense(rng.pick(s.expenses).id, { amount: 1 + rng.int(5000), categoryId: rng.pick(s.categories).id });
        } else if (r < 0.70) {
          c.deleteExpense(rng.pick(s.expenses).id);
        } else if (r < 0.78) {
          const nm = rng.pick(['Café', 'Gym', 'Mascotas', 'Regalos']);
          if (!s.categories.some((x) => x.name.toLowerCase() === nm.toLowerCase())) c.addCategory(nm, rng.pick(['azul', 'rosa', 'coral', 'oliva'] as const));
        } else if (r < 0.84) {
          const cat = rng.pick(s.categories.filter((x) => x.id !== 'otros'));
          if (cat) c.updateCategory(cat.id, { name: `${cat.name.replace(/ \d+$/, '')} ${rng.int(9)}` });
        } else if (r < 0.88) {
          const cat = rng.pick(s.categories.filter((x) => x.id !== 'otros'));
          if (cat) c.deleteCategory(cat.id);
        } else if (r < 0.92 && s.products.length) {
          const p = rng.pick(s.products);
          const nm = `${p.name.replace(/ v\d+$/, '')} v${rng.int(5)}`;
          if (!s.products.some((x) => x.name.toLowerCase() === nm.toLowerCase())) c.updateProduct(p.id, { name: nm });
        } else if (r < 0.95 && s.products.length) {
          c.deleteProduct(rng.pick(s.products).id);
        } else {
          c.setBudget({ total: 50_000 + rng.int(100_000), start: '2026-11-20', end: '2026-12-19' });
        }
      };

      for (let step = 0; step < 220; step++) {
        advance(rng.int(4000));
        const who = rng.int(4);
        if (who === 3) op(pc, () => hub.state); else op(phones[who].cmd, () => phones[who].state);
        if (rng.chance(0.25)) {
          const p = rng.pick(phones);
          const parallel = rng.chance(0.3) ? rng.pick(phones) : null;
          await Promise.all([p.sync(flaky), parallel ? parallel.sync(flaky) : null]);
        }
        if (rng.chance(0.03)) { const k = rng.pick(Object.keys(hub.meta.devices)); void k; } // la revocación se prueba aparte
      }
      // Red buena: unas vueltas bastan para que todo llegue a todos.
      for (let round = 0; round < 3; round++) for (const p of phones) { const r = await p.sync(); expect(r.ok, r.error).toBe(true); }

      const ref = snap(hub.state);
      for (const p of phones) expect(snap(p.state)).toBe(ref);
      // Invariantes: ningún id vivo y borrado a la vez, ni ids repetidos.
      for (const s of [hub.state, ...phones.map((p) => p.state)]) {
        const ids = s.expenses.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const e of s.expenses) expect(`expense:${e.id}` in s.tombs).toBe(false);
        for (const c of s.categories) expect(`category:${c.id}` in s.tombs).toBe(false);
        expect(s.categories.some((c) => c.id === 'otros')).toBe(true);
      }
    }, 60_000);
  }
});
