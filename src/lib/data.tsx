import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { createCommands, Stamper, type Commands, type StampSource } from '../core/commands';
import { defaultData } from '../core/normalize';
import { fetchHello, pairWithHub, parseAddress, runSync, type FetchLike, type SyncOutcome } from '../core/protocol';
import { reducer, type Action } from '../core/reducer';
import { authoredAfter } from '../core/records';
import { todayKey, type DayKey } from './dates';
import { loadData, saveData } from './storage';
import type { AppData, Prefs } from './types';

declare const __APP_VERSION__: string;
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

export interface SyncApi {
  platform: 'mobile' | 'desktop';
  /** Cambios propios aún sin enviar al PC. */
  pending: number;
  syncing: boolean;
  syncNow(): Promise<SyncOutcome>;
  link(address: string, code: string): Promise<{ ok: true } | { ok: false; error: string }>;
  unlink(): void;
  setAddresses(list: string[]): void;
  setDeviceName(name: string): void;
}

export interface DataApi extends Commands {
  data: AppData;
  loaded: boolean;
  today: DayKey;
  sync: SyncApi;
  markRecapSeen(day: DayKey): void;
  setPrefs(patch: Partial<Prefs>): void;
  resetAll(): void;
}

const Ctx = createContext<DataApi | null>(null);

export function useData(): DataApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData fuera de DataProvider');
  return v;
}

/** Fecha de hoy que se actualiza sola al cruzar medianoche o al volver a la app. */
function useToday(): DayKey {
  const [today, setToday] = useState<DayKey>(() => todayKey());
  useEffect(() => {
    const tick = () => setToday((prev) => {
      const now = todayKey();
      return now === prev ? prev : now;
    });
    const id = window.setInterval(tick, 15_000);
    const onVis = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVis);
    const sub = CapApp.addListener('resume', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      void sub.then((s) => s.remove()).catch(() => undefined);
    };
  }, []);
  return today;
}

const nativeFetch: FetchLike = (url, init) => fetch(url, init as RequestInit);

/** Un almacén síncrono: las acciones se aplican al instante, para que dos operaciones seguidas vean el resultado de la anterior. */
function useStore(initial: () => AppData) {
  const ref = useRef<AppData>(null as unknown as AppData);
  if (ref.current === null) ref.current = initial();
  const [data, setData] = useState<AppData>(ref.current);
  const replace = useCallback((next: AppData) => { ref.current = next; setData(next); }, []);
  const dispatch = useCallback((a: Action) => {
    const next = reducer(ref.current, a);
    if (next !== ref.current) replace(next);
  }, [replace]);
  return { ref, data, dispatch, replace };
}

/** Fuente de versiones estable; si la identidad del dispositivo cambia (borrar datos), empieza una nueva. */
function useStamper(ref: { current: AppData }): StampSource {
  const s = useRef<Stamper | null>(null);
  return useMemo<StampSource>(() => ({
    next: (now, floor) => {
      const st = ref.current;
      if (!s.current || s.current.deviceId !== st.device.id) s.current = new Stamper(st.device.id, st.device.clock);
      return s.current.next(now, floor);
    },
  }), [ref]);
}

function assemble(
  data: AppData, loaded: boolean, today: DayKey, cmd: Commands, dispatch: (a: Action) => void, sync: SyncApi, resetAll: () => void,
): DataApi {
  return {
    ...cmd, data, loaded, today, sync, resetAll,
    markRecapSeen: (day) => dispatch({ t: 'markRecapSeen', day }),
    setPrefs: (patch) => dispatch({ t: 'setPrefs', patch }),
  };
}

// ───────────────────────── Teléfono (y navegador de desarrollo) ─────────────────────────

