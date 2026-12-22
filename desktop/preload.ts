import { contextBridge, ipcRenderer } from 'electron';
import type { AdminStatus, DesktopBridge } from '../src/core/admin';

// El renderer solo ve esta superficie mínima; no tiene acceso a Node ni a los archivos.
const inv = <T>(channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<T>;

const bridge: DesktopBridge = {
  getState: () => inv('state:get'),
  onState: (cb) => {
    const h = (_e: unknown, state: Parameters<typeof cb>[0], ack: number) => cb(state, ack);
    ipcRenderer.on('state:changed', h);
    return () => { ipcRenderer.removeListener('state:changed', h); };
  },
  apply: (a) => ipcRenderer.send('state:apply', a),
  admin: {
    status: () => inv('admin:status'),
    onStatus: (cb) => {
      const h = (_e: unknown, s: AdminStatus) => cb(s);
      ipcRenderer.on('admin:status', h);
      return () => { ipcRenderer.removeListener('admin:status', h); };
    },
    setSettings: (p) => inv('admin:settings', p),
    startPairing: () => inv('admin:pair-start'),
    cancelPairing: () => inv('admin:pair-cancel'),
    renameDevice: (id, name) => inv('admin:rename', id, name),
    revokeDevice: (id) => inv('admin:revoke', id),
    exportData: (kind) => inv('admin:export', kind),
    adbReverse: () => inv('admin:adb'),
    openDataDir: () => inv('admin:open-data'),
    resetAll: () => inv('admin:reset'),
    copy: (text) => ipcRenderer.send('admin:copy', text),
    quit: () => ipcRenderer.send('admin:quit'),
  },
};

contextBridge.exposeInMainWorld('cuotaDesktop', bridge);
