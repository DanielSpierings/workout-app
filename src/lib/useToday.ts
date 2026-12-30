import { useEffect, useState } from 'react';
import { dayKey } from './nutrition';

/** Datum van vandaag, ook als de app 's nachts open is blijven staan. */
export function useToday(): string {
  const [today, setToday] = useState(dayKey);
  useEffect(() => {
    const check = () => setToday(dayKey());
    const t = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  return today;
}
