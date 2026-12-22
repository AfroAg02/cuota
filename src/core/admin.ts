import type { AppData } from '../lib/types';
import type { Action } from './reducer';
import type { HubStatus } from './hub';

/** Contrato entre la interfaz del PC (renderer) y el proceso principal de Electron. */

export interface HubSettings {
  port: number;
  /** 'lan' = visible en la red local (Wi-Fi, cable, Bluetooth); 'local' = solo este equipo. */
  scope: 'lan' | 'local';
  /** Puerto de sincronización encendido. Apagado, la app no escucha en la red. */
  enabled: boolean;
  /** Abrir con Windows, en segundo plano. */
  autostart: boolean;
  /** Al cerrar la ventana, seguir en la bandeja del sistema. */
  closeToTray: boolean;
}

export interface NetAddress {
  name: string;
  address: string;
  kind: 'wifi' | 'ethernet' | 'usb' | 'bluetooth' | 'other';
}

export interface AdminStatus {
  settings: HubSettings;
  server: { listening: boolean; port: number; error: string | null };
  addresses: NetAddress[];
  hub: HubStatus;
  version: string;
  dataDir: string;
  computerName: string;
  adbAvailable: boolean;
  memoryMb: number;
}

export type ExportKind = 'json' | 'csv-expenses' | 'csv-days';

export interface AdminApi {
  status(): Promise<AdminStatus>;
  onStatus(cb: (s: AdminStatus) => void): () => void;
  setSettings(patch: Partial<HubSettings>): Promise<AdminStatus>;
  startPairing(): Promise<AdminStatus>;
  cancelPairing(): Promise<AdminStatus>;
  renameDevice(id: string, name: string): Promise<AdminStatus>;
  revokeDevice(id: string): Promise<AdminStatus>;
  exportData(kind: ExportKind): Promise<{ ok: boolean; path?: string; error?: string }>;
  adbReverse(): Promise<{ ok: boolean; message: string }>;
  openDataDir(): Promise<void>;
  resetAll(): Promise<AdminStatus>;
  copy(text: string): void;
  quit(): void;
}

export interface DesktopBridge {
  /** Estado actual y cuántas acciones de esta ventana ya aplicó el proceso principal. */
  getState(): Promise<{ state: AppData; ack: number }>;
  onState(cb: (state: AppData, ack: number) => void): () => void;
  apply(a: Action): void;
  admin: AdminApi;
}

declare global {
  interface Window { cuotaDesktop?: DesktopBridge }
}
