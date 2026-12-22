import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowUp, ArrowUpRight, Check, Eye, EyeOff, Flag, Minus, Moon, TriangleAlert } from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import {
  buildRecap, currentDay, dailyBase, dayResult, daysLeft, expensesInPeriod, isFinished, periodDays,
  savedBefore, totalSpent, weekCells, weekIndexOf, weekResult, weeksCount, type WeekCell,
} from '../lib/budget';
import { useData } from '../lib/data';
import { capitalize, diffDays, fmtDayLong, fmtDayMedium, fmtDayShort, WEEKDAYS_INITIAL, WEEKDAYS_LONG, weekdayIndex } from '../lib/dates';
import { fmtMoney, spoken } from '../lib/money';
import { useNav } from '../lib/nav';
import { ExpenseRow } from './common';
import { SyncChip } from './SyncUi';
import { Bar, Button, Group, Money, Sr, cx } from './ui';

export function TodayScreen() {
  const { data, today } = useData();
  const nav = useNav();
  const b = data.budget!;
  const inPeriod = useMemo(() => expensesInPeriod(b, data.expenses), [b, data.expenses]);

  if (isFinished(b, today)) return <FinishedView />;

  const cur = currentDay(b, today);
  const day = dayResult(b, inPeriod, cur);
  const wi = weekIndexOf(b, cur);
  const week = weekResult(b, inPeriod, wi);
  const cells = weekCells(b, inPeriod, wi, cur);
  const dayNumber = diffDays(cur, b.start) + 1;
  const todays = data.expenses
    .filter((e) => e.day === cur)
    .sort((a, z) => z.createdAt - a.createdAt);
  const catById = new Map(data.categories.map((c) => [c.id, c]));

  const dayTone = day.diff < 0 ? 'warn' : 'brand';

  return (
    <div className="screen-body">
      <div className="today-head">
        <h1 className="t-label muted">{capitalize(fmtDayLong(cur))}</h1>
        <p className="t-label muted">Día {dayNumber} de {periodDays(b)}</p>
      </div>
      <SyncChip />

      {week.over && (
        <div className="banner banner-alert" role="status">
          <TriangleAlert aria-hidden="true" />
          <div>
            <p className="t-head">Te pasaste de la semana por <Money v={week.overBy} /></p>
            <p className="t-cap">Llevas <Money v={week.spent} /> de <Money v={week.budget} /> en la semana {wi + 1}.</p>
          </div>
        </div>
      )}

      <section className="hero" aria-labelledby="hero-label">
        <p className="t-label muted" id="hero-label">Gastado hoy</p>
        <p className="t-display hero-number"><Money v={day.spent} /></p>
        <Bar value={day.allowance > 0 ? day.spent / day.allowance : 0} tone={dayTone} size="l" />
        <p className={cx('hero-sentence', day.diff < 0 && 'is-over')}>
          {day.spent === 0 && <>Hoy puedes gastar hasta <strong><Money v={day.allowance} /></strong>.</>}
          {day.spent > 0 && day.diff > 0 && <>Te quedan <strong><Money v={day.diff} /></strong> de tu cuota de <Money v={day.allowance} />.</>}
          {day.diff === 0 && day.spent > 0 && <>Justo en tu cuota de <Money v={day.allowance} />.</>}
          {day.diff < 0 && (
            <>
              <ArrowUpRight aria-hidden="true" size={20} className="inline-icon" />
              Te pasaste <strong><Money v={-day.diff} /></strong> de tu cuota de <Money v={day.allowance} />.
            </>
          )}
        </p>
        {day.diff < 0 && !week.over && (
          <p className="t-cap muted">Un día fuerte no es problema mientras la semana cierre dentro de su límite.</p>
        )}
      </section>

      <section className="card week" aria-labelledby="week-title">
        <div className="between">
          <h2 className="t-head" id="week-title">Semana {wi + 1} de {weeksCount(b)}</h2>
          <p className="t-cap muted">{fmtDayShort(week.start)} a {fmtDayShort(week.end)}</p>
        </div>
        <p className="week-line">
          <span className="t-title"><Money v={week.spent} /></span>
          <span className="t-body muted"> de </span>
          <span className="t-body"><Money v={week.budget} /></span>
        </p>
        <Bar value={week.budget > 0 ? week.spent / week.budget : 0} tone={week.over ? 'alert' : 'brand'} size="m" />
        <p className="t-cap">
          {week.over
            ? <>Te pasaste <strong><Money v={week.overBy} /></strong> esta semana.</>
            : <>Te quedan <strong><Money v={week.left} /></strong> esta semana.</>}
        </p>
        <WeekStrip cells={cells} />
      </section>

      <SavingsReveal
        saved={savedBefore(b, inPeriod, cur)}
        allowance={day.allowance}
        spentToday={day.spent}
        remaining={b.total - totalSpent(b, inPeriod)}
        daysLeft={daysLeft(b, cur)}
        endLabel={fmtDayShort(b.end)}
        firstDay={dayNumber === 1}
      />

      <section aria-labelledby="today-list">
        <div className="between list-head">
          <h2 className="t-head" id="today-list">Gastos de hoy</h2>
          <Button
            variant="text"
            icon={<Moon aria-hidden="true" size={18} />}
            onClick={() => nav.openRecap(buildRecap(b, inPeriod, cur, data.recapSeenUntil, true))}
          >
            Ver cierre del día
          </Button>
        </div>
        {todays.length === 0 ? (
          <p className="muted empty-inline">Todavía no registraste gastos hoy.</p>
        ) : (
          <Group>
            {todays.map((e) => (
              <ExpenseRow key={e.id} expense={e} category={catById.get(e.categoryId)} onOpen={() => nav.push({ k: 'expense', id: e.id })} />
            ))}
          </Group>
        )}
      </section>
    </div>
  );
}

