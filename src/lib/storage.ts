import { Preferences } from '@capacitor/preferences';
import { defaultData, normalize } from '../core/normalize';
import type { AppData } from './types';

const KEY = 'cuota.data.v1';

export async function loadData(deviceName = 'Teléfono'): Promise<AppData> {
  try {
    const { value } = await Preferences.get({ key: KEY });
    if (value) return normalize(JSON.parse(value), Date.now(), deviceName);
  } catch {
    /* datos ilegibles: se empieza limpio */
  }
  return defaultData(Date.now(), deviceName);
}

export async function saveData(data: AppData): Promise<void> {
  try {
    await Preferences.set({ key: KEY, value: JSON.stringify(data) });
  } catch {
    /* sin espacio o sin acceso: la sesión sigue funcionando en memoria */
  }
}
