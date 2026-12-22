import { useMemo, useState } from 'react';
import { ChartColumn, TrendingUp } from 'lucide-react';
import { currentDay, expensesInPeriod, weekIndexOf, weekInfo } from '../lib/budget';
import { useData } from '../lib/data';
import { capitalize, fmtDayShort, WEEKDAYS_LONG, minKey } from '../lib/dates';
import { fmtMoney } from '../lib/money';
import { useNav } from '../lib/nav';
import { catVar } from '../lib/palette';
import { byCategory, byProduct, byWeekday } from '../lib/stats';
import { AppBar, Button, EmptyState, Money, Segmented, cx } from './ui';

type Range = 'week' | 'all';

export function StatsScreen() {
  const { data, today } = useData();
  const nav = useNav();
  const b = data.budget!;
  const [range, setRange] = useState<Range>('all');

  const cur = currentDay(b, today);
  const week = weekInfo(b, weekIndexOf(b, cur));
  const from = range === 'week' ? week.start : b.start;
  const to = range === 'week' ? week.end : b.end;

  const list = useMemo(
    () => expensesInPeriod(b, data.expenses).filter((e) => e.day >= from && e.day <= to),
    [b, data.expenses, from, to],
  );
  const total = list.reduce((s, e) => s + e.amount, 0);
  const cats = useMemo(() => byCategory(list, data.categories), [list, data.categories]);
  const prods = useMemo(() => byProduct(list).slice(0, 8), [list]);
  const weekdays = useMemo(() => byWeekday(list, from, minKey(to, cur)), [list, from, to, cur]);

  const maxCat = Math.max(1, ...cats.map((c) => c.total));
  const maxProd = Math.max(1, ...prods.map((p) => p.total));
  const maxDay = Math.max(1, ...weekdays.map((d) => d.avg));
  const topDay = weekdays.reduce((best, d) => (d.avg > best.avg ? d : best), weekdays[0]);
  const catById = new Map(data.categories.map((c) => [c.id, c]));

  return (
    <>
      <AppBar title="Estadísticas" />
      <div className="screen-body">
        <Segmented
          label="Período a analizar"
          value={range}
          onChange={setRange}
          options={[{ value: 'week', label: 'Esta semana' }, { value: 'all', label: 'Todo el período' }]}
        />

        {list.length === 0 ? (
          <EmptyState
            icon={<ChartColumn size={32} />}
            title="Todavía no hay datos"
            body={range === 'week' ? 'No hay gastos en esta semana.' : 'Registra gastos y aquí verás en qué se va el dinero.'}
            action={<Button onClick={() => nav.push({ k: 'expense' })}>Registrar gasto</Button>}
          />
        ) : (
          <>
            <p className="stats-total">
              <span className="t-label muted block">
                {range === 'week' ? `Del ${fmtDayShort(week.start)} al ${fmtDayShort(week.end)}` : `Del ${fmtDayShort(b.start)} al ${fmtDayShort(b.end)}`}
              </span>
              <span className="t-title"><Money v={total} /></span>
              <span className="t-body muted"> en {list.length} {list.length === 1 ? 'gasto' : 'gastos'}</span>
            </p>

            <section className="card" aria-labelledby="st-cat">
              <h2 className="t-head" id="st-cat">Por categoría</h2>
              <ul className="rank">
                {cats.map((c) => (
                  <li key={c.id} className="rank-item">
                    <div className="between">
                      <p className="t-body clamp2"><span className="cat-dot inline" style={{ background: catVar(c.color) }} aria-hidden="true" />{c.name}</p>
                      <p className="t-body amount"><Money v={c.total} /></p>
                    </div>
                    <div className="rank-bar" aria-hidden="true">
                      <span style={{ width: `${(c.total / maxCat) * 100}%`, background: catVar(c.color) }} />
                    </div>
                    <p className="t-cap muted">{Math.round(c.share * 100)} % del gasto, {c.count} {c.count === 1 ? 'gasto' : 'gastos'}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card" aria-labelledby="st-prod">
              <h2 className="t-head" id="st-prod">Productos en los que más gastas</h2>
              <ul className="rank">
                {prods.map((p) => {
                  const cat = catById.get(p.categoryId);
                  return (
                    <li key={p.key} className="rank-item">
                      <div className="between">
                        <p className="t-body clamp2">{p.name}</p>
                        <p className="t-body amount"><Money v={p.total} /></p>
                      </div>
                      <div className="rank-bar" aria-hidden="true">
                        <span style={{ width: `${(p.total / maxProd) * 100}%`, background: catVar(cat?.color ?? 'pizarra') }} />
                      </div>
                      <p className="t-cap muted">
                        {cat?.name ?? 'Sin categoría'}, {p.count} {p.count === 1 ? 'vez' : 'veces'}, promedio {fmtMoney(p.avg)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="card" aria-labelledby="st-day">
              <h2 className="t-head" id="st-day">Por día de la semana</h2>
              <p className="t-cap muted">Promedio gastado en cada tipo de día.</p>
              <ul className="rank">
                {weekdays.map((d) => (
                  <li key={d.weekday} className="rank-item">
                    <div className="between">
                      <p className={cx('t-body', topDay.avg > 0 && d.weekday === topDay.weekday && 'strong')}>
                        {capitalize(WEEKDAYS_LONG[d.weekday])}
                        {topDay.avg > 0 && d.weekday === topDay.weekday && (
                          <span className="tag"><TrendingUp aria-hidden="true" size={14} /> Más alto</span>
                        )}
                      </p>
                      <p className="t-body amount"><Money v={d.avg} /></p>
                    </div>
                    <div className="rank-bar" aria-hidden="true">
                      <span style={{ width: `${(d.avg / maxDay) * 100}%`, background: 'var(--brand)' }} />
                    </div>
                    <p className="t-cap muted">
                      {d.occurrences === 0 ? 'Aún no ha pasado ningún día así' : <>Total <Money v={d.total} /> en {d.occurrences} {d.occurrences === 1 ? 'día' : 'días'}</>}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </>
  );
}
