import { describe, expect, it } from 'vitest';
import { addDays, diffDays, fmtDayLong, fmtDayMedium, isValidKey, weekdayIndex } from './dates';
import { fmtMoney, fmtNumber, fmtSigned, parseAmount, spoken } from './money';
import {
  buildRecap, currentDay, dailyBase, dayResult, daysLeft, expensesInPeriod, pendingRecapDay,
  periodDays, savedBefore, weekCells, weekIndexOf, weekInfo, weekResult, weeksCount,
} from './budget';
import { byCategory, byProduct, byWeekday } from './stats';
import type { Budget, Category, Expense } from './types';

// El caso real: 120 USD × 900 + 9.000 pesos = 117.000, del 28/11 al 19/12 (ambos incluidos).
const B: Budget = { total: 117000, start: '2026-11-28', end: '2026-12-19' };

let seq = 0;
const exp = (day: string, amount: number, name = 'Pan', categoryId = 'comida'): Expense => ({
  id: `e${++seq}`, day, amount, name, productId: null, categoryId, createdAt: seq, v: '0'.repeat(15) + '.000000.test',
});

describe('fechas', () => {
  it('suma y resta días sin romperse en cambios de mes y año', () => {
    expect(addDays('2026-11-28', 3)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2026-12-19', '2026-11-28')).toBe(21);
  });
  it('el 28/11/2026 es sábado y el lunes es 0', () => {
    expect(weekdayIndex('2026-11-28')).toBe(5);
    expect(weekdayIndex('2026-11-30')).toBe(0);
    expect(fmtDayLong('2026-11-28')).toBe('sábado 28 de noviembre');
    expect(fmtDayMedium('2026-12-19')).toBe('sáb 19 dic');
  });
  it('valida claves', () => {
    expect(isValidKey('2026-02-30')).toBe(false);
    expect(isValidKey('2026-12-19')).toBe(true);
  });
});

describe('dinero', () => {
  it('formatea con punto de miles', () => {
    expect(fmtNumber(5318)).toBe('5.318');
    expect(fmtNumber(1234567)).toBe('1.234.567');
    expect(fmtNumber(12.5)).toBe('12,5');
    expect(fmtMoney(-412)).toBe('−$412');
    expect(fmtSigned(3200)).toBe('+$3.200');
    expect(fmtSigned(0)).toBe('$0');
  });
  it('lo dice con palabras para el lector de pantalla', () => {
    expect(spoken(5318)).toBe('5318 pesos');
    expect(spoken(1)).toBe('1 peso');
    expect(spoken(12.5)).toBe('12 con 5 pesos');
  });
  it('entiende lo que escribe la gente', () => {
    expect(parseAmount('1500')).toBe(1500);
    expect(parseAmount('1.500')).toBe(1500);
    expect(parseAmount('1.500,50')).toBe(1500.5);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('$ 1 500')).toBe(1500);
    expect(parseAmount('1,234,567')).toBe(1234567);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('0')).toBeNull();
  });
});

describe('presupuesto del caso real', () => {
  it('22 días → 5.318 por día y 37.226 por semana', () => {
    expect(periodDays(B)).toBe(22);
    expect(dailyBase(B)).toBe(5318);
    expect(weeksCount(B)).toBe(4);
    expect(weekInfo(B, 0)).toMatchObject({ start: '2026-11-28', end: '2026-12-04', days: 7, budget: 37226 });
    expect(weekInfo(B, 2)).toMatchObject({ start: '2026-12-12', end: '2026-12-18', days: 7 });
  });
  it('la última semana es de un solo día', () => {
    expect(weekInfo(B, 3)).toMatchObject({ start: '2026-12-19', end: '2026-12-19', days: 1, budget: 5318 });
    expect(weekIndexOf(B, '2026-12-19')).toBe(3);
  });
  it('sin contar el día final serían 21 días → 5.571', () => {
    expect(dailyBase({ ...B, end: '2026-12-18' })).toBe(5571);
  });
  it('con 100 USD guardando 20: 99.000 / 22 = 4.500', () => {
    expect(dailyBase({ ...B, total: 99000 })).toBe(4500);
  });
  it('un período de un solo día', () => {
    const one: Budget = { total: 1000, start: '2026-11-28', end: '2026-11-28' };
    expect(periodDays(one)).toBe(1);
    expect(dailyBase(one)).toBe(1000);
  });
});

