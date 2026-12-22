import type { AppData } from '../lib/types';
import { fmtWhen } from '../lib/when';
import type { AdminStatus } from './admin';

export type Tone = 'ok' | 'warn' | 'error' | 'idle' | 'busy';

export interface StatusLine {
  tone: Tone;
  title: string;
  detail: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Estado de la sincronización visto desde el teléfono. Siempre dice cuándo fue la última vez. */
export function phoneStatus(data: AppData, pending: number, syncing: boolean, now: number = Date.now()): StatusLine | null {
  const l = data.link;
  if (!l) return null;
  const last = l.lastSyncAt === null ? 'Todavía no se ha sincronizado nunca.' : `Última sincronización: ${fmtWhen(l.lastSyncAt, now)}.`;
  const pend = pending > 0 ? ` ${plural(pending, 'cambio sin enviar', 'cambios sin enviar')}.` : '';
  if (l.invalid) return { tone: 'error', title: 'El PC no reconoce este teléfono', detail: `Vincúlalo de nuevo para volver a sincronizar. ${last}${pend}` };
  if (syncing) return { tone: 'busy', title: 'Sincronizando…', detail: last };
  if (l.lastError && (l.lastAttemptAt ?? 0) >= (l.lastSyncAt ?? 0)) {
    return { tone: 'error', title: 'No sincronizado', detail: `${l.lastError} ${last}${pend}` };
  }
  if (pending > 0) return { tone: 'warn', title: 'Hay cambios sin enviar al PC', detail: `${plural(pending, 'cambio pendiente', 'cambios pendientes')}. ${last}` };
  if (l.lastSyncAt === null) return { tone: 'idle', title: 'Aún sin sincronizar', detail: 'Pulsa «Sincronizar ahora».' };
  return { tone: 'ok', title: `Sincronizado con ${l.serverName}`, detail: last };
}

/** Estado de un dispositivo vinculado, visto desde el PC. */
export function deviceStatus(d: import('./hub').DeviceView, now: number = Date.now()): StatusLine {
  const last = d.lastSyncAt === null ? 'Todavía no ha sincronizado.' : `Última sincronización: ${fmtWhen(d.lastSyncAt, now)}.`;
  if (d.state === 'never') return { tone: 'idle', title: 'Vinculado, sin sincronizar', detail: last };
  if (d.state === 'behind') return { tone: 'warn', title: 'Atrasado', detail: `El PC tiene ${plural(d.behind, 'cambio', 'cambios')} que este dispositivo aún no recibió. ${last}` };
  if (d.state === 'pending') return { tone: 'warn', title: 'Con cambios sin enviar', detail: `Tenía ${plural(d.lastPending, 'cambio', 'cambios')} por enviar al PC. ${last}` };
  return { tone: 'ok', title: 'Al día', detail: last };
}

/** Estado visto desde el PC: el servicio y cada dispositivo. */
export function pcStatus(s: AdminStatus, now: number = Date.now()): StatusLine {
  if (!s.settings.enabled) return { tone: 'warn', title: 'Puerto de sincronización apagado', detail: 'Los teléfonos no pueden sincronizar hasta que lo enciendas en Administración.' };
  if (!s.server.listening) return { tone: 'error', title: 'No se pudo abrir el puerto', detail: s.server.error ?? 'Revisa la configuración en Administración.' };
  const devs = s.hub.devices;
  if (devs.length === 0) return { tone: 'idle', title: `Escuchando en el puerto ${s.server.port}`, detail: 'Ningún dispositivo vinculado todavía.' };
  const latest = Math.max(...devs.map((d) => d.lastSyncAt ?? 0)) || null;
  const out = devs.filter((d) => d.state !== 'synced');
  const when = latest ? `Última sincronización: ${fmtWhen(latest, now)}.` : 'Ningún dispositivo ha sincronizado todavía.';
  if (out.length) {
    return { tone: 'warn', title: `${plural(out.length, 'dispositivo sin sincronizar', 'dispositivos sin sincronizar')}`, detail: `${out.map((d) => d.name).join(', ')}. ${when}` };
  }
  return { tone: 'ok', title: `${plural(devs.length, 'dispositivo al día', 'dispositivos al día')}`, detail: when };
}
