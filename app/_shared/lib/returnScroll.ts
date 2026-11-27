/**
 * THE SCROLL POSITION THE NOMINATE FLOW RETURNS TO.
 *
 * The flow (`app/(standalone)/nominate`) is a full-viewport route, not a modal,
 * so leaving an `(app)` page for it drops that page — and its scroll. Three
 * steps, all in sessionStorage (per tab):
 *
 * 1. `rememberLeaveScroll` — the app shell, as it unmounts (a soft navigation
 *    out of `(app)`) or the page hides (a full load): "page P was at Y".
 * 2. `armReturnScroll` — the flow, as it mounts: promotes that record, so only
 *    a page left FOR the flow gets its scroll back (a trip to /spin does not).
 * 3. `takeReturnScroll` — the app shell, as it mounts: consumes both records,
 *    and returns Y when this is page P. Any other landing (an exit to /explore,
 *    a link off the flow) just drops them.
 *
 * Matched on the pathname alone: callers' `?back=` is often the bare page path
 * while the page carried a query, and every exit may add `?auth=`.
 */

const LEAVE_KEY = "dlogos:leave-scroll";
const RETURN_KEY = "dlogos:nominate-return-scroll";

interface ScrollRecord {
  path: string;
  y: number;
}

function read(key: string): ScrollRecord | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const rec = JSON.parse(raw) as Partial<ScrollRecord>;
    return typeof rec.path === "string" && typeof rec.y === "number" ? { path: rec.path, y: rec.y } : null;
  } catch {
    return null;
  }
}

export function rememberLeaveScroll(path: string, y: number): void {
  try {
    sessionStorage.setItem(LEAVE_KEY, JSON.stringify({ path, y: Math.round(y) }));
  } catch {
    // Storage unavailable (private mode, quota): the page just opens at the top.
  }
}

/** No leave record (a reload inside the flow): keep the one already armed. */
export function armReturnScroll(): void {
  const leave = read(LEAVE_KEY);
  if (!leave) return;
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(leave));
    sessionStorage.removeItem(LEAVE_KEY);
  } catch {
    // ignore
  }
}

export function takeReturnScroll(path: string): number | null {
  const rec = read(RETURN_KEY);
  try {
    sessionStorage.removeItem(RETURN_KEY);
    sessionStorage.removeItem(LEAVE_KEY);
  } catch {
    // ignore
  }
  return rec && rec.path === path && rec.y > 0 ? rec.y : null;
}
