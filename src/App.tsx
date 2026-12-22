import { useEffect, useMemo } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { ChartColumn, Plus, ReceiptText, Server, Settings, Sun } from 'lucide-react';
import { AdminScreen, DesktopWelcome } from './components/AdminScreen';
import { LinkPage } from './components/SyncUi';
import { buildRecap, expensesInPeriod, isFinished, pendingRecapDay } from './lib/budget';
import { DataProvider, useData } from './lib/data';
import { NavProvider, useNav, type Page, type Tab } from './lib/nav';
import type { Prefs } from './lib/types';
import { BudgetForm } from './components/BudgetForm';
import { ExpenseForm } from './components/ExpenseForm';
import { ExpensesScreen } from './components/ExpensesScreen';
import { CategoriesPage, CategoryPage, ProductPage, ProductsPage } from './components/ManagePages';
import { Overlays } from './components/Overlays';
import { SettingsScreen } from './components/SettingsScreen';
import { StatsScreen } from './components/StatsScreen';
import { TodayScreen } from './components/TodayScreen';
import { cx } from './components/ui';

/** Tema, movimiento y barras del sistema según los ajustes y el teléfono. */
function useAppearance(prefs: Prefs) {
  useEffect(() => {
    const root = document.documentElement;
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      const scheme = prefs.theme === 'system' ? (dark.matches ? 'dark' : 'light') : prefs.theme;
      root.dataset.scheme = scheme;
      root.dataset.motion = prefs.reduceMotion || still.matches ? 'reduce' : 'full';
      void SystemBars.setStyle({ style: scheme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
    };
    apply();
    dark.addEventListener('change', apply);
    still.addEventListener('change', apply);
    return () => {
      dark.removeEventListener('change', apply);
      still.removeEventListener('change', apply);
    };
  }, [prefs.theme, prefs.reduceMotion]);
}

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'hoy', label: 'Hoy', icon: <Sun /> },
  { id: 'gastos', label: 'Gastos', icon: <ReceiptText /> },
  { id: 'stats', label: 'Estadísticas', icon: <ChartColumn /> },
  { id: 'ajustes', label: 'Ajustes', icon: <Settings /> },
];
const ADMIN_TAB = { id: 'admin' as Tab, label: 'Administración', icon: <Server /> };

function PageView({ page }: { page: Page }) {
  switch (page.k) {
    case 'link': return <LinkPage />;
    case 'expense': return <ExpenseForm key={page.id ?? 'new'} id={page.id} />;
    case 'budget': return <BudgetForm mode={page.mode} />;
    case 'categories': return <CategoriesPage />;
    case 'category': return <CategoryPage key={page.id ?? 'new'} id={page.id} />;
    case 'products': return <ProductsPage />;
    case 'product': return <ProductPage key={page.id} id={page.id} />;
  }
}

function Shell() {
  const { data, today } = useData();
  const nav = useNav();
  const b = data.budget!;
  const finished = isFinished(b, today);
  const overlayOpen = !!(nav.recap || nav.weekAlert || nav.confirm);
  const showFab = !finished && !nav.page && (nav.tab === 'hoy' || nav.tab === 'gastos');

  // Al abrir la app un día nuevo, aparece el cierre del día anterior.
  const inPeriod = useMemo(() => expensesInPeriod(b, data.expenses), [b, data.expenses]);
  useEffect(() => {
    if (nav.recap) return;
    const day = pendingRecapDay(b, today, data.recapSeenUntil);
    if (day) nav.openRecap(buildRecap(b, inPeriod, day, data.recapSeenUntil, false));
  }, [b, today, data.recapSeenUntil, nav.recap]);

  return (
    <>
      <div className="shell" inert={overlayOpen || !!nav.page} aria-hidden={nav.page ? true : undefined}>
        <div className={cx('stage', showFab && 'has-fab')}>
          <main className="screen" key={nav.tab}>
            {nav.tab === 'hoy' && <TodayScreen />}
            {nav.tab === 'gastos' && <ExpensesScreen />}
            {nav.tab === 'stats' && <StatsScreen />}
            {nav.tab === 'ajustes' && <SettingsScreen />}
            {nav.tab === 'admin' && <AdminScreen />}
          </main>

          {showFab && (
            <button type="button" className="fab" onClick={() => nav.push({ k: 'expense' })}>
              <Plus aria-hidden="true" />
              <span>Registrar gasto</span>
            </button>
          )}
        </div>
        <nav className="tabbar" aria-label="Secciones">
          {(window.cuotaDesktop ? [...TABS, ADMIN_TAB] : TABS).map((t) => (
            <button
              key={t.id}
              type="button"
              className={cx('tab', nav.tab === t.id && 'tab-on')}
              aria-current={nav.tab === t.id ? 'page' : undefined}
              onClick={() => nav.setTab(t.id)}
            >
              <span className="tab-pill" aria-hidden="true">{t.icon}</span>
              <span className="tab-label">{t.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {nav.page && (
        <div className="page-layer" inert={overlayOpen}>
          <PageView page={nav.page} />
        </div>
      )}
      <Overlays />
    </>
  );
}

function Root() {
  const { data, loaded } = useData();
  useAppearance(data.prefs);
  if (!loaded) return <div className="boot" aria-busy="true" />;
  if (!data.budget) return <>{window.cuotaDesktop ? <DesktopWelcome /> : <BudgetForm mode="setup" />}<Overlays /></>;
  return <Shell />;
}

export default function App() {
  return (
    <DataProvider>
      <NavProvider>
        <Root />
      </NavProvider>
    </DataProvider>
  );
}
