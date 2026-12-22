import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, DollarSign } from 'lucide-react';
import { dailyBase, periodDays } from '../lib/budget';
import { useData } from '../lib/data';
import { addDays, fmtDayWithYear, isValidKey } from '../lib/dates';
import { fmtNumber, parseAmount } from '../lib/money';
import { useNav } from '../lib/nav';
import { AppBar, Button, Field, Money } from './ui';

export type BudgetMode = 'setup' | 'edit' | 'new';

export function BudgetForm({ mode }: { mode: BudgetMode }) {
  const { data, today, setBudget } = useData();
  const nav = useNav();
  const uid = useId();
  const current = data.budget;
  const start = mode === 'edit' && current ? current.start : today;

  const [pesosText, setPesosText] = useState(mode === 'edit' && current ? String(current.total).replace('.', ',') : '');
  const [usdOpen, setUsdOpen] = useState(false);
  const [usdText, setUsdText] = useState('');
  const [rateText, setRateText] = useState('');
  const [end, setEnd] = useState(mode === 'edit' && current ? current.end : '');
  const [errors, setErrors] = useState<Partial<Record<'pesos' | 'end', string>>>({});

  const pesos = parseAmount(pesosText) ?? 0;
  const usd = usdOpen ? parseAmount(usdText) ?? 0 : 0;
  const rate = usdOpen ? parseAmount(rateText) ?? 0 : 0;
  const total = Math.round((pesos + usd * rate) * 100) / 100;

  const endValid = isValidKey(end) && end >= start;
  const preview = total > 0 && endValid ? { total, start, end } : null;
  const days = preview ? periodDays(preview) : 0;
  const base = preview ? dailyBase(preview) : 0;

  const finish = () => {
    if (!preview) return;
    setBudget(preview);
    if (mode !== 'setup') {
      nav.pop();
      nav.showSnack(mode === 'edit' ? 'Presupuesto actualizado' : 'Presupuesto nuevo listo');
    }
  };

  const submit = () => {
    const errs: typeof errors = {};
    if (total <= 0) errs.pesos = 'Escribe cuánto dinero tienes.';
    if (!isValidKey(end)) errs.end = 'Elige hasta qué día quieres que te alcance.';
    else if (end < start) errs.end = 'Ese día ya pasó. Elige hoy o una fecha posterior.';
    if (!errs.pesos && !errs.end && preview && dailyBase(preview) < 1) {
      errs.pesos = 'Con ese dinero no llega ni a 1 peso por día. Revisa el monto o la fecha.';
    }
    if (errs.pesos || errs.end) {
      setErrors(errs);
      requestAnimationFrame(() => document.getElementById(errs.pesos ? `${uid}-pesos` : `${uid}-end`)?.focus());
      return;
    }
    if (mode === 'new') {
      nav.askConfirm({
        title: '¿Empezar un presupuesto nuevo?',
        body: 'Reemplaza al actual. Tus gastos anteriores se conservan, pero ya no cuentan en los cálculos. Los productos y las categorías se mantienen.',
        confirmLabel: 'Empezar uno nuevo',
        onConfirm: finish,
      });
      return;
    }
    finish();
  };

  const form = (
    <form className="page-body form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {mode === 'setup' && (
        <div className="intro">
          <h1 className="t-title">¿Con cuánto cuentas?</h1>
          <p className="muted">Dime cuántos pesos tienes y hasta qué día. Te calculo cuánto puedes gastar por día y por semana.</p>
        </div>
      )}
      {mode === 'edit' && (
        <p className="muted">Cambiar el total o la fecha recalcula la cuota de todos los días del período, también los que ya pasaron.</p>
      )}

      <Field label="Dinero que tienes, en pesos" htmlFor={`${uid}-pesos`} error={errors.pesos}>
        <div className="input-wrap">
          <span className="prefix" aria-hidden="true">$</span>
          <input
            id={`${uid}-pesos`}
            className="input input-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={pesosText}
            aria-invalid={!!errors.pesos}
            aria-describedby={errors.pesos ? `${uid}-pesos-err` : undefined}
            onChange={(e) => { setPesosText(e.target.value); setErrors((x) => ({ ...x, pesos: undefined })); }}
          />
        </div>
      </Field>

      <div>
        <Button
          variant="text"
          icon={<DollarSign aria-hidden="true" size={20} />}
          aria-expanded={usdOpen}
          aria-controls={`${uid}-usd`}
          onClick={() => setUsdOpen((v) => !v)}
        >
          Tengo dólares también
          {usdOpen ? <ChevronUp aria-hidden="true" size={18} /> : <ChevronDown aria-hidden="true" size={18} />}
        </Button>
        {usdOpen && (
          <div className="card usd" id={`${uid}-usd`}>
            <Field label="Dólares" htmlFor={`${uid}-usd-n`}>
              <input id={`${uid}-usd-n`} className="input" inputMode="decimal" autoComplete="off" placeholder="Ej. 120"
                value={usdText} onChange={(e) => setUsdText(e.target.value)} />
            </Field>
            <Field label="Pesos que vale cada dólar" htmlFor={`${uid}-usd-r`}>
              <input id={`${uid}-usd-r`} className="input" inputMode="decimal" autoComplete="off" placeholder="Ej. 900"
                value={rateText} onChange={(e) => setRateText(e.target.value)} />
            </Field>
            {usd > 0 && rate > 0 && (
              <p className="t-cap muted">{fmtNumber(usd)} × {fmtNumber(rate)} = <Money v={usd * rate} /></p>
            )}
          </div>
        )}
      </div>

      <Field
        label="Hasta qué día"
        htmlFor={`${uid}-end`}
        error={errors.end}
        hint={`Toca el cuadro para elegir el día. Ese día también cuenta. Empiezas hoy, ${fmtDayWithYear(start)}.`}
      >
        <input
          id={`${uid}-end`}
          className="input"
          type="date"
          value={end}
          min={start}
          max={addDays(start, 730)}
          aria-invalid={!!errors.end}
          aria-describedby={errors.end ? `${uid}-end-err` : `${uid}-end-hint`}
          onChange={(e) => { setEnd(e.target.value); setErrors((x) => ({ ...x, end: undefined })); }}
        />
      </Field>

      <div className="card preview" aria-live="polite">
        {preview ? (
          <>
            <p className="t-head">{days} {days === 1 ? 'día' : 'días'} para <Money v={total} /></p>
            <div className="preview-grid">
              <div>
                <p className="t-label muted">Puedes gastar por día</p>
                <p className="t-title"><Money v={base} /></p>
              </div>
              {days >= 7 && (
                <div>
                  <p className="t-label muted">Por semana</p>
                  <p className="t-title"><Money v={base * 7} /></p>
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="muted">Cuando pongas el dinero y el día final verás aquí cuánto puedes gastar por día y por semana.</p>
        )}
      </div>

      <div className="form-footer">
        <Button block type="submit">
          {mode === 'setup' ? 'Empezar' : mode === 'edit' ? 'Guardar cambios' : 'Empezar presupuesto nuevo'}
        </Button>
      </div>
    </form>
  );

  if (mode === 'setup') return <div className="page setup">{form}</div>;
  return (
    <div className="page">
      <AppBar title={mode === 'edit' ? 'Editar presupuesto' : 'Presupuesto nuevo'} onBack={nav.pop} />
      {form}
    </div>
  );
}
