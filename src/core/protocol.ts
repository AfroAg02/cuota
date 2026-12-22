import type { AppData, LinkState } from '../lib/types';
import { aadPair, aadPairRes, aadSync, aadSyncRes, deviceKey, open, pairKey, parseCode, seal, unb64 } from './crypto';
import type { Action } from './reducer';
import { authoredAfter, type WireRecord } from './records';
import { MAX_FUTURE_MS, randomHex } from './stamp';

export const PROTO = 1;
export const DEFAULT_PORT = 47890;
/** Registros por intercambio, en ambos sentidos. */
export const PAGE = 400;

export interface Hello { app: 'cuota-hub'; proto: number; serverId: string; name: string; pairing: boolean; time: number }
export interface PairReq { deviceId: string; name: string; appVersion: string }
export interface PairRes { serverId: string; serverName: string; epoch: string; secret: string }
export interface SyncReq {
  nonce: string; since: number; epoch: string; limit: number;
  changes: WireRecord[]; pending: number; clientTime: number; name: string; appVersion: string;
}
export interface SyncRes {
  serverId: string; epoch: string; epochMismatch?: boolean;
  records: WireRecord[]; cursor: number; hasMore: boolean; seq: number;
  serverTime: number; accepted: number; rejected: number;
}

export type SyncErrorKind = 'network' | 'auth' | 'protocol' | 'clock' | 'server';

export class SyncError extends Error {
  kind: SyncErrorKind;
  constructor(message: string, kind: SyncErrorKind = 'network') {
    super(message);
    this.kind = kind;
  }
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

async function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new SyncError(`${what}: sin respuesta en ${Math.round(ms / 1000)} s`)), ms); });
  try { return await Promise.race([p, timeout]); } finally { clearTimeout(t!); }
}

/** "192.168.1.5", "192.168.1.5:47890" o "localhost:47890" → "host:puerto". */
export function parseAddress(input: string): string | null {
  const s = input.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const m = /^([A-Za-z0-9.-]{1,100})(?::(\d{1,5}))?$/.exec(s);
  if (!m) return null;
  const port = m[2] ? Number(m[2]) : DEFAULT_PORT;
  if (port < 1 || port > 65535) return null;
  return `${m[1]}:${port}`;
}

