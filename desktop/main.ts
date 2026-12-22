import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, net, protocol, shell, Tray } from 'electron';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AdminStatus, ExportKind, HubSettings } from '../src/core/admin';
import { exportDaysCsv, exportExpensesCsv, exportJson } from '../src/core/export';
import { HubCore, type HubPersisted } from '../src/core/hub';
import { HubServer } from '../src/core/http';
import { normalize } from '../src/core/normalize';
import { DEFAULT_PORT } from '../src/core/protocol';
import type { Action } from '../src/core/reducer';
import { todayKey } from '../src/lib/dates';
import { adbReverse, findAdb, listAddresses } from './network';

// ───────── Archivos: escritura atómica con copia de respaldo ─────────

const dataDir = () => app.getPath('userData');
const hubFile = () => path.join(dataDir(), 'cuota-pc.json');
const settingsFile = () => path.join(dataDir(), 'settings.json');

/** Escribe a un temporal y lo renombra: un corte de luz a mitad no deja el archivo a medias. */
function writeAtomic(file: string, text: string) {
  const tmp = `${file}.tmp`;
  const bak = `${file}.bak`;
  writeFileSync(tmp, text, 'utf8');
  if (existsSync(file)) { try { copyFileSync(file, bak); } catch { /* sin copia previa */ } }
  renameSync(tmp, file);
}

function readJson<T>(file: string): T | null {
  for (const f of [file, `${file}.bak`]) {
    try { return JSON.parse(readFileSync(f, 'utf8')) as T; } catch { /* se prueba la copia */ }
  }
  return null;
}

const DEFAULTS: HubSettings = { port: DEFAULT_PORT, scope: 'lan', enabled: true, autostart: false, closeToTray: true };

function loadSettings(): HubSettings {
  const raw = readJson<Partial<HubSettings>>(settingsFile()) ?? {};
  const port = Number.isInteger(raw.port) && raw.port! >= 1024 && raw.port! <= 65535 ? raw.port! : DEFAULTS.port;
  return {
    port,
    scope: raw.scope === 'local' ? 'local' : 'lan',
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULTS.enabled,
    autostart: typeof raw.autostart === 'boolean' ? raw.autostart : DEFAULTS.autostart,
    closeToTray: typeof raw.closeToTray === 'boolean' ? raw.closeToTray : DEFAULTS.closeToTray,
  };
}

// ───────── Estado de la app ─────────

let settings: HubSettings = DEFAULTS;
let hub: HubCore;
let server: HubServer | null = null;
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let ack = 0;
let statusTimer: ReturnType<typeof setTimeout> | null = null;

const startHidden = process.argv.includes('--hidden');
const ALLOWED_ACTIONS = new Set([
  'setBudget', 'addExpense', 'updateExpense', 'deleteExpense', 'restoreExpense', 'addCategory', 'updateCategory',
  'deleteCategory', 'updateProduct', 'deleteProduct', 'markRecapSeen', 'setPrefs', 'renameDevice',
]);

const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  "connect-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// ───────── Servicio de sincronización ─────────

async function restartServer(): Promise<void> {
  const old = server;
  server = null;
  if (old) await old.stop();
  if (!settings.enabled) return;
  const s = new HubServer(hub, {
    host: settings.scope === 'lan' ? '0.0.0.0' : '127.0.0.1',
    port: settings.port,
    devCors: process.env.CUOTA_DEV_CORS === '1', // solo para probar la interfaz del teléfono desde un navegador
  });
  server = s; // se conserva aunque falle: de ahí sale el mensaje de error
  try { await s.start(); } catch { /* s.lastError ya explica por qué */ }
}

