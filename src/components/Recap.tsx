import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { DayKind, Recap } from '../lib/budget';
import { fmtDayLong } from '../lib/dates';
import { hapticSuccess, hapticWarning } from '../lib/haptics';
import { fmtMoney, spoken } from '../lib/money';
import { Button, Money, Sr, cx } from './ui';

const reduced = () => document.documentElement.dataset.motion === 'reduce';

/** Cuenta desde 0 hasta el valor; con "reducir animaciones" muestra el valor final al instante. */
function useCountUp(target: number, ms = 900): number {
  const [v, setV] = useState(() => (reduced() ? target : 0));
  useEffect(() => {
    if (reduced() || target === 0) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    // pequeña espera para que el frasco ya esté en escena
    const id = window.setTimeout(() => { raf = requestAnimationFrame(step); }, 350);
    return () => { window.clearTimeout(id); cancelAnimationFrame(raf); };
  }, [target, ms]);
  return v;
}

const COINS: [number, number][] = [
  [92, 190], [120, 190], [148, 190],
  [106, 167], [134, 167],
  [120, 144],
];
const COINS_OVER: [number, number][] = [[106, 121], [134, 121]];

function Coin({ x, y, i, big }: { x: number; y: number; i: number; big?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="coin" style={{ animationDelay: `${i * 130}ms` }}>
        <circle r={big ? 14 : 13} fill="var(--coin)" stroke="var(--coin-edge)" strokeWidth="2" />
        <circle r={big ? 8.5 : 8} fill="none" stroke="var(--coin-edge)" strokeWidth="1.5" opacity="0.65" />
      </g>
    </g>
  );
}

function Spark({ x, y, d, s }: { x: number; y: number; d: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="spark" style={{ animationDelay: `${d}ms` }}>
        <path d={`M0 ${-10 * s} L${2.6 * s} ${-2.6 * s} L${10 * s} 0 L${2.6 * s} ${2.6 * s} L0 ${10 * s} L${-2.6 * s} ${2.6 * s} L${-10 * s} 0 L${-2.6 * s} ${-2.6 * s} Z`} fill="var(--coin)" stroke="var(--coin-edge)" strokeWidth="1.2" strokeLinejoin="round" />
      </g>
    </g>
  );
}

/**
 * Frasco de monedas. Ahorro: las monedas caen y brilla una vez. Pasado: el frasco rebosa y la tapa se
 * desliza, sin dramatismo. El estado final es el que se ve con "reducir animaciones".
 */
