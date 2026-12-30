import { useEffect } from 'react';

const IDLE_MS = 30 * 60_000;

/**
 * Houdt het scherm aan zolang `on` waar is (Screen Wake Lock API). iOS geeft de vergrendeling vrij
 * zodra de app naar de achtergrond gaat, dus bij terugkeer vraagt de hook hem opnieuw aan. Na een half
 * uur zonder aanraking mag het scherm weer uit, voor het geval je vergeet af te ronden.
 */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    let pending = false;
    let idle: ReturnType<typeof setTimeout>;
    const release = () => { void lock?.release().catch(() => {}); lock = null; };
    const request = async () => {
      clearTimeout(idle);
      idle = setTimeout(release, IDLE_MS);
      if (pending || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      pending = true;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (stopped) void l.release().catch(() => {});
        else lock = l;
      } catch { /* niet toegestaan (bv. batterijbesparing); een volgende tik probeert het opnieuw */ }
      pending = false;
    };
    void request();
    document.addEventListener('visibilitychange', request);
    document.addEventListener('pointerdown', request);
    return () => {
      stopped = true;
      clearTimeout(idle);
      release();
      document.removeEventListener('visibilitychange', request);
      document.removeEventListener('pointerdown', request);
    };
  }, [on]);
}
