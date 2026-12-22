import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import type { Recap } from './budget';
import { useData } from './data';

export type Tab = 'hoy' | 'gastos' | 'stats' | 'ajustes' | 'admin';

export type Page =
  | { k: 'link' }
  | { k: 'expense'; id?: string }
  | { k: 'budget'; mode: 'edit' | 'new' }
  | { k: 'categories' }
  | { k: 'category'; id?: string }
  | { k: 'products' }
  | { k: 'product'; id: string };

export interface Snack {
  key: number;
  msg: string;
  action?: { label: string; run: () => void };
}

export interface ConfirmSpec {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export interface WeekAlert {
  overBy: number;
  spent: number;
  budget: number;
  weekNumber: number;
  undo?: () => void;
}

interface NavApi {
  tab: Tab;
  setTab(t: Tab): void;
  stack: Page[];
  page: Page | null;
  push(p: Page): void;
  pop(): void;
  snack: Snack | null;
  showSnack(msg: string, action?: Snack['action']): void;
  dismissSnack(): void;
  confirm: ConfirmSpec | null;
  askConfirm(c: ConfirmSpec): void;
  closeConfirm(): void;
  recap: Recap | null;
  openRecap(r: Recap): void;
  closeRecap(): void;
  weekAlert: WeekAlert | null;
  openWeekAlert(a: WeekAlert): void;
  closeWeekAlert(): void;
}

const Ctx = createContext<NavApi | null>(null);

export function useNav(): NavApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useNav fuera de NavProvider');
  return v;
}

export function NavProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<Tab>('hoy');
  const [stack, setStack] = useState<Page[]>([]);
  const [snack, setSnack] = useState<Snack | null>(null);
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [weekAlert, setWeekAlert] = useState<WeekAlert | null>(null);
  const snackKey = useRef(0);

  const setTab = useCallback((t: Tab) => { setTabState(t); setStack([]); }, []);
  const push = useCallback((p: Page) => setStack((s) => [...s, p]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const showSnack = useCallback((msg: string, action?: Snack['action']) => {
    snackKey.current += 1;
    setSnack({ key: snackKey.current, msg, action });
  }, []);
  const dismissSnack = useCallback(() => setSnack(null), []);
  const askConfirm = useCallback((c: ConfirmSpec) => setConfirm(c), []);
  const closeConfirm = useCallback(() => setConfirm(null), []);
  const openRecap = useCallback((r: Recap) => setRecap(r), []);
  // Cerrar un cierre de día real lo marca como visto (la vista previa de hoy no).
  const { markRecapSeen } = useData();
  const recapRef = useRef<Recap | null>(null);
  recapRef.current = recap;
  const closeRecap = useCallback(() => {
    const r = recapRef.current;
    if (r && !r.preview) markRecapSeen(r.day);
    setRecap(null);
  }, [markRecapSeen]);
  const openWeekAlert = useCallback((a: WeekAlert) => setWeekAlert(a), []);
  const closeWeekAlert = useCallback(() => setWeekAlert(null), []);

  // Botón/gesto "atrás" del sistema: cierra lo de más arriba y solo al final sale de la app.
  const latest = useRef({ tab, stack, confirm, recap, weekAlert });
  latest.current = { tab, stack, confirm, recap, weekAlert };
  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      const s = latest.current;
      if (s.confirm) return setConfirm(null);
      if (s.weekAlert) return setWeekAlert(null);
      if (s.recap) return closeRecap();
      if (s.stack.length) return setStack((st) => st.slice(0, -1));
      if (s.tab !== 'hoy') return setTabState('hoy');
      void CapApp.exitApp();
    });
    return () => { void sub.then((x) => x.remove()).catch(() => undefined); };
  }, [closeRecap]);

  const api = useMemo<NavApi>(
    () => ({
      tab, setTab, stack, page: stack[stack.length - 1] ?? null, push, pop,
      snack, showSnack, dismissSnack, confirm, askConfirm, closeConfirm,
      recap, openRecap, closeRecap, weekAlert, openWeekAlert, closeWeekAlert,
    }),
    [tab, setTab, stack, push, pop, snack, showSnack, dismissSnack, confirm, askConfirm, closeConfirm,
      recap, openRecap, closeRecap, weekAlert, openWeekAlert, closeWeekAlert],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
