import { ChevronRight, Package, Palette, PiggyBank, Tags, Trash2 } from 'lucide-react';
import { periodDays, dailyBase } from '../lib/budget';
import { useData } from '../lib/data';
import { fmtDayMedium } from '../lib/dates';
import { useNav } from '../lib/nav';
import { catVar } from '../lib/palette';
import { SyncCard } from './SyncUi';
import { AppBar, Button, Group, Money, Segmented, Switch } from './ui';
import type { ThemePref } from '../lib/types';

function NavRow({ icon, title, sub, onClick }: { icon: React.ReactNode; title: string; sub: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="row-item row-btn" onClick={onClick}>
      <span className="row-icon" aria-hidden="true">{icon}</span>
      <span className="grow">
        <span className="t-head block">{title}</span>
        <span className="t-cap muted block">{sub}</span>
      </span>
      <ChevronRight aria-hidden="true" className="muted" />
    </button>
  );
}

export function SettingsScreen() {
  const api = useData();
  const { data, setPrefs, resetAll } = api;
  const nav = useNav();
  const b = data.budget!;
  const desktop = api.sync.platform === 'desktop';

  return (
    <>
      <AppBar title="Ajustes" />
      <div className="screen-body">
        <section aria-labelledby="set-budget">
          <h2 className="t-label muted section-title" id="set-budget">Presupuesto</h2>
          <Group>
            <NavRow
              icon={<PiggyBank />}
              title="Presupuesto actual"
              sub={<><Money v={b.total} /> del {fmtDayMedium(b.start)} al {fmtDayMedium(b.end)}, <Money v={dailyBase(b)} /> por día ({periodDays(b)} días)</>}
              onClick={() => nav.push({ k: 'budget', mode: 'edit' })}
            />
          </Group>
          <div className="actions">
            <Button variant="outlined" onClick={() => nav.push({ k: 'budget', mode: 'new' })}>Empezar un presupuesto nuevo</Button>
          </div>
        </section>

        {!desktop && (
          <section aria-labelledby="set-sync">
            <h2 className="t-label muted section-title" id="set-sync">Sincronización</h2>
            <SyncCard />
          </section>
        )}

        <section aria-labelledby="set-lists">
          <h2 className="t-label muted section-title" id="set-lists">Lo que registras</h2>
          <Group>
            <NavRow
              icon={<Tags />}
              title="Categorías"
              sub={<span className="cats-preview">{data.categories.slice(0, 6).map((c) => (
                <span key={c.id} className="cat-dot inline" style={{ background: catVar(c.color) }} aria-hidden="true" />
              ))}{data.categories.length} categorías</span>}
              onClick={() => nav.push({ k: 'categories' })}
            />
            <NavRow
              icon={<Package />}
              title="Productos guardados"
              sub={data.products.length === 0 ? 'Se guardan solos cuando registras un gasto' : `${data.products.length} guardados`}
              onClick={() => nav.push({ k: 'products' })}
            />
          </Group>
        </section>

        <section aria-labelledby="set-look">
          <h2 className="t-label muted section-title" id="set-look">Apariencia</h2>
          <div className="card stack">
            <div>
              <p className="t-head icon-title"><Palette aria-hidden="true" size={20} /> Tema</p>
              <Segmented<ThemePref>
                label="Tema de colores"
                value={data.prefs.theme}
                onChange={(theme) => setPrefs({ theme })}
                options={[
                  { value: 'system', label: 'Del teléfono' },
                  { value: 'light', label: 'Claro' },
                  { value: 'dark', label: 'Oscuro' },
                ]}
              />
            </div>
            <Switch
              label="Reducir animaciones"
              hint="El cierre del día aparece sin movimiento. También se respeta el ajuste del teléfono."
              checked={data.prefs.reduceMotion}
              onChange={(reduceMotion) => setPrefs({ reduceMotion })}
            />
          </div>
        </section>

        <section aria-labelledby="set-data">
          <h2 className="t-label muted section-title" id="set-data">Tus datos</h2>
          <p className="muted">
            {desktop
              ? 'Todo se guarda solo en este PC. No hay cuenta ni se envía nada a internet; los teléfonos vinculados se conectan directamente a este equipo.'
              : 'Todo se guarda solo en este teléfono. No hay cuenta ni se envía nada a internet; solo se comparte con el PC que vincules, de forma cifrada.'}
          </p>
          <div className="actions">
            <Button
              variant="danger"
              icon={<Trash2 aria-hidden="true" size={20} />}
              onClick={() => nav.askConfirm({
                title: '¿Borrar todos los datos?',
                body: desktop
                  ? 'Se eliminan el presupuesto, los gastos, los productos y las categorías propias, y se desvinculan los teléfonos (conservan sus datos). No se puede deshacer.'
                  : 'Se eliminan el presupuesto, los gastos, los productos y las categorías propias de este teléfono y se desvincula del PC (el PC conserva su copia). No se puede deshacer.',
                confirmLabel: 'Borrar todo',
                danger: true,
                onConfirm: () => { resetAll(); nav.setTab('hoy'); },
              })}
            >
              Borrar todos los datos
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
