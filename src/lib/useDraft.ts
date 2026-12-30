import { useEffect, useState } from 'react';
import { toast } from '../components/Toast';
import { go } from '../router';

/** Niet-opgeslagen wijzigingen per pagina, zodat ze blijven bestaan als je naar een andere tab gaat. */
const drafts = new Map<string, { name: string }>();

export const hasDraft = (route: string): boolean => drafts.has(route);

/**
 * Concept van wat je op pagina `route` bewerkt. Ga je weg zonder op te slaan (via een tab of een
 * veeg terug), dan verschijnt een melding waarmee je met één tik terug bent.
 */
export function useDraft<T extends { name: string }>(route: string): [T | undefined, (v: T) => void, () => void] {
  const [value, setValue] = useState(() => drafts.get(route) as T | undefined);
  useEffect(() => () => {
    const d = drafts.get(route);
    if (d && location.hash !== `#/${route}`) toast(`“${d.name}” is nog niet opgeslagen.`, { label: 'Verder bewerken', onClick: () => go(route) });
  }, [route]);
  return [value, (v) => { drafts.set(route, v); setValue(v); }, () => { drafts.delete(route); }];
}
