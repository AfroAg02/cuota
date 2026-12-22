import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** Las vibraciones son un refuerzo, nunca la única señal; si fallan, no pasa nada. */
const safe = (fn: () => Promise<void>) => {
  try {
    void fn().catch(() => undefined);
  } catch {
    /* sin háptica disponible */
  }
};

export const hapticTap = () => safe(() => Haptics.impact({ style: ImpactStyle.Light }));
export const hapticSuccess = () => safe(() => Haptics.notification({ type: NotificationType.Success }));
export const hapticWarning = () => safe(() => Haptics.notification({ type: NotificationType.Warning }));
