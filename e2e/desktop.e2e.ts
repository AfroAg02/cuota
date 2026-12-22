// Prueba de extremo a extremo contra la app de escritorio ya abierta (Electron con --remote-debugging-port=9333).
// Un "teléfono" simulado usa el mismo código de sincronización que la app Android.
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import type { AdminStatus } from '../src/core/admin';
import { createCommands, Stamper } from '../src/core/commands';
import { defaultData } from '../src/core/normalize';
import { fetchHello, pairWithHub, runSync, type FetchLike } from '../src/core/protocol';
import { reducer, type Action } from '../src/core/reducer';
import type { AppData } from '../src/lib/types';

const SHOTS = process.env.SHOTS ?? 'C:/Users/krist/cuota-build/shots';
mkdirSync(SHOTS, { recursive: true });
const ADDR = '127.0.0.1:47890';
const f: FetchLike = (u, i) => fetch(u, i as RequestInit);

class Phone {
  state: AppData = defaultData(Date.now(), 'Teléfono de prueba');
  cmd = createCommands({
    stamper: new Stamper(this.state.device.id, this.state.device.clock),
    getState: () => this.state,
    send: (a: Action) => { this.state = reducer(this.state, a); },
  });
  sync = () => runSync({ getState: () => this.state, dispatch: (a) => { this.state = reducer(this.state, a); }, fetch: f, now: Date.now, appVersion: 'e2e', timeoutMs: 3000 });
}

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}`, timeout: 4000 }).then(() => undefined, () => undefined); // la captura es opcional: con la ventana minimizada no hay fotogramas

const admin = <T>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([name, a]) => (window.cuotaDesktop!.admin as unknown as Record<string, (...x: unknown[]) => Promise<unknown>>)[name as string](...(a as unknown[])), [fn, args]) as Promise<T>;

describe('app de escritorio de verdad', () => {
  it('vincula, sincroniza en ambos sentidos, apaga y enciende el puerto, y desvincula', async () => {
    const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
    const page = browser.contexts()[0].pages()[0];
    await page.setViewportSize({ width: 1100, height: 800 });
    await admin(page, 'resetAll'); // partir siempre de un PC vacío
    await page.waitForTimeout(500);
    await shot(page, `01-bienvenida.png`);

    // El puerto responde y se presenta.
    const hello = await fetchHello(f, ADDR);
    expect(hello.app).toBe('cuota-hub');

    // Vincular con el código que muestra el PC.
    const st = await admin<AdminStatus>(page, 'startPairing');
    expect(st.hub.pairing?.code).toHaveLength(16);
    await page.waitForTimeout(400);
    await shot(page, `02-vincular.png`);
    const phone = new Phone();
    const link = await pairWithHub(f, ADDR, st.hub.pairing!.code, { id: phone.state.device.id, name: phone.state.device.name }, 'e2e');
    phone.state = reducer(phone.state, { t: 'setLink', link });
    expect((await admin<AdminStatus>(page, 'status')).hub.pairing).toBeNull(); // el código se gasta

    // El teléfono crea el presupuesto y gastos, y sincroniza.
    phone.cmd.setBudget({ total: 117000, start: '2026-11-24', end: '2026-12-19' });
    phone.cmd.addExpense({ day: '2026-11-28', amount: 1800, name: 'Taxi', categoryId: 'transporte' });
    phone.cmd.addExpense({ day: '2026-11-28', amount: 600, name: 'Pan', categoryId: 'comida' });
    phone.cmd.addExpense({ day: '2026-11-27', amount: 4000, name: 'Medicina', categoryId: 'salud' });
    const r1 = await phone.sync();
    expect(r1.ok, r1.error).toBe(true);

    await page.waitForTimeout(800);
    const pcState = await page.evaluate(() => window.cuotaDesktop!.getState());
    expect(pcState.state.expenses).toHaveLength(3);
    expect(pcState.state.budget?.total).toBe(117000);
    await shot(page, `03-hoy-en-pc.png`);

    // El PC añade un gasto desde su propia interfaz (acción con versión del PC) y el teléfono lo recibe.
    const d = pcState.state.device;
    const v = `${String(Math.max(Date.now(), d.clock.t) + 5).padStart(15, '0')}.000000.${d.id}`;
    await page.evaluate(([id, ver]) => window.cuotaDesktop!.apply({
      t: 'addExpense', fallbackId: 'fb-1',
      expense: { id: id as string, day: '2026-11-28', amount: 777, name: 'Desde el PC', productId: null, categoryId: 'ocio', createdAt: Date.now(), v: ver as string },
    }), ['pc-exp-1', v]);
    await page.waitForTimeout(300);
    const r2 = await phone.sync();
    expect(r2.ok, r2.error).toBe(true);
    expect(phone.state.expenses.find((e) => e.id === 'pc-exp-1')?.amount).toBe(777);

    // Administración: el dispositivo aparece con su última sincronización.
    await page.getByRole('button', { name: 'Continuar' }).click(); // cierra el resumen de ayer
    await page.waitForTimeout(300);
    await shot(page, `03b-hoy-en-pc.png`);
    await page.getByRole('button', { name: 'Administración' }).click();
    await page.waitForTimeout(500);
    await shot(page, `04-administracion.png`);
    const status = await admin<AdminStatus>(page, 'status');
    expect(status.hub.devices).toHaveLength(1);
    expect(status.hub.devices[0].state).toBe('synced');
    expect(status.hub.devices[0].lastSyncAt).toBeGreaterThan(0);
    expect(status.addresses.length).toBeGreaterThan(0);

    // Apagar el puerto: nadie puede conectarse y el teléfono lo dice con claridad.
    const off = await admin<AdminStatus>(page, 'setSettings', { enabled: false });
    expect(off.server.listening).toBe(false);
    await expect(fetchHello(f, ADDR, 1500)).rejects.toThrow();
    phone.cmd.addExpense({ day: '2026-11-28', amount: 55, name: 'Sin red', categoryId: 'comida' });
    const r3 = await phone.sync();
    expect(r3.ok).toBe(false);
    expect(phone.state.link?.lastError).toMatch(/conectar/);

    // Encenderlo de nuevo: lo pendiente se envía y nada se duplica.
    const on = await admin<AdminStatus>(page, 'setSettings', { enabled: true });
    expect(on.server.listening).toBe(true);
    const r4 = await phone.sync();
    expect(r4.ok, r4.error).toBe(true);
    const after = await page.evaluate(() => window.cuotaDesktop!.getState());
    expect(after.state.expenses.filter((e) => e.name === 'Sin red')).toHaveLength(1);
    expect(after.state.expenses).toHaveLength(5);

    // Exportar: lo comprobamos a nivel de datos (el diálogo de guardar es del sistema).
    // Desvincular: el teléfono pasa a pedir vincular de nuevo.
    await admin(page, 'revokeDevice', phone.state.device.id);
    const r5 = await phone.sync();
    expect(r5.ok).toBe(false);
    expect(phone.state.link?.invalid).toBe(true);
    await shot(page, `05-tras-desvincular.png`);
    await browser.close();
  }, 60_000);
});
