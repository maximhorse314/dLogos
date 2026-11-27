import { cleanLanes } from "./research/lanes";
import type { SpinFilter, SpinPool } from "./spinLogic";

/**
 * What /spin draws from, in the address bar: `/spin?cat=tech,science&speaker=michael-saylor&show=jre`.
 * It is the same `SpinFilter` settings keep, so a link is exactly someone's picks: one person or show on a
 * side is a lock, several narrow that side, and lanes narrow whatever is not named. Anyone who opens the link
 * gets that machine, and it becomes their saved picks (docs/routes/spin.md).
 */
export const SPIN_PARAM = { categories: "cat", speakers: "speaker", shows: "show" } as const;

/** Enough for any real narrowing, and keeps a link from carrying the whole pool. */
export const MAX_KEYS_PER_SIDE = 20;
const MAX_KEY_LENGTH = 100;
/** Pool keys and dLogos slugs are both lowercase kebab. Anything else never names a person or show. */
const KEY_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isSpinKey(value: string): boolean {
  return value.length <= MAX_KEY_LENGTH && KEY_RE.test(value);
}

/** Every value of a param, comma lists included, trimmed and lowercased. */
function values(params: URLSearchParams, name: string): string[] {
  return params
    .getAll(name)
    .flatMap((v) => v.split(","))
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

function keys(params: URLSearchParams, name: string): string[] {
  return Array.from(new Set(values(params, name).filter(isSpinKey))).slice(0, MAX_KEYS_PER_SIDE);
}

/**
 * The picks a link carries, or null when it carries none. A link whose values are all junk is also null, so a
 * mangled link never wipes the fan's own saved picks.
 */
export function filterFromQuery(params: URLSearchParams): SpinFilter | null {
  const filter: SpinFilter = {
    categories: cleanLanes(values(params, SPIN_PARAM.categories)),
    speakers: keys(params, SPIN_PARAM.speakers),
    shows: keys(params, SPIN_PARAM.shows),
  };
  return filter.categories.length + filter.speakers.length + filter.shows.length > 0 ? filter : null;
}

/**
 * The search string for these picks, keeping the link's other params (`ref`, `utm_*`). Keys and lanes are plain
 * kebab, so they are written as-is: `speaker=a,b` reads better in a shared link than `speaker=a%2Cb`.
 */
export function searchWithFilter(search: string, filter: SpinFilter): string {
  const rest = new URLSearchParams(search);
  Object.values(SPIN_PARAM).forEach((name) => rest.delete(name));
  const parts = rest.toString() ? [rest.toString()] : [];
  const add = (name: string, list: string[]) => {
    if (list.length > 0) parts.push(`${name}=${list.join(",")}`);
  };
  add(SPIN_PARAM.categories, cleanLanes(filter.categories));
  add(SPIN_PARAM.speakers, filter.speakers.filter(isSpinKey).slice(0, MAX_KEYS_PER_SIDE));
  add(SPIN_PARAM.shows, filter.shows.filter(isSpinKey).slice(0, MAX_KEYS_PER_SIDE));
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/**
 * Points a link's keys at this machine's pool. A link may name someone by their dLogos slug (a page's "Full Spin",
 * a pick from search on another device); when the pool has them under its own key, the key is used, so their
 * authored cards still land. Keys the pool does not know at all are `missing`: the arena looks them up on dLogos.
 */
export function resolveFilterKeys(filter: SpinFilter, pool: SpinPool): { filter: SpinFilter; missing: { speakers: string[]; shows: string[] }; changed: boolean } {
  let changed = false;
  const side = (picked: string[], all: Array<{ key: string; dlogosSlug: string | null }>) => {
    const byKey = new Set(all.map((x) => x.key));
    const bySlug = new Map(all.filter((x) => x.dlogosSlug).map((x) => [x.dlogosSlug as string, x.key]));
    const missing: string[] = [];
    const out = picked.map((k) => {
      if (byKey.has(k)) return k;
      const key = bySlug.get(k);
      if (key) {
        changed = true;
        return key;
      }
      missing.push(k);
      return k;
    });
    return { keys: Array.from(new Set(out)), missing };
  };
  const speakers = side(filter.speakers, pool.speakers);
  const shows = side(filter.shows, pool.shows);
  return {
    filter: changed ? { ...filter, speakers: speakers.keys, shows: shows.keys } : filter,
    missing: { speakers: speakers.missing, shows: shows.missing },
    changed,
  };
}
