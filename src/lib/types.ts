import type { DayKey } from './dates';

export interface Budget {
  /** Pesos disponibles para todo el período. */
  total: number;
  /** Primer día del período (incluido). */
  start: DayKey;
  /** Último día del período (incluido). */
  end: DayKey;
}

export type PaletteId =
  | 'esmeralda' | 'azul' | 'violeta' | 'rosa' | 'coral'
  | 'naranja' | 'mostaza' | 'oliva' | 'turquesa' | 'pizarra';

/**
 * Todo registro sincronizable lleva `v`, una versión "HLC" (ver core/stamp.ts).
 * Gana siempre la versión más alta; así dos dispositivos que editan a la vez convergen sin coordinarse.
 */
export interface Category {
  id: string;
  name: string;
  color: PaletteId;
  v: string;
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  /** Datos locales de ayuda; las estadísticas reales se derivan de los gastos (lib/derived.ts). */
  lastAmount: number;
  uses: number;
  lastUsed: number;
  v: string;
}

export interface Expense {
  id: string;
  day: DayKey;
  amount: number;
  /** Copia del nombre: el historial no se rompe si se borra el producto. */
  name: string;
  productId: string | null;
  categoryId: string;
  createdAt: number;
  v: string;
}

export type ThemePref = 'system' | 'light' | 'dark';

export interface Prefs {
  theme: ThemePref;
  reduceMotion: boolean;
}

export interface Clock {
  t: number;
  c: number;
}

export interface DeviceInfo {
  /** Identificador estable de este dispositivo (12 hex). */
  id: string;
  name: string;
  clock: Clock;
}

/** Vínculo con un PC (solo en el teléfono). */
export interface LinkState {
  /** "192.168.1.5:47890", en orden de preferencia. */
  addresses: string[];
  serverId: string;
  serverName: string;
  epoch: string;
  /** Secreto del dispositivo (base64), entregado al vincular. */
  secret: string;
  /** Último número de secuencia del PC ya recibido. */
  cursor: number;
  /** Mayor versión propia ya enviada al PC. */
  watermark: string;
  lastSyncAt: number | null;
  lastAttemptAt: number | null;
  lastError: string | null;
  lastPushed: number;
  lastPulled: number;
  /** El PC dejó de reconocer este dispositivo: hay que vincular otra vez. */
  invalid?: boolean;
}

export interface AppData {
  v: 2;
  budget: Budget | null;
  budgetV: string;
  categories: Category[];
  products: Product[];
  expenses: Expense[];
  /** Marcas de borrado "tipo:id" → versión del borrado. */
  tombs: Record<string, string>;
  device: DeviceInfo;
  /** Último día cerrado cuyo resumen ya se mostró (solo local). */
  recapSeenUntil: DayKey | null;
  prefs: Prefs;
  link: LinkState | null;
}

export const OTHER_CATEGORY_ID = 'otros';
