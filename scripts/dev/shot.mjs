// Captura la app de escritorio abierta con --remote-debugging-port=9333.
// Uso: node scripts/dev/shot.mjs <prefijo> <pestaña> <y1,y2,...> [--pair]
import { chromium } from 'playwright-core';
const [prefix, tab, ys = '0', flag] = process.argv.slice(2);
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = b.contexts()[0].pages()[0];
await page.setViewportSize({ width: 1100, height: 800 });
const cont = page.getByRole('button', { name: 'Continuar' });
if (await cont.count()) await cont.first().click();
if (tab) { await page.getByRole('button', { name: tab }).click(); await page.waitForTimeout(400); }
if (flag === '--pair') { await page.evaluate(() => window.cuotaDesktop.admin.startPairing()); await page.waitForTimeout(400); }
for (const y of ys.split(',')) {
  await page.evaluate((v) => document.querySelector('.screen')?.scrollTo(0, Number(v)), y);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${prefix}-${y}.png`, timeout: 15000 });
}
await b.close();
