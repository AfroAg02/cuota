import type { AppData } from '../lib/types';
import { aadPair, aadPairRes, aadSync, aadSyncRes, b64, deviceKey, generateCode, open, pairKey, randomBytes, seal } from './crypto';
import { reducer, type Action } from './reducer';
import { defaultData } from './normalize';
import {
  DEFAULT_PORT, PAGE, PROTO,
  type Hello, type PairReq, type PairRes, type SyncReq, type SyncRes,
} from './protocol';
import { allRecords, keyOf, type WireRecord } from './records';
import { MAX_FUTURE_MS, authorOf, parseStamp, randomHex } from './stamp';

export interface DeviceRec {
  id: string;
  name: string;
  /** Secreto del dispositivo (base64). */
  secret: string;
  pairedAt: number;
  lastSyncAt: number | null;
  lastSeenAt: number | null;
  /** Hasta qué secuencia del PC recibió el dispositivo en su última sincronización. */
  lastCursor: number;
  /** Cambios propios que el dispositivo tenía sin enviar al empezar su última sincronización. */
  lastPending: number;
  lastPushed: number;
  lastPulled: number;
  lastIp: string;
  appVersion: string;
  clockDriftMs: number | null;
  syncCount: number;
  lastError: string | null;
}

export interface LogEntry {
  t: number;
  deviceId: string;
  name: string;
  ok: boolean;
  pushed: number;
  pulled: number;
  ms: number;
  error?: string;
}

export interface HubMeta {
  serverId: string;
  epoch: string;
  seq: number;
  index: Record<string, { v: string; seq: number }>;
  devices: Record<string, DeviceRec>;
  log: LogEntry[];
}

export interface HubPersisted { v: 1; meta: HubMeta; app: AppData }

export interface HubResult { status: number; body: unknown }

export interface DeviceView extends DeviceRec {
  /** Cambios del PC que el dispositivo aún no recibió. */
  behind: number;
  state: 'never' | 'synced' | 'behind' | 'pending';
}

export interface HubStatus {
  serverId: string;
  epoch: string;
  seq: number;
  serverName: string;
  devices: DeviceView[];
  pairing: { code: string; expiresAt: number } | null;
  log: LogEntry[];
}

const DEVICE_ID = /^[A-Za-z0-9_-]{4,32}$/;
const MAX_CHANGES = 5000;
const NONCE_TTL = 15 * 60 * 1000;

interface Opts {
  serverName: string;
  save: (p: HubPersisted) => void;
  now?: () => number;
  appVersion?: string;
}

/**
 * El "centro" de la sincronización. Vive dentro de la app de escritorio, sin servidor aparte.
 * Todo lo que modifica datos (acciones locales y mezclas de dispositivos) pasa por aquí, y las secciones críticas
 * son síncronas: en un proceso de un solo hilo, dos dispositivos que sincronizan a la vez nunca se pisan.
 */
export class HubCore {
  state: AppData;
  meta: HubMeta;
  private pairing: { code: string; expiresAt: number; attempts: number } | null = null;
  private keys = new Map<string, Promise<CryptoKey>>();
  private nonces = new Map<string, Map<string, number>>();
  private failures = new Map<string, { n: number; resetAt: number }>();
  private listeners = new Set<() => void>();
  private now: () => number;
  private opts: Opts;

