import { useEffect } from 'react';
import { consumeAllPendingScrollEntries, clearScrollEntry } from './scrollRestore';
import { animateScrollY } from './animateScrollY';

export function ScrollRestoreOnMount(): null {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const entries = consumeAllPendingScrollEntries();
    const match = entries.find((e) => e.path === window.location.pathname);
    entries.forEach((e) => clearScrollEntry(e.key));
    if (!match) return;
    const t = setTimeout(() => {
      animateScrollY(window, match.y, 1100);
    }, 1200);
    return () => clearTimeout(t);
  }, []);
  return null;
}
