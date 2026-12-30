import { useSyncExternalStore } from 'react';

export interface RestState {
  endsAt: number;
  total: number;
}

const KEY = 'rest-timer';

function load(): RestState | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as RestState | null;
    return r && r.endsAt > Date.now() ? r : null;
  } catch {
    return null;
  }
}

let current: RestState | null | undefined;
const listeners = new Set<() => void>();
const get = () => (current === undefined ? (current = load()) : current);

/** Start, wijzigt of stopt de rusttimer. Staat los van de pagina, zodat hij op elke tab doorloopt. */
export function setRest(r: RestState | null): void {
  current = r;
  try {
    if (r) localStorage.setItem(KEY, JSON.stringify(r));
    else localStorage.removeItem(KEY);
  } catch { /* opslag niet beschikbaar */ }
  listeners.forEach((l) => l());
}

export function useRest(): RestState | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, get);
}