function RecapArt({ kind }: { kind: DayKind }) {
  const over = kind === 'over';
  return (
    <svg className="recap-art" viewBox="0 0 240 240" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="216" rx="64" ry="6" fill="var(--ink)" opacity="0.14" />
      <rect x="64" y="84" width="112" height="128" rx="28" fill="var(--glass)" />
      {COINS.map(([x, y], i) => <Coin key={`c${i}`} x={x} y={y} i={i} />)}
      {over && COINS_OVER.map(([x, y], i) => <Coin key={`o${i}`} x={x} y={y} i={COINS.length + i} />)}
      <rect x="64" y="84" width="112" height="128" rx="28" fill="none" stroke="var(--ink)" strokeWidth="4" />
      <path d="M78 104 V176" stroke="var(--surface)" strokeWidth="5" strokeLinecap="round" opacity="0.7" />
      <g className={cx('lid', over && 'lid-off')}>
        <rect x="74" y="62" width="92" height="20" rx="7" fill="var(--surface)" stroke="var(--ink)" strokeWidth="4" />
      </g>
      {over && (
        <>
          <g transform="translate(192 202)"><g className="coin-roll" style={{ animationDelay: '900ms' }}>
            <circle r="13" fill="var(--coin)" stroke="var(--coin-edge)" strokeWidth="2" />
            <circle r="8" fill="none" stroke="var(--coin-edge)" strokeWidth="1.5" opacity="0.65" />
          </g></g>
          <g transform="translate(214 208)"><g className="coin-roll" style={{ animationDelay: '1050ms' }}>
            <circle r="13" fill="var(--coin)" stroke="var(--coin-edge)" strokeWidth="2" />
            <circle r="8" fill="none" stroke="var(--coin-edge)" strokeWidth="1.5" opacity="0.65" />
          </g></g>
        </>
      )}
      {(kind === 'saved' || kind === 'empty') && (
        <>
          <Spark x={44} y={78} d={1000} s={1} />
          <Spark x={196} y={96} d={1180} s={1.25} />
          <Spark x={34} y={150} d={1340} s={0.8} />
        </>
      )}
      {kind === 'exact' && (
        <g transform="translate(192 70)">
          <g className="spark" style={{ animationDelay: '900ms' }}>
            <circle r="20" fill="var(--brand)" />
            <path d="M-9 0 L-3 6 L9 -7" fill="none" stroke="var(--on-brand)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      )}
    </svg>
  );
}

function CountMoney({ v }: { v: number }) {
  const shown = useCountUp(Math.abs(v));
  return (
    <>
      <span aria-hidden="true">{fmtMoney(shown)}</span>
      <Sr>{spoken(Math.abs(v))}</Sr>
    </>
  );
}

export function RecapView({ recap, onClose }: { recap: Recap; onClose: () => void }) {
  const { result: r, week, preview } = recap;
  const tone = r.kind === 'over' ? 'over' : r.kind === 'exact' ? 'exact' : 'saved';
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    if (r.kind === 'over') hapticWarning(); else hapticSuccess();
  }, [r.kind]);

  const amount = Math.abs(r.diff);
  let title: React.ReactNode;
  let sub: React.ReactNode;
  switch (r.kind) {
    case 'empty':
      title = <>{preview ? 'Hoy no has gastado' : 'Día sin gastos'}</>;
      sub = preview
        ? <>Si el día termina así, ahorras tu cuota completa de <Money v={r.allowance} />.</>
        : <>Tu cuota entera de <Money v={r.allowance} /> queda ahorrada. Si olvidaste anotar algo, aún puedes agregarlo.</>;
      break;
    case 'saved':
      title = <>{preview ? 'Vas ahorrando ' : 'Ahorraste '}<CountMoney v={amount} /></>;
      sub = <>Gastaste <Money v={r.spent} /> de tu cuota de <Money v={r.allowance} />.</>;
      break;
    case 'exact':
      title = <>Justo en tu cuota</>;
      sub = <>Gastaste exactamente <Money v={r.spent} />.</>;
      break;
    case 'over':
      title = <>{preview ? 'Vas pasado ' : 'Te pasaste '}<CountMoney v={amount} /></>;
      sub = <>Gastaste <Money v={r.spent} /> y tu cuota era <Money v={r.allowance} />. Los días fuertes pasan; lo que cuenta es cómo cierra la semana.</>;
      break;
  }

  return (
    <div className={cx('recap', `recap-${tone}`)} role="dialog" aria-modal="true" aria-labelledby="recap-title" aria-describedby="recap-sub">
      <div className="recap-inner">
        <p className="t-label recap-kicker">
          {preview ? 'Así va hoy' : `Cierre del ${fmtDayLong(recap.day)}`}
        </p>
        <RecapArt key={`${r.kind}-${recap.day}`} kind={r.kind} />
        <h2 className="t-display recap-title" id="recap-title" ref={titleRef} tabIndex={-1}>{title}</h2>
        <p className="recap-sub" id="recap-sub">{sub}</p>

        <div className="recap-facts">
          <p>
            <strong>Semana {week.index + 1}:</strong>{' '}
            <Money v={week.spent} /> de <Money v={week.budget} />.{' '}
            {week.over
              ? <>Te pasaste <strong><Money v={week.overBy} /></strong>.</>
              : <>Te quedan <strong><Money v={week.left} /></strong>.</>}
          </p>
          {recap.skipped && (
            <p>
              Antes de este día pasaron {recap.skipped.days} {recap.skipped.days === 1 ? 'día' : 'días'} sin revisar:{' '}
              {recap.skipped.net >= 0
                ? <>ahorraste <strong><Money v={recap.skipped.net} /></strong> en total.</>
                : <>te pasaste <strong><Money v={-recap.skipped.net} /></strong> en total.</>}
            </p>
          )}
          {recap.weekClosed && (
            <p>
              <Check aria-hidden="true" size={18} className="inline-icon" />
              Cerró la semana {recap.weekClosed.index + 1}:{' '}
              {recap.weekClosed.over
                ? <>te pasaste <strong><Money v={recap.weekClosed.overBy} /></strong> de su límite.</>
                : <>te sobraron <strong><Money v={recap.weekClosed.left} /></strong>.</>}
            </p>
          )}
          {recap.final && (
            <p>
              <strong>Terminó tu presupuesto.</strong> Gastaste <Money v={recap.final.spent} /> de <Money v={recap.final.total} />
              {recap.final.left >= 0
                ? <>: te sobraron <strong><Money v={recap.final.left} /></strong>.</>
                : <>: te pasaste <strong><Money v={-recap.final.left} /></strong>.</>}
            </p>
          )}
          {preview && <p className="muted">Es una vista previa: el día todavía no termina y puede cambiar.</p>}
        </div>

        <Button block onClick={onClose}>{preview ? 'Cerrar' : 'Continuar'}</Button>
      </div>
    </div>
  );
}
