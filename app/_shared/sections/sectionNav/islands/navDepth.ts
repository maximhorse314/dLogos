/**
 * Per-tab count of in-app pages seen, kept in sessionStorage so it survives
 * full page loads (a plain-anchor card click remounts everything) and dies with
 * the tab. BackLink reads it: depth 1 means this is the first page of the tab,
 * so there is nothing of ours to go back to.
 *
 * The last counted pathname is stored with the count, so the same page never
 * counts twice (React strict-mode double effects, a reload of the same page).
 * Any storage failure (private mode can throw) reads as depth 1, which makes
 * BackLink fall back to its plain link.
 */
const KEY = "dlogos:nav-depth";

type Stored = { depth: number; last: string };

function read(): Stored | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Stored;
    return typeof parsed.depth === "number" && typeof parsed.last === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function recordNavDepth(pathname: string) {
  const prev = read();
  if (prev?.last === pathname) return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ depth: (prev?.depth ?? 0) + 1, last: pathname }));
  } catch {
    // Storage unavailable: depth stays unknown and BackLink uses its href.
  }
}

export function readNavDepth(): number {
  return read()?.depth ?? 1;
}
