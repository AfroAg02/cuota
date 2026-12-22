import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { currentDay, expensesInPeriod, weekIndexOf, weekResult } from '../lib/budget';
import { useData } from '../lib/data';
import { fmtDayShort, isValidKey } from '../lib/dates';
import { productUsage } from '../lib/derived';
import { hapticTap, hapticWarning } from '../lib/haptics';
import { fmtMoney, parseAmount } from '../lib/money';
import { useNav } from '../lib/nav';
import { catVar } from '../lib/palette';
import { productKey } from '../lib/stats';
import { CategoryEditor } from './common';
import { AppBar, Button, Field, Money, cx } from './ui';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const round2 = (n: number) => Math.round(n * 100) / 100;

interface Draft { name: string; amountText: string; categoryId: string; day: string }
/** Borrador del gasto nuevo: si sales sin guardar y vuelves, lo escrito sigue ahí. */
let draft: Draft | null = null;

type Errors = Partial<Record<'name' | 'amount' | 'category' | 'day', string>>;

export function ExpenseForm({ id }: { id?: string }) {
  const data = useData();
  const nav = useNav();
  const uid = useId();
  const b = data.data.budget!;
  const editing = id ? data.data.expenses.find((e) => e.id === id) : undefined;
  const cur = currentDay(b, data.today);

  const initial: Draft = editing
    ? { name: editing.name, amountText: String(editing.amount).replace('.', ','), categoryId: editing.categoryId, day: editing.day }
    : draft && isValidKey(draft.day) && draft.day >= b.start && draft.day <= cur
      ? draft
      : { name: '', amountText: '', categoryId: '', day: cur };

  const [name, setName] = useState(initial.name);
  const [amountText, setAmountText] = useState(initial.amountText);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [day, setDay] = useState(initial.day);
  const [errors, setErrors] = useState<Errors>({});
  const [newCat, setNewCat] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const saved = useRef(false);
  const latest = useRef<Draft>(initial);
  latest.current = { name, amountText, categoryId, day };

  useEffect(() => {
    if (id && !editing) nav.pop(); // el gasto ya no existe
  }, [id, editing, nav]);

  useEffect(() => () => {
    if (editing || saved.current) return;
    const d = latest.current;
    draft = d.name.trim() || d.amountText.trim() ? d : null;
  }, [editing]);

  const products = data.data.products;
  // Usos y último monto salen de los gastos, así son iguales aunque se hayan registrado en otro dispositivo.
  const usage = useMemo(() => productUsage(data.data.expenses, products), [data.data.expenses, products]);
  const lastAmountOf = (p: (typeof products)[number]) => usage.get(productKey(p.name))?.lastAmount ?? p.lastAmount;
  const exact = products.find((p) => productKey(p.name) === productKey(name));
  const suggestions = useMemo(() => {
    const q = norm(name);
    const u = (p: (typeof products)[number]) => usage.get(productKey(p.name)) ?? { uses: 0, lastUsed: 0, lastAmount: 0 };
    const sorted = [...products].sort((a, z) => u(z).uses - u(a).uses || u(z).lastUsed - u(a).lastUsed);
    const list = q ? sorted.filter((p) => norm(p.name).includes(q) && productKey(p.name) !== productKey(name)) : sorted;
    return list.slice(0, 6);
  }, [products, name, usage]);

  const catById = new Map(data.data.categories.map((c) => [c.id, c]));

  const pick = (p: (typeof products)[number]) => {
    setName(p.name);
    setCategoryId(p.categoryId);
    if (!amountText.trim()) setAmountText(String(lastAmountOf(p)).replace('.', ','));
    setErrors((e) => ({ ...e, name: undefined, category: undefined }));
    amountRef.current?.focus();
  };

  const onName = (v: string) => {
    setName(v);
    setErrors((e) => ({ ...e, name: undefined }));
    const match = products.find((p) => productKey(p.name) === productKey(v));
    if (match && !categoryId) setCategoryId(match.categoryId);
  };

  const submit = () => {
    const errs: Errors = {};
    const n = name.trim();
    const amount = parseAmount(amountText);
    if (!n) errs.name = 'Escribe qué compraste.';
    if (amount == null) errs.amount = 'Escribe un monto mayor que 0.';
    if (!categoryId) errs.category = 'Elige una categoría.';
    if (!isValidKey(day) || day < b.start || day > cur) {
      errs.day = `Elige una fecha entre el ${fmtDayShort(b.start)} y el ${fmtDayShort(cur)}.`;
    }
    if (errs.name || errs.amount || errs.category || errs.day) {
      setErrors(errs);
      const first = errs.name ? `${uid}-name` : errs.amount ? `${uid}-amount` : errs.category ? `${uid}-cat-first` : `${uid}-day`;
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return;
    }
    const amt = amount as number;
    const inPeriod = expensesInPeriod(b, data.data.expenses);
    const wi = weekIndexOf(b, day);
    const before = weekResult(b, inPeriod, wi);

    if (editing) {
      const sameWeek = weekIndexOf(b, editing.day) === wi;
      const after = round2(before.spent - (sameWeek ? editing.amount : 0) + amt);
      data.updateExpense(editing.id, { name: n, amount: amt, categoryId, day });
      saved.current = true;
      nav.pop();
      if (after > before.budget && after > before.spent) {
        hapticWarning();
        nav.openWeekAlert({ overBy: round2(after - before.budget), spent: after, budget: before.budget, weekNumber: wi + 1 });
      } else {
        hapticTap();
        nav.showSnack('Cambios guardados');
      }
      return;
    }

    const created = data.addExpense({ day, amount: amt, name: n, categoryId });
    saved.current = true;
    draft = null;
    nav.pop();
    const after = round2(before.spent + amt);
    const undo = () => {
      data.deleteExpense(created.id);
      nav.showSnack('Gasto deshecho');
    };
    if (after > before.budget) {
      hapticWarning();
      nav.openWeekAlert({ overBy: round2(after - before.budget), spent: after, budget: before.budget, weekNumber: wi + 1, undo });
    } else {
      hapticTap();
      nav.showSnack('Gasto guardado', { label: 'Deshacer', run: () => data.deleteExpense(created.id) });
    }
  };

  const remove = () => {
    if (!editing) return;
    const removed = data.deleteExpense(editing.id);
    saved.current = true;
    nav.pop();
    nav.showSnack('Gasto eliminado', { label: 'Deshacer', run: () => removed && data.restoreExpense(removed) });
  };

  if (id && !editing) return null;

  return (
    <div className="page">
      <AppBar title={editing ? 'Editar gasto' : 'Registrar gasto'} onBack={nav.pop} />
      <form
        className="page-body form"
        noValidate
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <Field
          label="Producto"
          htmlFor={`${uid}-name`}
          error={errors.name}
          hint={
            exact
              ? <>Producto guardado. Último monto: {fmtMoney(lastAmountOf(exact))}.</>
              : name.trim()
                ? 'Producto nuevo: se guardará para elegirlo la próxima vez.'
                : undefined
          }
        >
          <input
            id={`${uid}-name`}
            className="input"
            value={name}
            maxLength={60}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="next"
            placeholder="Ej. Pan, Taxi, Medicina"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? `${uid}-name-err` : `${uid}-name-hint`}
            onChange={(e) => onName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); amountRef.current?.focus(); } }}
          />
        </Field>

        {suggestions.length > 0 && (
          <div className="suggest" role="group" aria-label={name.trim() ? 'Productos guardados parecidos' : 'Productos que usas seguido'}>
            {suggestions.map((p) => (
              <button key={p.id} type="button" className="chip" onClick={() => pick(p)}>
                <span className="cat-dot" style={{ background: catVar(catById.get(p.categoryId)?.color ?? 'pizarra') }} aria-hidden="true" />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        )}

        <Field label="Monto en pesos" htmlFor={`${uid}-amount`} error={errors.amount}>
          <div className="input-wrap">
            <span className="prefix" aria-hidden="true">$</span>
            <input
              id={`${uid}-amount`}
              ref={amountRef}
              className="input input-amount"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="0"
              value={amountText}
              aria-invalid={!!errors.amount}
              aria-describedby={errors.amount ? `${uid}-amount-err` : undefined}
              onChange={(e) => { setAmountText(e.target.value); setErrors((x) => ({ ...x, amount: undefined })); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
            />
          </div>
        </Field>

        <div className={cx('field', errors.category && 'field-error')}>
          <p className="t-label field-label" id={`${uid}-cat-l`}>Categoría</p>
          <div className="chips" role="radiogroup" aria-labelledby={`${uid}-cat-l`}>
            {data.data.categories.map((c, i) => (
              <button
                key={c.id}
                id={i === 0 ? `${uid}-cat-first` : undefined}
                type="button"
                role="radio"
                aria-checked={c.id === categoryId}
                className={cx('chip chip-cat', c.id === categoryId && 'chip-on')}
                onClick={() => { setCategoryId(c.id); setErrors((x) => ({ ...x, category: undefined })); }}
              >
                <span className="cat-dot" style={{ background: catVar(c.color) }} aria-hidden="true" />
                <span>{c.name}</span>
              </button>
            ))}
            <button type="button" className="chip chip-add" aria-expanded={newCat} onClick={() => setNewCat((v) => !v)}>
              <Plus aria-hidden="true" size={18} />
              <span>Nueva categoría</span>
            </button>
          </div>
          {errors.category && <p className="t-cap field-msg" role="alert">{errors.category}</p>}
        </div>

        {newCat && (
          <div className="card">
            <CategoryEditor
              others={data.data.categories}
              saveLabel="Crear y usar"
              onCancel={() => setNewCat(false)}
              onSave={(n, color) => {
                const c = data.addCategory(n, color);
                setCategoryId(c.id);
                setErrors((x) => ({ ...x, category: undefined }));
                setNewCat(false);
              }}
            />
          </div>
        )}

        <Field label="Fecha" htmlFor={`${uid}-day`} error={errors.day} hint={day === cur ? 'Hoy' : undefined}>
          <input
            id={`${uid}-day`}
            className="input"
            type="date"
            value={day}
            min={b.start}
            max={cur}
            aria-invalid={!!errors.day}
            aria-describedby={errors.day ? `${uid}-day-err` : undefined}
            onChange={(e) => { setDay(e.target.value); setErrors((x) => ({ ...x, day: undefined })); }}
          />
        </Field>

        {editing && (
          <Button variant="danger" icon={<Trash2 aria-hidden="true" size={20} />} onClick={remove}>
            Eliminar este gasto
          </Button>
        )}

        <div className="form-footer">
          <Button block type="submit">
            {editing ? 'Guardar cambios' : 'Guardar gasto'}
          </Button>
          {!editing && amountText && parseAmount(amountText) && (
            <p className="t-cap muted center" aria-hidden="true">Se sumará <Money v={parseAmount(amountText)!} /> al día {fmtDayShort(day)}</p>
          )}
        </div>
      </form>
    </div>
  );
}