function LocalProvider({ children }: { children: ReactNode }) {
  const store = useStore(() => defaultData(Date.now(), 'Teléfono'));
  const { ref, data, dispatch, replace } = store;
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const today = useToday();
  const stamper = useStamper(ref);

  useEffect(() => {
    let alive = true;
    void loadData('Teléfono').then((d) => {
      if (!alive) return;
      replace(d);
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [replace]);

  // Guardado con pequeña espera, y inmediato al salir de la app.
  useEffect(() => {
    if (!loaded) return;
    const id = window.setTimeout(() => void saveData(data), 250);
    return () => window.clearTimeout(id);
  }, [data, loaded]);
  useEffect(() => {
    if (!loaded) return;
    const flush = () => void saveData(ref.current);
    const onVis = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onVis);
    const sub = CapApp.addListener('pause', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void sub.then((s) => s.remove()).catch(() => undefined);
    };
  }, [loaded, ref]);

  const cmd = useMemo(() => createCommands({ stamper, getState: () => ref.current, send: dispatch }), [stamper, ref, dispatch]);

  // ── Sincronización con el PC ──
  const inFlight = useRef<Promise<SyncOutcome> | null>(null);
  const failures = useRef(0);
  const holdUntil = useRef(0);

  const syncNow = useCallback((): Promise<SyncOutcome> => {
    if (inFlight.current) return inFlight.current; // un solo intercambio a la vez: pulsar dos veces no duplica
    setSyncing(true);
    const p = runSync({ getState: () => ref.current, dispatch, fetch: nativeFetch, now: Date.now, appVersion: APP_VERSION })
      .then((out) => {
        failures.current = out.ok ? 0 : failures.current + 1;
        holdUntil.current = out.ok ? 0 : Date.now() + Math.min(600, 20 * 2 ** failures.current) * 1000;
        return out;
      })
      .finally(() => { inFlight.current = null; setSyncing(false); });
    inFlight.current = p;
    return p;
  }, [ref, dispatch]);

  const link = data.link;
  const linkedOk = !!link && !link.invalid;
  const pending = useMemo(
    () => (link && !link.invalid ? authoredAfter(data, data.device.id, link.watermark).records.length : 0),
    [data, link],
  );

  useEffect(() => {
    if (!loaded || !linkedOk) return;
    const auto = () => {
      if (document.visibilityState !== 'visible' || Date.now() < holdUntil.current) return;
      void syncNow();
    };
    auto();
    const id = window.setInterval(auto, 60_000);
    const onVis = () => { if (document.visibilityState === 'visible') auto(); };
    document.addEventListener('visibilitychange', onVis);
    const sub = CapApp.addListener('resume', auto);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      void sub.then((s) => s.remove()).catch(() => undefined);
    };
  }, [loaded, linkedOk, link?.secret, syncNow]);

  // Al editar, se envía poco después (agrupa varias ediciones seguidas en un solo intercambio).
  useEffect(() => {
    if (!loaded || !linkedOk || pending === 0) return;
    const id = window.setTimeout(() => { if (document.visibilityState === 'visible' && Date.now() >= holdUntil.current) void syncNow(); }, 4000);
    return () => window.clearTimeout(id);
  }, [loaded, linkedOk, pending, syncNow]);

  const sync = useMemo<SyncApi>(() => ({
    platform: 'mobile', pending, syncing, syncNow,
    async link(addressInput, code) {
      const addr = parseAddress(addressInput);
      if (!addr) return { ok: false, error: 'La dirección debe verse así: 192.168.1.5 o 192.168.1.5:47890.' };
      try {
        await fetchHello(nativeFetch, addr);
        const st = ref.current;
        const l = await pairWithHub(nativeFetch, addr, code, { id: st.device.id, name: st.device.name }, APP_VERSION);
        dispatch({ t: 'setLink', link: l });
        failures.current = 0;
        holdUntil.current = 0;
        void syncNow();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'No se pudo vincular.' };
      }
    },
    unlink: () => dispatch({ t: 'setLink', link: null }),
    setAddresses: (list) => {
      const clean = [...new Set(list.map((a) => parseAddress(a)).filter((a): a is string => !!a))].slice(0, 6);
      if (clean.length) dispatch({ t: 'patchLink', patch: { addresses: clean, invalid: undefined } });
    },
    setDeviceName: (name) => dispatch({ t: 'renameDevice', name }),
  }), [pending, syncing, syncNow, ref, dispatch]);

  const api = useMemo(
    () => assemble(data, loaded, today, cmd, dispatch, sync, () => dispatch({ t: 'resetAll', now: Date.now(), deviceName: ref.current.device.name })),
    [data, loaded, today, cmd, dispatch, sync, ref],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

// ───────────────────────── PC (Electron): el estado vive en el proceso principal ─────────────────────────

function DesktopProvider({ children }: { children: ReactNode }) {
  const bridge = window.cuotaDesktop!;
  const store = useStore(() => defaultData(Date.now(), 'PC'));
  const { ref, data, dispatch, replace } = store;
  const [loaded, setLoaded] = useState(false);
  const today = useToday();
  const stamper = useStamper(ref);
  const sent = useRef(0);
  const ackBase = useRef(0);

  useEffect(() => {
    let alive = true;
    void bridge.getState().then(({ state, ack }) => {
      if (!alive) return;
      ackBase.current = ack;
      sent.current = 0;
      replace(state);
      setLoaded(true);
    });
    const off = bridge.onState((state, ack) => {
      // Si hay acciones mías que el proceso principal aún no aplicó, este estado es anterior a ellas: se ignora.
      if (ack - ackBase.current < sent.current) return;
      replace(state);
    });
    return () => { alive = false; off(); };
  }, [bridge, replace]);

  // Se aplica al instante en la pantalla y se envía al proceso principal, que es el dueño de los datos.
  const send = useCallback((a: Action) => {
    sent.current += 1;
    dispatch(a);
    bridge.apply(a);
  }, [bridge, dispatch]);

  const cmd = useMemo(() => createCommands({ stamper, getState: () => ref.current, send }), [stamper, ref, send]);
  const sync = useMemo<SyncApi>(() => ({
    platform: 'desktop', pending: 0, syncing: false,
    syncNow: async () => ({ ok: true, pushed: 0, pulled: 0 }),
    link: async () => ({ ok: false, error: 'El PC es el centro de sincronización: vincula desde el teléfono.' }),
    unlink: () => undefined, setAddresses: () => undefined, setDeviceName: () => undefined,
  }), []);

  const api = useMemo(
    () => assemble(data, loaded, today, cmd, send, sync, () => { void bridge.admin.resetAll(); }),
    [data, loaded, today, cmd, send, sync, bridge],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function DataProvider({ children }: { children: ReactNode }) {
  return window.cuotaDesktop ? <DesktopProvider>{children}</DesktopProvider> : <LocalProvider>{children}</LocalProvider>;
}
