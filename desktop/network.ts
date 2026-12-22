import { execFile, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NetAddress } from '../src/core/admin';

const VIRTUAL = /vmware|virtualbox|vethernet|hyper-v|wsl|docker|loopback|vbox|npcap|teredo|isatap/i;

function classify(name: string): NetAddress['kind'] {
  if (/bluetooth|\bpan\b/i.test(name)) return 'bluetooth';
  if (/rndis|remote ndis|android|usb|tether/i.test(name)) return 'usb';
  if (/wi-?fi|wlan|wireless|inal[aá]mbric/i.test(name)) return 'wifi';
  if (/ethernet|^eth|^en\d|lan/i.test(name)) return 'ethernet';
  return 'other';
}

const ORDER: NetAddress['kind'][] = ['wifi', 'ethernet', 'usb', 'bluetooth', 'other'];

/** Direcciones IPv4 por las que un teléfono podría llegar a este PC, de la más probable a la menos. */
export function listAddresses(scope: 'lan' | 'local'): NetAddress[] {
  if (scope === 'local') return [{ name: 'Solo este equipo', address: 'localhost', kind: 'other' }];
  const out: NetAddress[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      out.push({ name, address: a.address, kind: classify(name) });
    }
  }
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

let adbCache: string | null | undefined;

/** Busca adb (herramientas de Android) sin depender de que esté en el PATH. */
export function findAdb(): string | null {
  if (adbCache !== undefined) return adbCache;
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const roots = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')];
  for (const r of roots) {
    if (!r) continue;
    const p = path.join(r, 'platform-tools', exe);
    if (existsSync(p)) return (adbCache = p);
  }
  try {
    const found = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['adb'], { encoding: 'utf8', timeout: 3000 }).split(/\r?\n/)[0].trim();
    if (found && existsSync(found)) return (adbCache = found);
  } catch { /* no está en el PATH */ }
  return (adbCache = null);
}

const run = (file: string, args: string[]) =>
  new Promise<{ ok: boolean; out: string }>((resolve) => {
    execFile(file, args, { timeout: 10_000, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}${stderr}`.trim() }));
  });

/** Crea el túnel USB: el puerto del PC aparece en el teléfono como localhost, sin Wi-Fi ni red. */
export async function adbReverse(port: number): Promise<{ ok: boolean; message: string }> {
  const adb = findAdb();
  if (!adb) return { ok: false, message: 'No se encontró adb. Instala las herramientas de Android o usa la conexión por USB (anclaje) del teléfono.' };
  const devices = await run(adb, ['devices']);
  const ready = devices.out.split(/\r?\n/).slice(1).filter((l) => /\tdevice$/.test(l.trim()) || /\sdevice$/.test(l.trim()));
  if (ready.length === 0) {
    const unauthorized = /unauthorized/.test(devices.out);
    return { ok: false, message: unauthorized ? 'El teléfono pide permiso: acepta «Permitir depuración USB» en su pantalla.' : 'No hay ningún teléfono conectado por cable con la depuración USB activada.' };
  }
  const r = await run(adb, ['reverse', `tcp:${port}`, `tcp:${port}`]);
  return r.ok
    ? { ok: true, message: `Cable listo. En el teléfono usa la dirección localhost:${port}.` }
    : { ok: false, message: `No se pudo preparar el cable: ${r.out || 'error desconocido'}` };
}