async function post(f: FetchLike, addr: string, path: string, body: unknown, ms: number): Promise<{ status: number; json: unknown }> {
  let res;
  try {
    res = await withTimeout(f(`http://${addr}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), ms, addr);
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError(`No se pudo conectar con ${addr}`);
  }
  let json: unknown = null;
  try { json = JSON.parse(await res.text()); } catch { /* cuerpo vacío o no JSON */ }
  return { status: res.status, json };
}

export async function fetchHello(f: FetchLike, addr: string, ms = 5000): Promise<Hello> {
  let res;
  try {
    res = await withTimeout(f(`http://${addr}/v1/hello`, { method: 'GET', headers: {} }), ms, addr);
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError(`No se pudo conectar con ${addr}`);
  }
  let j: Hello | null = null;
  try { j = JSON.parse(await res.text()) as Hello; } catch { /* no es JSON */ }
  if (!j || j.app !== 'cuota-hub') throw new SyncError(`${addr} no es un PC con Cuota`, 'protocol');
  if (j.proto !== PROTO) throw new SyncError('El PC usa otra versión del protocolo: actualiza las dos apps', 'protocol');
  return j;
}

/** Vincula este dispositivo con el PC usando el código que muestra el PC. */
export async function pairWithHub(
  f: FetchLike, addr: string, codeInput: string, device: { id: string; name: string }, appVersion: string,
): Promise<LinkState> {
  const code = parseCode(codeInput);
  if (!code) throw new SyncError('El código debe tener 16 letras y números (por ejemplo ABCD-EFGH-JKMN-PQRS).', 'auth');
  const key = await pairKey(code);
  const req: PairReq = { deviceId: device.id, name: device.name, appVersion };
  const { status, json } = await post(f, addr, '/v1/pair', { d: device.id, ct: await seal(key, req, aadPair()) }, 8000);
  if (status === 403) throw new SyncError('El PC no aceptó el código. Revisa que sea el actual o pide uno nuevo.', 'auth');
  if (status === 429) throw new SyncError('Demasiados intentos. Espera un momento y vuelve a probar.', 'auth');
  if (status !== 200 || !json || typeof (json as { ct?: unknown }).ct !== 'string') {
    throw new SyncError(status === 409 ? 'El PC no está esperando vincular ningún dispositivo. Pulsa «Vincular dispositivo» en el PC.' : `El PC respondió con un error (${status}).`, 'server');
  }
  let res: PairRes;
  try { res = await open<PairRes>(key, (json as { ct: string }).ct, aadPairRes(device.id)); } catch { throw new SyncError('La respuesta del PC no es válida.', 'protocol'); }
  return {
    addresses: [addr], serverId: res.serverId, serverName: res.serverName, epoch: res.epoch, secret: res.secret,
    cursor: 0, watermark: '', lastSyncAt: null, lastAttemptAt: null, lastError: null, lastPushed: 0, lastPulled: 0,
  };
}

export interface SyncDeps {
  getState: () => AppData;
  dispatch: (a: Action) => void;
  fetch: FetchLike;
  now: () => number;
  appVersion: string;
  timeoutMs?: number;
}

export interface SyncOutcome { ok: boolean; pushed: number; pulled: number; error?: string; kind?: SyncError['kind'] }

/**
 * Un ciclo completo de sincronización contra el PC. Seguro frente a cortes y repeticiones:
 *  · Lo que se envía son registros completos con su versión, no operaciones: repetir un envío no duplica nada.
 *  · La marca de agua y el cursor solo avanzan al recibir y aplicar la respuesta, todo en una única acción.
 *    Si algo falla antes, el siguiente intento vuelve a enviar lo mismo y el PC lo trata igual (idempotente).
 *  · El estado se lee de nuevo en cada página: lo que la persona edite mientras se sincroniza no se pierde.
 */
export async function runSync(d: SyncDeps): Promise<SyncOutcome> {
  const s0 = d.getState();
  const link0 = s0.link;
  if (!link0) return { ok: false, pushed: 0, pulled: 0, error: 'Este dispositivo no está vinculado con ningún PC.', kind: 'auth' };
  if (link0.invalid) return { ok: false, pushed: 0, pulled: 0, error: 'El PC ya no reconoce este dispositivo. Vincúlalo de nuevo.', kind: 'auth' };

  const deviceId = s0.device.id;
  const ms = d.timeoutMs ?? 8000;
  const key = await deviceKey(link0.secret);
  d.dispatch({ t: 'patchLink', patch: { lastAttemptAt: d.now() } });

  let pushed = 0;
  let pulled = 0;
  try {
    for (let page = 0; page < 60; page++) {
      const st = d.getState();
      const link = st.link;
      if (!link || link.secret !== link0.secret) throw new SyncError('El vínculo cambió durante la sincronización.', 'protocol');

      const { records: changes, more } = authoredAfter(st, deviceId, link.watermark, PAGE);
      const nonce = randomHex(12);
      const pending = authoredAfter(st, deviceId, link.watermark).records.length;
      const req: SyncReq = {
        nonce, since: link.cursor, epoch: link.epoch, limit: PAGE, changes, pending,
        clientTime: d.now(), name: st.device.name, appVersion: d.appVersion,
      };
      const body = { d: deviceId, ct: await seal(key, req, aadSync(deviceId)) };

      // Se prueba cada dirección guardada, empezando por la que funcionó la última vez.
      let reply: { status: number; json: unknown } | null = null;
      let used = link.addresses[0];
      let lastErr: unknown = null;
      for (const addr of link.addresses) {
        try { reply = await post(d.fetch, addr, '/v1/sync', body, ms); used = addr; break; } catch (e) { lastErr = e; }
      }
      if (!reply) throw lastErr instanceof SyncError ? lastErr : new SyncError('No se pudo conectar con el PC.');

      if (reply.status === 401) {
        d.dispatch({ t: 'patchLink', patch: { invalid: true, lastError: 'El PC ya no reconoce este dispositivo. Vincúlalo de nuevo.' } });
        throw new SyncError('El PC ya no reconoce este dispositivo. Vincúlalo de nuevo.', 'auth');
      }
      if (reply.status === 422) throw new SyncError('El reloj de este dispositivo o del PC está muy desajustado (más de un día). Corrígelo y vuelve a sincronizar.', 'clock');
      if (reply.status === 429) throw new SyncError('El PC pide esperar un momento antes de volver a intentarlo.', 'server');
      if (reply.status !== 200 || !reply.json || typeof (reply.json as { ct?: unknown }).ct !== 'string') {
        throw new SyncError(`El PC respondió con un error (${reply.status}).`, 'server');
      }
      let res: SyncRes;
      try { res = await open<SyncRes>(key, (reply.json as { ct: string }).ct, aadSyncRes(deviceId, nonce)); } catch { throw new SyncError('La respuesta del PC no es válida (¿otro PC en esa dirección?).', 'protocol'); }
      if (res.serverId !== link.serverId) throw new SyncError('Esa dirección responde otro PC distinto al vinculado.', 'protocol');

      if (res.epochMismatch) {
        // El PC empezó una historia nueva: se vuelve a enviar todo lo propio desde cero.
        d.dispatch({ t: 'patchLink', patch: { epoch: res.epoch, cursor: 0, watermark: '' } });
        continue;
      }
      if (Math.abs(res.serverTime - d.now()) > MAX_FUTURE_MS) {
        throw new SyncError('El reloj de este dispositivo o del PC está muy desajustado. Corrígelo y vuelve a sincronizar.', 'clock');
      }

      const addresses = [used, ...link.addresses.filter((a) => a !== used)];
      d.dispatch({
        t: 'applyRemote', records: res.records, now: d.now(),
        linkPatch: { cursor: res.cursor, epoch: res.epoch, addresses, watermark: changes.length ? changes[changes.length - 1].v : link.watermark },
      });
      pushed += changes.length;
      pulled += res.records.length;
      if (!more && !res.hasMore) break;
    }
    d.dispatch({ t: 'patchLink', patch: { lastSyncAt: d.now(), lastError: null, lastPushed: pushed, lastPulled: pulled } });
    return { ok: true, pushed, pulled };
  } catch (e) {
    const err = e instanceof SyncError ? e : new SyncError(e instanceof Error ? e.message : 'Error desconocido', 'network');
    d.dispatch({ t: 'patchLink', patch: { lastError: err.message } });
    return { ok: false, pushed, pulled, error: err.message, kind: err.kind };
  }
}

export { unb64 };