  constructor(persisted: HubPersisted | null, opts: Opts) {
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

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() { for (const l of this.listeners) { try { l(); } catch { /* un oyente roto no frena al resto */ } } }

  private persist() {
    this.opts.save({ v: 1, meta: this.meta, app: this.state });
  }

  /** Asigna un número de secuencia nuevo a cada registro cuya versión cambió desde la última vez. */
  private reindex() {
    for (const r of allRecords(this.state)) {
      const key = keyOf(r.k, r.id);
      const cur = this.meta.index[key];
      if (!cur || cur.v !== r.v) this.meta.index[key] = { v: r.v, seq: ++this.meta.seq };
    }
  }

  /** Acción local del propio PC (su interfaz). */
  dispatch(action: Action): AppData {
    const next = reducer(this.state, action);
    if (next === this.state) return this.state;
    this.state = next;
    this.reindex();
    this.persist();
    this.emit();
    return this.state;
  }

  // ───────── Vinculación ─────────

  startPairing(ttlMs = 10 * 60 * 1000): { code: string; expiresAt: number } {
    this.pairing = { code: generateCode(), expiresAt: this.now() + ttlMs, attempts: 0 };
    this.emit();
    return { code: this.pairing.code, expiresAt: this.pairing.expiresAt };
  }

  cancelPairing() {
    if (this.pairing) { this.pairing = null; this.emit(); }
  }

  currentPairing(): { code: string; expiresAt: number } | null {
    if (this.pairing && this.pairing.expiresAt <= this.now()) this.pairing = null;
    return this.pairing ? { code: this.pairing.code, expiresAt: this.pairing.expiresAt } : null;
  }

  hello(): Hello {
    return { app: 'cuota-hub', proto: PROTO, serverId: this.meta.serverId, name: this.opts.serverName, pairing: !!this.currentPairing(), time: this.now() };
  }

  /** Límite de intentos fallidos por IP, para que adivinar claves a ciegas por la red no sea práctico. */
  private tooManyFailures(ip: string): boolean {
    const f = this.failures.get(ip);
    return !!f && f.resetAt > this.now() && f.n >= 30;
  }

  private noteFailure(ip: string) {
    const t = this.now();
    const f = this.failures.get(ip);
    if (!f || f.resetAt <= t) this.failures.set(ip, { n: 1, resetAt: t + 60_000 });
    else f.n++;
    if (this.failures.size > 500) for (const [k, v] of this.failures) if (v.resetAt <= t) this.failures.delete(k);
  }

  async handlePair(deviceId: unknown, ct: unknown, ip: string): Promise<HubResult> {
    if (this.tooManyFailures(ip)) return { status: 429, body: { error: 'rate-limit' } };
    const p = this.currentPairing();
    if (!p) return { status: 409, body: { error: 'not-pairing' } };
    if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId) || typeof ct !== 'string' || ct.length > 4000) {
      return { status: 400, body: { error: 'bad-request' } };
    }
    let req: PairReq;
    try {
      req = await open<PairReq>(await pairKey(p.code), ct, aadPair());
    } catch {
      this.noteFailure(ip);
      if (this.pairing && ++this.pairing.attempts >= 5) this.pairing = null; // 5 códigos mal: se cierra la ventana
      this.emit();
      return { status: 403, body: { error: 'bad-code' } };
    }
    if (!this.pairing || this.pairing.code !== p.code) return { status: 409, body: { error: 'not-pairing' } }; // otro la usó mientras tanto
    if (req.deviceId !== deviceId || !DEVICE_ID.test(req.deviceId)) return { status: 400, body: { error: 'bad-request' } };

