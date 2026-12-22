import { useEffect, useState } from 'react';
import type { AdminApi, AdminStatus } from '../core/admin';

/** Estado del servicio de sincronización del PC; se actualiza solo cuando algo cambia y cada 30 s (para las horas relativas). */
export function useAdminStatus(): { status: AdminStatus | null; api: AdminApi | null; now: number } {
  const api = window.cuotaDesktop?.admin ?? null;
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!api) return;
    let alive = true;
    void api.status().then((s) => { if (alive) setStatus(s); });
    const off = api.onStatus((s) => { if (alive) setStatus(s); });
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { alive = false; off(); window.clearInterval(id); };
  }, [api]);
  return { status, api, now };
}

/** Reloj que se refresca cada medio minuto, para que "hace 5 min" no se quede congelado. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
