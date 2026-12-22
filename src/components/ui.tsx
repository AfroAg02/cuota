import {
  useEffect, useId, useRef,
  type ButtonHTMLAttributes, type ReactNode,
} from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { fmtMoney, fmtNumber, spoken } from '../lib/money';
import { catVar } from '../lib/palette';
import type { PaletteId } from '../lib/types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Texto solo para lectores de pantalla. */
export function Sr({ children }: { children: ReactNode }) {
  return <span className="sr">{children}</span>;
}

/**
 * Importe: se ve "$5.318", pero el lector dice "5318 pesos"
 * (un lector en español diría "dólares" al ver el símbolo).
 */
export function Money({ v, signed }: { v: number; signed?: boolean }) {
  const visible = signed ? (Math.round(v * 100) === 0 ? '$0' : `${v > 0 ? '+' : '−'}$${fmtNumber(v)}`) : fmtMoney(v);
  const said = signed && Math.round(v * 100) !== 0 ? `${v > 0 ? 'más ' : 'menos '}${spoken(Math.abs(v))}` : spoken(v);
  return (
    <span className="money">
      <span aria-hidden="true">{visible}</span>
      <Sr>{said}</Sr>
    </span>
  );
}

type Variant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
  block?: boolean;
}

export function Button({ variant = 'filled', icon, block, className, children, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} className={cx('btn', `btn-${variant}`, block && 'btn-block', className)}>
      {icon}
      {children != null && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" {...rest} aria-label={label} className={cx('icon-btn', className)}>
      {children}
    </button>
  );
}

export function AppBar({ title, onBack, actions }: { title: string; onBack?: () => void; actions?: ReactNode }) {
  return (
    <header className="appbar">
      {onBack && (
        <IconButton label="Atrás" onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
      )}
      <h1 className="t-title appbar-title">{title}</h1>
      {actions && <div className="appbar-actions">{actions}</div>}
    </header>
  );
}

export function Field({
  label, hint, error, htmlFor, children,
}: { label: string; hint?: ReactNode; error?: string | null; htmlFor: string; children: ReactNode }) {
  return (
    <div className={cx('field', error && 'field-error')}>
      <label className="t-label field-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <p className="t-cap muted field-hint" id={`${htmlFor}-hint`}>{hint}</p>}
      {error && <p className="t-cap field-msg" id={`${htmlFor}-err`}>{error}</p>}
    </div>
  );
}

export function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={cx('seg', o.value === value && 'seg-on')}
          onClick={() => onChange(o.value)}
        >
          {o.value === value && <Check aria-hidden="true" size={18} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="row-item switch-row">
      <div className="grow">
        <p className="t-head" id={`${id}-l`}>{label}</p>
        {hint && <p className="t-cap muted" id={`${id}-h`}>{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={hint ? `${id}-h` : undefined}
        className={cx('switch', checked && 'switch-on')}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb">{checked && <Check aria-hidden="true" size={14} />}</span>
      </button>
    </div>
  );
}

/** Barra de progreso decorativa: la información está siempre en el texto de al lado. */
export function Bar({ value, tone = 'brand', size = 'm' }: { value: number; tone?: 'brand' | 'warn' | 'alert'; size?: 's' | 'm' | 'l' }) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  const over = value > 1;
  return (
    <div className={cx('bar', `bar-${size}`)} aria-hidden="true">
      <div className={cx('bar-fill', `tone-${tone}`, over && 'bar-over')} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function CatDot({ color }: { color: PaletteId }) {
  return <span className="cat-dot" style={{ background: catVar(color) }} aria-hidden="true" />;
}

export function Group({ children, label }: { children: ReactNode; label?: string }) {
  return <div className="group" role={label ? 'group' : undefined} aria-label={label}>{children}</div>;
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <p className="t-head">{title}</p>
      <p className="muted empty-body">{body}</p>
      {action}
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Diálogo modal: foco dentro al abrir, vuelve al botón que lo abrió, Escape cierra y Tab no se escapa. */
export function Dialog({
  title, children, actions, onClose, role = 'dialog', icon,
}: {
  title: string; children: ReactNode; actions: ReactNode; onClose: () => void; role?: 'dialog' | 'alertdialog'; icon?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = ref.current;
    const target = root?.querySelector<HTMLElement>('[data-autofocus]') ?? root;
    target?.focus();
    return () => { if (opener && document.contains(opener)) opener.focus(); };
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="scrim" onClick={onClose}>
      <div
        ref={ref}
        className="dialog"
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKey}
      >
        {icon && <div className="dialog-icon" aria-hidden="true">{icon}</div>}
        <h2 className="t-title" id={titleId}>{title}</h2>
        <div className="dialog-body" id={bodyId}>{children}</div>
        <div className="dialog-actions">{actions}</div>
      </div>
    </div>
  );
}
