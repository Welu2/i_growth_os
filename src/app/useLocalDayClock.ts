import { useEffect, useState } from 'react';
import { localDay } from '../domain/model';

/** Foreground reconciliation keeps date-based UI fresh after sleep or midnight. */
export function useLocalDayClock(zone = 'UTC') {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) { const current = Date.now(); setNow((previous) => localDay(previous, zone) === localDay(current, zone) ? previous : current); } };
    const timer = window.setInterval(refresh, 1000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [zone]);
  return now;
}
