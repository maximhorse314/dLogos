// A frozen copy (2026-10-16) of the HTTP-to-production research module the offline pool builder runs; the app's Spin research is services/spin/research (no HTTP, service map X8).
/**
 * Read-only lookups against PRODUCTION dLogos, so every person in Spin's pool
 * has a real page on dlogos.xyz. GET requests only.
 *
 * `skipAutoCreate=true` is not optional: without it the profile search creates
 * a profile for a handle-like query (j200), and a lookup must never mint a row.
 */
export const PROD_BASE = "https://dlogos.xyz";
const PROD_AVATARS = "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/avatars/";
const UA = "Mozilla/5.0 (dLogos Spin research)";

export type FetchJson = (url: string) => Promise<unknown>;

export function makeFetchJson(fetchImpl: typeof fetch = fetch, timeoutMs = 20000): FetchJson {
  return async (url: string) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: ctrl.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  };
}

/** profiles.image_url is often a bare filename; that means a file in PROD's avatars bucket. */
export function prodAvatarUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (/^https?:\/\//.test(v)) return v;
  return PROD_AVATARS + v.replace(/^\/+/, "");
}

/** Lowercase, accents off, punctuation off, single spaces. "Beyoncé Knowles-Carter" -> "beyonce knowles carter". */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeHandle(handle: string | null | undefined): string {
  return (handle ?? "").trim().replace(/^@+/, "").toLowerCase();
}

export interface ProdPerson {
  id: string;
  slug: string;
  name: string;
  imageUrl: string;
  xHandle: string | null;
  followers: number;
}

interface ProfileRow {
  id?: string;
  slug?: string;
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
  x_follower_count?: number | null;
}

function toPerson(row: ProfileRow): ProdPerson | null {
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
  const imageUrl = prodAvatarUrl(row.image_url);
  if (!row.id || !row.slug || !name || !imageUrl) return null;
  return { id: row.id, slug: row.slug, name, imageUrl, xHandle: row.x_handle ? normalizeHandle(row.x_handle) : null, followers: row.x_follower_count ?? 0 };
}

/**
 * Below this many followers an exact-name match is too likely to be a stray
 * scraped row rather than the famous person (staging and prod both carry junk
 * profiles with a real name and 1 follower). A handle match skips the floor.
 */
export const MIN_FOLLOWERS_BY_NAME = 20000;

/**
 * Pick the profile that IS this person, from search results. Pure, so the rule
 * is tested rather than trusted: a handle match wins; otherwise an exact full
 * name match with enough followers, the biggest if there are several. Anything
 * looser (a first-name match, a fuzzy near-miss) is refused: a card must never
 * put a real vote behind the wrong person.
 */
export function choosePerson(rows: readonly ProfileRow[], name: string, handle: string | null | undefined): ProdPerson | null {
  const people = rows.map(toPerson).filter((p): p is ProdPerson => p !== null);
  const wantHandle = normalizeHandle(handle);
  if (wantHandle) {
    const byHandle = people.find((p) => p.xHandle === wantHandle);
    if (byHandle) return byHandle;
  }
  const wantName = normalizeName(name);
  const byName = people
    .filter((p) => normalizeName(p.name) === wantName && p.followers >= MIN_FOLLOWERS_BY_NAME)
    .sort((a, b) => b.followers - a.followers);
  return byName[0] ?? null;
}

export async function resolvePerson(fetchJson: FetchJson, name: string, handle: string | null | undefined): Promise<ProdPerson | null> {
  const url = `${PROD_BASE}/api/v2/profiles/search?name=${encodeURIComponent(name)}&skipAutoCreate=true&limit=10`;
  const body = (await fetchJson(url)) as { data?: unknown } | null;
  const data = body?.data as { profiles?: unknown } | unknown[] | undefined;
  const rows = (Array.isArray(data) ? data : ((data as { profiles?: unknown })?.profiles as unknown[]) ?? []) as ProfileRow[];
  return choosePerson(rows, name, handle);
}

export interface ProdNomination {
  nomineeSlug: string;
  person: ProdPerson;
  votes: number;
}

/** A show's real nominations, biggest first, with the nominee as a real profile. */
export async function showNominations(fetchJson: FetchJson, podcastId: string, limit = 25): Promise<ProdNomination[]> {
  const body = (await fetchJson(`${PROD_BASE}/api/v2/podcasts/${podcastId}/nominations?limit=${limit}`)) as {
    data?: { nominations?: Array<{ slug?: string; votes_count?: number; nominee?: ProfileRow }> };
  } | null;
  const out: ProdNomination[] = [];
  for (const row of body?.data?.nominations ?? []) {
    const person = row.nominee ? toPerson(row.nominee) : null;
    if (!person || !row.slug) continue;
    out.push({ nomineeSlug: row.slug, person, votes: row.votes_count ?? 0 });
  }
  return out.sort((a, b) => b.votes - a.votes);
}
