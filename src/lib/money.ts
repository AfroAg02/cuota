const round2 = (n: number) => Math.round(n * 100) / 100;

/** 5318 → "5.318"; 5318.5 → "5.318,5"; siempre con punto de miles. */
export function fmtNumber(n: number): string {
  const v = round2(Math.abs(n));
  const [int, dec] = v.toFixed(2).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimals = dec === '00' ? '' : dec.endsWith('0') ? `,${dec[0]}` : `,${dec}`;
  return grouped + decimals;
}

/** "$5.318", con signo menos real (−) para negativos. */
export function fmtMoney(n: number): string {
  const sign = round2(n) < 0 ? '−' : '';
  return `${sign}$${fmtNumber(n)}`;
}

/** Con signo explícito: "+$3.200" / "−$1.000" / "$0". */
export function fmtSigned(n: number): string {
  const r = round2(n);
  if (r === 0) return '$0';
  return `${r > 0 ? '+' : '−'}$${fmtNumber(n)}`;
}

/** Para lectores de pantalla: "5318 pesos", sin separadores que se lean raro. */
export function spoken(n: number): string {
  const r = round2(Math.abs(n));
  const txt = String(r).replace('.', ' con ');
  const unit = r === 1 ? 'peso' : 'pesos';
  return `${n < 0 ? 'menos ' : ''}${txt} ${unit}`;
}

/**
 * Lee lo que escribe una persona: "1.500", "1500,50", "$ 1 500", "12.5".
 * Devuelve null si no es un número positivo válido.
 */
export function parseAmount(input: string): number | null {
  let s = input.replace(/[\s$]/g, '').replace(/[^\d.,]/g, '');
  if (!s) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimalSep: '.' | ',' | null = null;
  if (lastDot >= 0 && lastComma >= 0) {
    decimalSep = lastDot > lastComma ? '.' : ',';
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ',';
    const count = s.split(sep).length - 1;
    const after = s.length - s.lastIndexOf(sep) - 1;
    // Un solo separador con 3 dígitos detrás es de miles ("1.500"); si no, decimal.
    if (count === 1 && after !== 3) decimalSep = sep;
  }
  if (decimalSep) {
    const idx = s.lastIndexOf(decimalSep);
    const intPart = s.slice(0, idx).replace(/[.,]/g, '');
    const decPart = s.slice(idx + 1).replace(/[.,]/g, '').slice(0, 2);
    s = `${intPart || '0'}.${decPart || '0'}`;
  } else {
    s = s.replace(/[.,]/g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return null;
  return round2(n);
}
