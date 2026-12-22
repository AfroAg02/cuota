import { describe, expect, it } from 'vitest';
import { exportDaysCsv, exportExpensesCsv, exportJson } from './export';
import { defaultData } from './normalize';
import { SEED_V } from './stamp';
import type { AppData } from '../lib/types';

function sample(): AppData {
  const s = defaultData(Date.UTC(2026, 10, 28), 'PC');
  s.budget = { total: 117000, start: '2026-11-28', end: '2026-12-19' };
  s.expenses = [
    { id: 'a', day: '2026-11-28', amount: 1800.5, name: 'Taxi; "centro"', productId: null, categoryId: 'transporte', createdAt: Date.UTC(2026, 10, 28, 15, 0, 0), v: SEED_V },
    { id: 'b', day: '2026-11-28', amount: 600, name: '=SUMA(A1:A2)', productId: null, categoryId: 'comida', createdAt: Date.UTC(2026, 10, 28, 16, 0, 0), v: SEED_V },
    { id: 'c', day: '2026-11-29', amount: 9000, name: 'Medicina', productId: null, categoryId: 'salud', createdAt: Date.UTC(2026, 10, 29, 9, 0, 0), v: SEED_V },
  ];
  return s;
}

describe('exportar', () => {
  it('CSV de gastos: BOM, ; como separador, coma decimal y celdas protegidas', () => {
    const out = exportExpensesCsv(sample());
    expect(out.startsWith('﻿Fecha;Producto;Categoría;Monto (pesos);Registrado\r\n')).toBe(true);
    expect(out).toContain('2026-11-28;"Taxi; ""centro""";Transporte;1800,5;');
    expect(out).toContain(";'=SUMA(A1:A2);Comida;600;"); // no se interpreta como fórmula
    expect(out.trimEnd().split('\r\n')).toHaveLength(4);
  });
  it('CSV por día: cuota, diferencia y resultado', () => {
    const out = exportDaysCsv(sample(), '2026-11-30');
    const lines = out.trimEnd().split('\r\n');
    expect(lines[1]).toBe('2026-11-28;2400,5;5318;2917,5;Ahorro');
    expect(lines[2]).toBe('2026-11-29;9000;5318;-3682;Te pasaste');
    expect(lines[3]).toBe('2026-11-30;0;5318;5318;En curso');
    expect(lines).toHaveLength(4);
  });
  it('JSON completo sin datos internos de sincronización', () => {
    const j = JSON.parse(exportJson(sample(), '1.1.0', 0));
    expect(j.format).toBe('cuota-export');
    expect(j.expenses).toHaveLength(3);
    expect(j.expenses[0].v).toBeUndefined();
    expect(j.budget.total).toBe(117000);
  });
});