    const secret = b64(randomBytes(32));
    const prev = this.meta.devices[deviceId];
    this.meta.devices[deviceId] = {
      id: deviceId, name: String(req.name ?? 'Dispositivo').slice(0, 40) || 'Dispositivo', secret,
      pairedAt: this.now(), lastSyncAt: null, lastSeenAt: this.now(), lastCursor: 0, lastPending: 0,
      lastPushed: 0, lastPulled: 0, lastIp: ip, appVersion: String(req.appVersion ?? '').slice(0, 20), clockDriftMs: null,
      syncCount: 0, lastError: null,
    };
    if (prev) this.keys.delete(deviceId);
    this.pairing = null; // un código sirve para un solo dispositivo
    this.persist();
    this.emit();
    const res: PairRes = { serverId: this.meta.serverId, serverName: this.opts.serverName, epoch: this.meta.epoch, secret };
    return { status: 200, body: { ct: await seal(await pairKey(p.code), res, aadPairRes(deviceId)) } };
  }

  // ───────── Sincronización ─────────

  private keyFor(dev: DeviceRec): Promise<CryptoKey> {
    let k = this.keys.get(dev.id);
    if (!k) { k = deviceKey(dev.secret); this.keys.set(dev.id, k); }
    return k;
  }

  private seenNonce(deviceId: string, nonce: string): boolean {
    const t = this.now();
    let m = this.nonces.get(deviceId);
    if (!m) { m = new Map(); this.nonces.set(deviceId, m); }
    if (m.size > 200) for (const [n, exp] of m) if (exp <= t) m.delete(n);
    if (m.has(nonce)) return true;
    m.set(nonce, t + NONCE_TTL);
    return false;
  }

  async handleSync(deviceId: unknown, ct: unknown, ip: string): Promise<HubResult> {
    if (this.tooManyFailures(ip)) return { status: 429, body: { error: 'rate-limit' } };
    if (typeof deviceId !== 'string' || typeof ct !== 'string' || ct.length > 12_000_000) return { status: 400, body: { error: 'bad-request' } };
    const dev = this.meta.devices[deviceId];
    if (!dev) { this.noteFailure(ip); return { status: 401, body: { error: 'unknown-device' } }; }
    const key = await this.keyFor(dev);

    let req: SyncReq;
    try {
      req = await open<SyncReq>(key, ct, aadSync(deviceId));
    } catch {
      this.noteFailure(ip);
      return { status: 401, body: { error: 'bad-auth' } };
    }
    // El dispositivo pudo ser desvinculado mientras se descifraba.
    if (this.meta.devices[deviceId]?.secret !== dev.secret) return { status: 401, body: { error: 'unknown-device' } };

    const t0 = this.now();
    if (
      typeof req.nonce !== 'string' || req.nonce.length < 8 || req.nonce.length > 64 ||
      typeof req.since !== 'number' || !Number.isFinite(req.since) || req.since < 0 ||
      typeof req.epoch !== 'string' || !Array.isArray(req.changes) || req.changes.length > MAX_CHANGES
    ) return { status: 400, body: { error: 'bad-request' } };
    if (this.seenNonce(deviceId, req.nonce)) return { status: 409, body: { error: 'replay' } };

    const drift = typeof req.clientTime === 'number' ? req.clientTime - t0 : null;
    if (drift !== null && Math.abs(drift) > MAX_FUTURE_MS) {
      this.recordSync(dev, { ok: false, pushed: 0, pulled: 0, ms: 0, error: 'Reloj del dispositivo muy desajustado', ip, req, drift });
      return { status: 422, body: { error: 'clock' } };
    }

    let res: SyncRes;
    // ── sección crítica (síncrona): aplicar, numerar, leer, guardar ──
    if (req.epoch !== this.meta.epoch || req.since > this.meta.seq) {
      res = { serverId: this.meta.serverId, epoch: this.meta.epoch, epochMismatch: true, records: [], cursor: 0, hasMore: false, seq: this.meta.seq, serverTime: t0, accepted: 0, rejected: 0 };
    } else {
      const limit = Math.max(1, Math.min(PAGE, Math.floor(Number(req.limit) || PAGE)));
      // Una versión desde el futuro lejano ordenaría por encima de todo para siempre: se rechaza.
      const okRecs: WireRecord[] = [];
      let rejected = 0;
      for (const r of req.changes) {
        const s = r && parseStamp(r.v);
        if (!s || s.t > t0 + MAX_FUTURE_MS) rejected++; else okRecs.push(r);
      }
      const before = this.meta.seq;
      this.state = reducer(this.state, { t: 'applyRemote', records: okRecs, now: t0 });
      this.reindex();
      const accepted = this.meta.seq - before;

      const recMap = new Map<string, WireRecord>();
      for (const r of allRecords(this.state)) recMap.set(keyOf(r.k, r.id), r);
      const due = Object.entries(this.meta.index)
        .filter(([, e]) => e.seq > req.since && authorOf(e.v) !== deviceId)
        .sort((a, b) => a[1].seq - b[1].seq);
      const page = due.slice(0, limit);
      const hasMore = due.length > page.length;
      const records = page.map(([k]) => recMap.get(k)).filter((r): r is WireRecord => !!r);
      const cursor = hasMore ? page[page.length - 1][1].seq : this.meta.seq;
      res = { serverId: this.meta.serverId, epoch: this.meta.epoch, records, cursor, hasMore, seq: this.meta.seq, serverTime: t0, accepted, rejected };
      this.recordSync(dev, { ok: true, pushed: req.changes.length, pulled: records.length, ms: this.now() - t0, ip, req, drift, cursor });
    }
    this.persist(); // antes de responder: si la respuesta se pierde, el reintento es idempotente
    this.emit();
    return { status: 200, body: { ct: await seal(key, res, aadSyncRes(deviceId, req.nonce)) } };
  }

  private recordSync(
    dev: DeviceRec,
    r: { ok: boolean; pushed: number; pulled: number; ms: number; error?: string; ip: string; req: SyncReq; drift: number | null; cursor?: number },
  ) {
    const t = this.now();
    const live = this.meta.devices[dev.id];
    if (!live) return;
    live.lastSeenAt = t;
    live.lastIp = r.ip;
    live.name = typeof r.req.name === 'string' && r.req.name.trim() ? r.req.name.trim().slice(0, 40) : live.name;
    live.appVersion = String(r.req.appVersion ?? '').slice(0, 20);
    live.clockDriftMs = r.drift;
    // "pending" cuenta lo que el dispositivo tenía sin enviar antes de este intercambio: lo que viene en él ya no cuenta.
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
      live.lastError = r.error ?? 'Error';
    }
    this.meta.log.push({ t, deviceId: dev.id, name: live.name, ok: r.ok, pushed: r.pushed, pulled: r.pulled, ms: r.ms, error: r.error });
    if (this.meta.log.length > 120) this.meta.log.splice(0, this.meta.log.length - 120);
  }

  // ───────── Administración ─────────

  status(): HubStatus {
    const devices: DeviceView[] = Object.values(this.meta.devices).map((d) => {
      const behind = Object.values(this.meta.index).filter((e) => e.seq > d.lastCursor && authorOf(e.v) !== d.id).length;
      const state: DeviceView['state'] = d.lastSyncAt === null ? 'never' : behind > 0 ? 'behind' : d.lastPending > 0 ? 'pending' : 'synced';
      return { ...d, secret: '', behind, state };
    });
    devices.sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0));
    return {
      serverId: this.meta.serverId, epoch: this.meta.epoch, seq: this.meta.seq, serverName: this.opts.serverName,
      devices, pairing: this.currentPairing(), log: [...this.meta.log].reverse(),
    };
  }

  renameDevice(id: string, name: string) {
    const d = this.meta.devices[id];
    if (!d || !name.trim()) return;
    d.name = name.trim().slice(0, 40);
    this.persist();
    this.emit();
  }

  /** Desvincula: el dispositivo conserva sus datos, pero el PC deja de aceptarlo. */
  revokeDevice(id: string) {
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
}

export const HUB_DEFAULT_PORT = DEFAULT_PORT;
