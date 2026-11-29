import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

export type NavDirection = 'push' | 'pop' | 'tab';

const read = () => (location.hash.replace(/^#\/?/, '') || 'workout').split('/');

/** Diepte van een route: een lijst (tab) is 0, een detailpagina (met id) is 1. */
const depth = (r: string[]) => (r[1] ? 1 : 0);

/** Richting van een navigatie, zoals in iOS: dieper schuift van rechts in, terug van links, een andere tab vervaagt. */
export function navDirection(from: string[], to: string[]): NavDirection {
  const a = depth(from);
  const b = depth(to);
  if (b > a) return 'push';
  if (b < a) return 'pop';
  return 'tab';
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useRoute(): string[] {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    let current = read();
    const on = () => {
      const next = read();
      const root = document.documentElement;
      root.dataset.nav = navDirection(current, next);
      current = next;
      const apply = () => {
        window.scrollTo(0, 0);
        setRoute(next);
      };
      const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
      if (doc.startViewTransition && !reducedMotion()) {
        // Oude en nieuwe pagina bewegen samen (Safari 18+); de CSS staat bij ::view-transition.
        root.dataset.vt = '';
        doc.startViewTransition(() => flushSync(apply)).finished.finally(() => delete root.dataset.vt);
      } else {
        apply();
      }
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string): void {
  location.hash = `#/${path}`;
}

export function back(fallback: string): void {
  if (history.length > 1) history.back();
  else go(fallback);
}