const CELL_ICON: Record<WeekCell['state'], React.ReactNode> = {
  saved: <Check aria-hidden="true" size={16} strokeWidth={3} />,
  empty: <Check aria-hidden="true" size={16} strokeWidth={3} />,
  exact: <Minus aria-hidden="true" size={16} strokeWidth={3} />,
  over: <ArrowUp aria-hidden="true" size={16} strokeWidth={3} />,
  today: null,
  future: null,
};

function cellLabel(c: WeekCell): string {
  const name = capitalize(WEEKDAYS_LONG[weekdayIndex(c.day)]);
  const d = `${name} ${fmtDayShort(c.day)}`;
  switch (c.state) {
    case 'future': return `${d}: todavía no llega.`;
    case 'today': return `${d}, hoy: llevas ${spoken(c.spent)} de ${spoken(c.allowance)}.`;
    case 'empty': return `${d}: no gastaste, ahorraste ${spoken(c.allowance)}.`;
    case 'saved': return `${d}: gastaste ${spoken(c.spent)}, ahorraste ${spoken(c.allowance - c.spent)}.`;
    case 'exact': return `${d}: gastaste justo tu cuota, ${spoken(c.spent)}.`;
    case 'over': return `${d}: gastaste ${spoken(c.spent)}, ${spoken(c.spent - c.allowance)} de más.`;
  }
}