function buildStatus(): AdminStatus {
  const metrics = app.getAppMetrics();
  const kb = metrics.reduce((n, m) => n + (m.memory?.workingSetSize ?? 0), 0);
  return {
    settings,
    server: { listening: !!server?.listening, port: server?.listening ? server.port : settings.port, error: server?.lastError ?? null },
    addresses: listAddresses(settings.scope),
    hub: hub.status(),
    version: app.getVersion(),
    dataDir: dataDir(),
    computerName: os.hostname(),
    adbAvailable: !!findAdb(),
    memoryMb: Math.round(kb / 1024),
  };
}

function broadcastState() {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('state:changed', hub.state, ack);
}

function broadcastStatus() {
  if (statusTimer) return; // varios cambios seguidos → una sola actualización
  statusTimer = setTimeout(() => {
    statusTimer = null;
    const s = buildStatus();
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('admin:status', s);
    updateTray();
  }, 120);
}

async function applySettings(patch: Partial<HubSettings>): Promise<AdminStatus> {
  const prev = settings;
  const next = { ...settings };
  if (typeof patch.port === 'number' && Number.isInteger(patch.port) && patch.port >= 1024 && patch.port <= 65535) next.port = patch.port;
  if (patch.scope === 'lan' || patch.scope === 'local') next.scope = patch.scope;
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (typeof patch.autostart === 'boolean') next.autostart = patch.autostart;
  if (typeof patch.closeToTray === 'boolean') next.closeToTray = patch.closeToTray;
  settings = next;
  try { writeAtomic(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error('no se pudo guardar ajustes', e); }
  if (next.autostart !== prev.autostart) app.setLoginItemSettings({ openAtLogin: next.autostart, args: ['--hidden'] });
  if (next.port !== prev.port || next.scope !== prev.scope || next.enabled !== prev.enabled) await restartServer();
  updateTray();
  const s = buildStatus();
  broadcastStatus();
  return s;
}

// ───────── Ventana y bandeja ─────────

function assetPath(name: string): string {
  return path.join(app.getAppPath(), 'assets', name);
}

function showWindow() {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  win = new BrowserWindow({
    width: 1100, height: 820, minWidth: 380, minHeight: 560, show: false, title: 'Cuota',
    backgroundColor: '#F6F2EA', autoHideMenuBar: true,
    icon: assetPath('icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  void win.loadURL('app://cuota/index.html');
}

function updateTray() {
  if (!tray) return;
  const listening = !!server?.listening;
  tray.setToolTip(listening ? `Cuota: sincronización activa en el puerto ${server!.port}` : settings.enabled ? 'Cuota: no se pudo abrir el puerto' : 'Cuota: sincronización apagada');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Cuota', click: showWindow },
    { type: 'separator' },
    { label: listening ? `Puerto ${server!.port}: escuchando` : settings.enabled ? 'Puerto: con error' : 'Puerto: apagado', enabled: false },
    { label: settings.enabled ? 'Apagar el puerto (ahorrar recursos)' : 'Encender el puerto', click: () => { void applySettings({ enabled: !settings.enabled }); } },
    { type: 'separator' },
    { label: 'Salir de Cuota', click: () => app.quit() },
  ]));
}

function createTray() {
  const img = nativeImage.createFromPath(assetPath('tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.on('click', showWindow);
  updateTray();
}

// ───────── IPC ─────────

function registerIpc() {
  ipcMain.handle('state:get', () => ({ state: hub.state, ack }));
  ipcMain.on('state:apply', (_e, a: Action) => {
    if (a && typeof a === 'object' && typeof (a as { t?: unknown }).t === 'string' && ALLOWED_ACTIONS.has(a.t)) hub.dispatch(a);
    ack += 1;
    broadcastState(); // siempre: la ventana espera este acuse para fiarse del estado que recibe
  });

  ipcMain.handle('admin:status', () => buildStatus());
  ipcMain.handle('admin:settings', (_e, patch: Partial<HubSettings>) => applySettings(patch ?? {}));
  ipcMain.handle('admin:pair-start', () => { hub.startPairing(); return buildStatus(); });
  ipcMain.handle('admin:pair-cancel', () => { hub.cancelPairing(); return buildStatus(); });
  ipcMain.handle('admin:rename', (_e, id: string, name: string) => { hub.renameDevice(String(id), String(name)); return buildStatus(); });
  ipcMain.handle('admin:revoke', (_e, id: string) => { hub.revokeDevice(String(id)); return buildStatus(); });
  ipcMain.handle('admin:reset', () => { hub.resetAll(); broadcastState(); return buildStatus(); });
  ipcMain.handle('admin:adb', () => (server?.listening ? adbReverse(server.port) : { ok: false, message: 'Enciende el puerto de sincronización primero.' }));
  ipcMain.handle('admin:open-data', async () => { await shell.openPath(dataDir()); });
  ipcMain.on('admin:copy', (_e, text: string) => clipboard.writeText(String(text).slice(0, 500)));
  ipcMain.on('admin:quit', () => app.quit());

  ipcMain.handle('admin:export', async (_e, kind: ExportKind) => {
    const day = todayKey();
    const specs: Record<ExportKind, { name: string; label: string; ext: string; data: () => string }> = {
      json: { name: `cuota-copia-${day}.json`, label: 'Copia completa (JSON)', ext: 'json', data: () => exportJson(hub.state, app.getVersion()) },
      'csv-expenses': { name: `cuota-gastos-${day}.csv`, label: 'Gastos (CSV)', ext: 'csv', data: () => exportExpensesCsv(hub.state) },
      'csv-days': { name: `cuota-resumen-diario-${day}.csv`, label: 'Resumen por día (CSV)', ext: 'csv', data: () => exportDaysCsv(hub.state, day) },
    };
    const spec = specs[kind];
    if (!spec) return { ok: false, error: 'Tipo de exportación desconocido.' };
    const opts = { defaultPath: path.join(app.getPath('documents'), spec.name), filters: [{ name: spec.label, extensions: [spec.ext] }] };
    const parent = win && !win.isDestroyed() ? win : undefined;
    const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return { ok: false };
    try {
      writeFileSync(r.filePath, spec.data(), 'utf8');
      return { ok: true, path: r.filePath };
    } catch (e) {
      return { ok: false, error: `No se pudo guardar el archivo: ${e instanceof Error ? e.message : 'error desconocido'}` };
    }
  });
}

// ───────── Arranque ─────────

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.disableHardwareAcceleration(); // la interfaz es simple: sin proceso de GPU se gasta menos memoria

  void app.whenReady().then(async () => {
    mkdirSync(dataDir(), { recursive: true });
    settings = loadSettings();

    // Archivos de la interfaz servidos con una política de seguridad estricta.
    const root = path.join(app.getAppPath(), 'dist');
    protocol.handle('app', async (req) => {
      const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.normalize(path.join(root, rel));
      if (!file.startsWith(root)) return new Response('No encontrado', { status: 404 });
      const r = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(r.headers);
      headers.set('Content-Security-Policy', CSP);
      return new Response(r.body, { status: r.status, headers });
    });

    const persisted = readJson<HubPersisted>(hubFile());
    const name = os.hostname();
    if (persisted?.app) persisted.app = normalize(persisted.app, Date.now(), name);
    hub = new HubCore(persisted, {
      serverName: name,
      appVersion: app.getVersion(),
      save: (p) => { try { writeAtomic(hubFile(), JSON.stringify(p)); } catch (e) { console.error('no se pudo guardar', e); } },
    });
    hub.onChange(() => { broadcastState(); broadcastStatus(); });

    registerIpc();
    createTray();
    await restartServer();
    updateTray();
    if (!startHidden) showWindow();
  });

  // Con la ventana cerrada la app sigue en la bandeja, escuchando; al volver a abrirla se reconstruye la interfaz.
  app.on('window-all-closed', () => { if (!settings.closeToTray) app.quit(); });
  app.on('before-quit', () => { quitting = true; void server?.stop(); });
  app.on('activate', () => { if (!quitting) showWindow(); });
}
