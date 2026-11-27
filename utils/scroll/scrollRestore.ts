const KEY_PREFIX = 'dlogos:scroll_restore:';

export function captureScrollForReturn(key: string): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(
    KEY_PREFIX + key,
    JSON.stringify({ path: window.location.pathname, y: window.scrollY }),
  );
}

export function consumeScrollForReturn(key: string): { path: string; y: number } | null {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem(KEY_PREFIX + key);
  if (!raw) return null;
  sessionStorage.removeItem(KEY_PREFIX + key);
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.path === 'string' && typeof parsed?.y === 'number') return parsed;
  } catch {}
  return null;
}

export function consumeAllPendingScrollEntries(): { key: string; path: string; y: number }[] {
  if (typeof window === 'undefined') return [];
  const out: { key: string; path: string; y: number }[] = [];
  for (let i = 0; i < sessionStorage.length; i++) {
    const k = sessionStorage.key(i);
    if (!k || !k.startsWith(KEY_PREFIX)) continue;
    const raw = sessionStorage.getItem(k);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.path === 'string' && typeof parsed?.y === 'number') {
        out.push({ key: k.slice(KEY_PREFIX.length), path: parsed.path, y: parsed.y });
      }
    } catch {}
  }
  return out;
}

export function clearScrollEntry(key: string): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(KEY_PREFIX + key);
}
