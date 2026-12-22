import { useMemo } from 'react';
import { ArrowUp, Check, Receipt } from 'lucide-react';
import { currentDay, dayResult, expensesInPeriod, isFinished } from '../lib/budget';
import { useData } from '../lib/data';
import { addDays, capitalize, fmtDayMedium, type DayKey } from '../lib/dates';
import { useNav } from '../lib/nav';
import { ExpenseRow } from './common';
import { AppBar, EmptyState, Group, Money, cx } from './ui';

export function ExpensesScreen() {
  const { data, today } = useData();
  const nav = useNav();
  const b = data.budget!;
  const inPeriod = useMemo(() => expensesInPeriod(b, data.expenses), [b, data.expenses]);
  const cur = currentDay(b, today);
  const catById = new Map(data.categories.map((c) => [c.id, c]));

  const days = useMemo(() => {
    const set = new Set<DayKey>(inPeriod.map((e) => e.day));
    if (!isFinished(b, today)) set.add(cur);
    return [...set].sort().reverse();
  }, [inPeriod, b, today, cur]);

  return (
    <>
      <AppBar title="Gastos" />
      <div className="screen-body">
        {inPeriod.length === 0 ? (
          <EmptyState
            icon={<Receipt size={32} />}
            title="Aún no hay gastos"
            body="Cuando registres uno aparecerá aquí, agrupado por día."
          />
        ) : (
          days.map((d) => {
            const list = inPeriod.filter((e) => e.day === d).sort((a, z) => z.createdAt - a.createdAt);
            const r = dayResult(b, inPeriod, d);
            const isToday = d === cur && !isFinished(b, today);
            const tag = isToday ? 'Hoy' : d === addDays(cur, -1) ? 'Ayer' : null;
            return (
              <section key={d} className="day-group" aria-labelledby={`day-${d}`}>
                <div className="day-head">
                  <div className="grow">
                    <h2 className="t-head" id={`day-${d}`}>{capitalize(fmtDayMedium(d))}{tag ? `, ${tag.toLowerCase()}` : ''}</h2>
                    <p className={cx('t-cap', 'day-status', !isToday && r.kind === 'over' && 'text-warn')}>
                      {isToday ? (
                        r.diff >= 0 ? <>Quedan <Money v={r.diff} /> de tu cuota</> : <><ArrowUp aria-hidden="true" size={14} /> Pasado <Money v={-r.diff} /></>
                      ) : r.kind === 'over' ? (
                        <><ArrowUp aria-hidden="true" size={14} /> Te pasaste <Money v={-r.diff} /></>
                      ) : r.kind === 'exact' ? (
                        <><Check aria-hidden="true" size={14} /> Justo en la cuota</>
                      ) : (
                        <><Check aria-hidden="true" size={14} /> Ahorraste <Money v={r.diff} /></>
                      )}
                    </p>
                  </div>
                  <p className="t-head amount"><Money v={r.spent} /></p>
                </div>
                {list.length > 0 ? (
                  <Group>
                    {list.map((e) => (
                      <ExpenseRow key={e.id} expense={e} category={catById.get(e.categoryId)} onOpen={() => nav.push({ k: 'expense', id: e.id })} />
                    ))}
                  </Group>
                ) : (
                  <p className="muted empty-inline">Sin gastos este día.</p>
                )}
              </section>
            );
          })
        )}
      </div>
    </>
  );
}
