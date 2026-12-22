import { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { catVar, PALETTE } from '../lib/palette';
import type { Category, Expense, PaletteId } from '../lib/types';
import { Button, Field, Money, cx } from './ui';

export function CatMark({ color }: { color: PaletteId }) {
  return (
    <span className="cat-mark" aria-hidden="true">
      <span className="cat-dot" style={{ background: catVar(color) }} />
    </span>
  );
}

/** Fila de gasto: toda la fila es el botón que abre la edición. */
export function ExpenseRow({ expense, category, onOpen }: { expense: Expense; category?: Category; onOpen: () => void }) {
  return (
    <button type="button" className="row-item row-btn" onClick={onOpen}>
      <CatMark color={category?.color ?? 'pizarra'} />
      <span className="grow">
        <span className="t-head clamp2 block">{expense.name}</span>
        <span className="t-cap muted block">{category?.name ?? 'Sin categoría'}</span>
      </span>
      <span className="t-head amount"><Money v={expense.amount} /></span>
    </button>
  );
}

export function ColorPicker({ value, onChange }: { value: PaletteId; onChange: (c: PaletteId) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Color de la categoría">
      {PALETTE.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={p.id === value}
          aria-label={p.label}
          className={cx('swatch', p.id === value && 'swatch-on')}
          style={{ background: catVar(p.id) }}
          onClick={() => onChange(p.id)}
        >
          {p.id === value && <Check aria-hidden="true" size={22} strokeWidth={3} />}
        </button>
      ))}
    </div>
  );
}

/** Formulario de categoría: se usa dentro del gasto y en la pantalla de categorías. */
export function CategoryEditor({
  initial, others, saveLabel, onSave, onCancel, onDelete,
}: {
  initial?: { name: string; color: PaletteId };
  others: Category[];
  saveLabel: string;
  onSave: (name: string, color: PaletteId) => void;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState<PaletteId>(initial?.color ?? 'azul');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const n = name.trim();
    if (!n) return setError('Escribe un nombre para la categoría.');
    if (others.some((c) => c.name.trim().toLowerCase() === n.toLowerCase())) {
      return setError('Ya existe una categoría con ese nombre.');
    }
    onSave(n, color);
  };

  return (
    <div className="editor">
      <Field label="Nombre de la categoría" htmlFor={`${id}-n`} error={error}>
        <input
          id={`${id}-n`}
          className="input"
          value={name}
          maxLength={24}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-n-err` : undefined}
          onChange={(e) => { setName(e.target.value); setError(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
        />
      </Field>
      <ColorPicker value={color} onChange={setColor} />
      <div className="actions">
        <Button onClick={submit}>{saveLabel}</Button>
        {onCancel && <Button variant="text" onClick={onCancel}>Cancelar</Button>}
        {onDelete && <Button variant="danger" onClick={onDelete}>Eliminar categoría</Button>}
      </div>
    </div>
  );
}
