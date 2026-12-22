// Pide al PC (Electron abierto con --remote-debugging-port=9333) un código de vinculación nuevo. Solo para pruebas.
import { chromium } from 'playwright-core';
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = b.contexts()[0].pages()[0];
const s = await page.evaluate(() => window.cuotaDesktop.admin.startPairing());
console.log(s.hub.pairing.code);
await b.close();
