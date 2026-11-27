/**
 * List state lives in the URL, namespaced off the canonical section id:
 * `?supporters_tab=boosting`, `?shape_count=6`, `?voices_page=2`. Pagination and
 * tabs are `<Link scroll={false}>`s to these URLs — the server re-renders with
 * the new slice; no client state, works without JS, back button included.
 *
 * Page-agnostic: a page model satisfies `UrlState` structurally (its own
 * `pagePath` + the request's `searchParams`), and a shared section receives one
 * as a prop.
 */

export type SearchParams = Record<string, string | string[] | undefined>;

export interface UrlState {
  /** This route's own path — what hrefs are built on. */
  pagePath: string;
  searchParams: SearchParams;
}

export function readParam(url: UrlState, section: string, key: string): string | null {
  const raw = url.searchParams[`${section}_${key}`];
  return (Array.isArray(raw) ? raw[0] : raw) ?? null;
}

export function readIntParam(url: UrlState, section: string, key: string, fallback: number): number {
  const n = Number(readParam(url, section, key));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** `readParam` narrowed to an allow-list, else the default. */
export function readEnumParam<T extends string>(
  url: UrlState,
  section: string,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = readParam(url, section, key);
  return (allowed as readonly string[]).includes(raw ?? "") ? (raw as T) : fallback;
}

/** A section's param changes as a patch for `swap({ href })` (null → empty =
 *  remove). `SwapRegion` applies it to the live URL, so a swapped body never
 *  needs — or clobbers — the page's other params. */
export function paramPatch(section: string, changes: Record<string, string | number | null>): string {
  return Object.entries(changes)
    .map(([key, value]) => `${section}_${key}=${value == null ? "" : encodeURIComponent(String(value))}`)
    .join("&");
}

/** This route's URL with one section's params changed (null removes), keeping
 *  every other param, anchored on the section so the jump lands in place. */
export function hrefWith(url: UrlState, section: string, changes: Record<string, string | number | null>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(url.searchParams)) {
    if (v == null) continue;
    for (const value of Array.isArray(v) ? v : [v]) params.append(k, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    const name = `${section}_${key}`;
    if (value == null) params.delete(name);
    else params.set(name, String(value));
  }
  const qs = params.toString();
  return `${url.pagePath}${qs ? `?${qs}` : ""}#${section}`;
}