describe('ahorro y semana', () => {
  const ex = [
    exp('2026-11-28', 3000), // ahorra 2318
    exp('2026-11-29', 8000), // se pasa 2682
    exp('2026-11-29', 100),  // → 8100 → −2782
    // 30/11 sin gastos → ahorra 5318
    exp('2026-12-01', 5318), // justo
    exp('2026-12-02', 1000),
  ];
  it('el ahorro cuenta solo los días cerrados', () => {
    expect(savedBefore(B, ex, '2026-11-28')).toBe(0);
    expect(savedBefore(B, ex, '2026-11-29')).toBe(2318);
    expect(savedBefore(B, ex, '2026-11-30')).toBe(2318 - 2782);
    expect(savedBefore(B, ex, '2026-12-01')).toBe(2318 - 2782 + 5318);
    expect(savedBefore(B, ex, '2026-12-02')).toBe(2318 - 2782 + 5318 + 0);
  });
  it('resultado del día: ahorro, exceso, justo y vacío', () => {
    expect(dayResult(B, ex, '2026-11-28')).toMatchObject({ kind: 'saved', diff: 2318 });
    expect(dayResult(B, ex, '2026-11-29')).toMatchObject({ kind: 'over', diff: -2782 });
    expect(dayResult(B, ex, '2026-11-30')).toMatchObject({ kind: 'empty', diff: 5318 });
    expect(dayResult(B, ex, '2026-12-01')).toMatchObject({ kind: 'exact', diff: 0 });
  });
  it('la semana avisa cuando se pasa y dice por cuánto', () => {
    const ok = weekResult(B, ex, 0);
    expect(ok.spent).toBe(3000 + 8100 + 5318 + 1000);
    expect(ok.over).toBe(false);
    const heavy = [...ex, exp('2026-12-03', 30000), exp('2026-12-04', 1000)];
    const w = weekResult(B, heavy, 0);
    expect(w.over).toBe(true);
    expect(w.overBy).toBe(w.spent - 37226);
  });
  it('celdas de la semana', () => {
    const cells = weekCells(B, ex, 0, '2026-12-02');
    expect(cells.map((c) => c.state)).toEqual(['saved', 'over', 'empty', 'exact', 'today', 'future', 'future']);
  });
  it('días que quedan', () => {
    expect(daysLeft(B, '2026-11-28')).toBe(22);
    expect(daysLeft(B, '2026-12-19')).toBe(1);
    expect(daysLeft(B, '2026-12-20')).toBe(0);
  });
  it('ignora gastos fuera del período', () => {
    const all = [exp('2026-11-20', 999), exp('2026-11-28', 10), exp('2026-12-25', 5)];
    expect(expensesInPeriod(B, all)).toHaveLength(1);
    expect(currentDay(B, '2026-12-25')).toBe('2026-12-19');
    expect(currentDay(B, '2026-11-01')).toBe('2026-11-28');
  });
});

describe('cierre del día', () => {
  const ex = [exp('2026-11-28', 3000), exp('2026-12-04', 40000)];
  it('al abrir el día siguiente hay resumen pendiente; después de verlo, no', () => {
    expect(pendingRecapDay(B, '2026-11-28', null)).toBeNull();
    expect(pendingRecapDay(B, '2026-11-29', null)).toBe('2026-11-28');
    expect(pendingRecapDay(B, '2026-11-29', '2026-11-28')).toBeNull();
  });
  it('si pasaron varios días sin abrir, resume el último y suma los anteriores', () => {
    const day = pendingRecapDay(B, '2026-12-02', '2026-11-28')!;
    expect(day).toBe('2026-12-01');
    const r = buildRecap(B, ex, day, '2026-11-28', false);
    expect(r.skipped).toEqual({ days: 2, net: 5318 * 2 });
  });
  it('el último día de la semana trae el cierre semanal', () => {
    const r = buildRecap(B, ex, '2026-12-04', '2026-12-03', false);
    expect(r.weekClosed?.over).toBe(true);
    expect(r.result.kind).toBe('over');
  });
  it('el último día del período trae el balance final', () => {
    const r = buildRecap(B, ex, '2026-12-19', '2026-12-18', false);
    expect(r.final).toEqual({ total: 117000, spent: 43000, left: 74000 });
    expect(pendingRecapDay(B, '2026-12-30', '2026-12-19')).toBeNull();
    expect(pendingRecapDay(B, '2026-12-30', '2026-12-10')).toBe('2026-12-19');
  });
  it('la vista previa de hoy no resume días anteriores', () => {
    const r = buildRecap(B, ex, '2026-11-28', null, true);
    expect(r.preview).toBe(true);
    expect(r.skipped).toBeNull();
    expect(r.weekClosed).toBeNull();
  });
});

describe('estadísticas', () => {
  const cats: Category[] = [
    { id: 'comida', name: 'Comida', color: 'esmeralda', v: '' },
    { id: 'transporte', name: 'Transporte', color: 'azul', v: '' },
  ];
  const ex = [
    exp('2026-11-28', 300, 'Pan'),
    exp('2026-11-29', 200, 'pan '),
    exp('2026-11-30', 500, 'Taxi', 'transporte'),
  ];
  it('por categoría con porcentaje', () => {
    const s = byCategory(ex, cats);
    expect(s[0]).toMatchObject({ id: 'comida', total: 500, count: 2 });
    expect(s[0].share).toBeCloseTo(0.5);
    expect(s.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1);
  });
  it('por producto agrupa sin importar mayúsculas ni espacios', () => {
    const s = byProduct(ex);
    expect(s).toHaveLength(2);
    expect(s.find((p) => p.key === 'pan')).toMatchObject({ total: 500, count: 2, avg: 250 });
  });
  it('por día de la semana usa promedio por día transcurrido', () => {
    const s = byWeekday(ex, '2026-11-28', '2026-12-04');
    expect(s[5]).toMatchObject({ total: 300, occurrences: 1, avg: 300 }); // sábado
    expect(s[6]).toMatchObject({ total: 200, occurrences: 1 }); // domingo
    expect(s[0]).toMatchObject({ total: 500, occurrences: 1 }); // lunes
    expect(s.every((d) => d.occurrences === 1)).toBe(true);
  });
});