/** Una columna por día: la altura es lo gastado frente a la cuota; el icono dice si ahorraste o te pasaste. */
function WeekStrip({ cells }: { cells: WeekCell[] }) {
  return (
    <ul className="strip" aria-label="Cómo va cada día de la semana">
      {cells.map((c) => {
        const ratio = c.allowance > 0 ? c.spent / c.allowance : 0;
        const todayOver = c.state === 'today' && c.spent > c.allowance;
        return (
          <li key={c.day} className={cx('cell', `cell-${c.state}`, todayOver && 'cell-over')} aria-current={c.state === 'today' ? 'date' : undefined}>
            <Sr>{cellLabel(c)}</Sr>
            <span className="cell-day" aria-hidden="true">{WEEKDAYS_INITIAL[weekdayIndex(c.day)]}</span>
            <span className="cell-bar" aria-hidden="true">
              <span className="cell-fill" style={{ height: `${Math.min(1, ratio) * 100}%` }} />
            </span>
            <span className="cell-mark" aria-hidden="true">{todayOver ? CELL_ICON.over : CELL_ICON[c.state]}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** El ahorro queda oculto hasta que se pide; se vuelve a ocultar al salir de la app. */
function SavingsReveal({
  saved, allowance, spentToday, remaining, daysLeft: left, endLabel, firstDay,
}: {
  saved: number; allowance: number; spentToday: number; remaining: number; daysLeft: number; endLabel: string; firstDay: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  useEffect(() => {
    const sub = CapApp.addListener('pause', () => setOpen(false));
    return () => { void sub.then((s) => s.remove()).catch(() => undefined); };
  }, []);

  const margin = Math.max(0, allowance + saved);
  const marginLeft = margin - spentToday;
  const perDay = left > 0 ? Math.max(0, Math.floor(remaining / left)) : 0;

  return (
    <section className="reveal" aria-label="Ahorro acumulado">
      <Button
        variant="tonal"
        block
        icon={open ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? 'Ocultar el ahorro' : 'Ver cuánto llevo ahorrado'}
      </Button>
      {open && (
        <div className="card savings" id={id}>
          {firstDay ? (
            <p>Hoy es tu primer día: todavía no hay días cerrados, así que aún no hay ahorro que mostrar.</p>
          ) : (
            <>
              <div className="stat">
                <p className="t-label muted">{saved >= 0 ? 'Ahorrado en los días anteriores' : 'Pasado en los días anteriores'}</p>
                <p className={cx('t-title', saved < 0 && 'text-warn')}><Money v={saved} signed /></p>
              </div>
              <div className="stat">
                <p className="t-label muted">Hoy podrías gastar hasta</p>
                <p className="t-title"><Money v={margin} /></p>
                <p className="t-cap muted">
                  Tu cuota de hoy (<Money v={allowance} />) más lo ahorrado.
                  {spentToday > 0 && (marginLeft >= 0
                    ? <> Ya gastaste <Money v={spentToday} />, te quedan <Money v={marginLeft} /> de ese margen.</>
                    : <> Ya gastaste <Money v={spentToday} />, te pasaste <Money v={-marginLeft} /> de ese margen.</>)}
                </p>
              </div>
            </>
          )}
          <div className="stat">
            <p className="t-label muted">Si repartes lo que queda hasta el {endLabel}</p>
            <p className="t-title"><Money v={perDay} /> <span className="t-body muted">por día</span></p>
            <p className="t-cap muted">Quedan <Money v={Math.max(0, remaining)} /> para {left} {left === 1 ? 'día' : 'días'}.</p>
          </div>
        </div>
      )}
    </section>
  );
}

function FinishedView() {
  const { data } = useData();
  const nav = useNav();
  const b = data.budget!;
  const spent = totalSpent(b, expensesInPeriod(b, data.expenses));
  const left = b.total - spent;
  return (
    <div className="screen-body">
      <div className="today-head">
        <h1 className="t-label muted">Presupuesto terminado</h1>
      </div>
      <section className="hero" aria-labelledby="fin-label">
        <p className="t-label muted" id="fin-label">Gastaste en total</p>
        <p className="t-display hero-number"><Money v={spent} /></p>
        <Bar value={b.total > 0 ? spent / b.total : 0} tone={left < 0 ? 'warn' : 'brand'} size="l" />
        <p className="hero-sentence">
          <Flag aria-hidden="true" size={20} className="inline-icon" />
          {left >= 0
            ? <>De <Money v={b.total} /> te sobraron <strong><Money v={left} /></strong>.</>
            : <>De <Money v={b.total} /> te pasaste <strong><Money v={-left} /></strong>.</>}
        </p>
        <p className="t-cap muted">Del {fmtDayMedium(b.start)} al {fmtDayMedium(b.end)}, {fmtMoney(dailyBase(b))} por día.</p>
      </section>
      <div className="actions">
        <Button onClick={() => nav.setTab('stats')}>Ver estadísticas</Button>
        <Button variant="outlined" onClick={() => nav.push({ k: 'budget', mode: 'new' })}>Empezar un presupuesto nuevo</Button>
      </div>
    </div>
  );
}
