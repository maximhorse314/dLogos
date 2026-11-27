/**
 * A person's dLogos photo by display name — `hooks/queries/useSpeakerAvatar.ts`
 * without TanStack: the same open profiles search (from the BROWSER, so it is
 * the fan's own rate-limit budget), the same every-token name match (the search
 * is fuzzy; a wrong face is worse than initials), cached per name for the page's
 * life. Used by the transcript's speaker chips and the share card's guest.
 */

const cache = new Map<string, Promise<string | null>>();

const normalize = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

interface Row {
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
}

function nameMatches(query: string, row: Row): boolean {
  const full = normalize(`${row.first_name ?? ""} ${row.last_name ?? ""}`);
  if (!full) return false;
  const tokens = normalize(query).split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => full.includes(t));
}

/** Diarization placeholders ("Speaker", "Speaker 2") aren't searchable names. */
export function isResolvableName(name: string | null | undefined): name is string {
  const trimmed = name?.trim() ?? "";
  return trimmed.length > 1 && !/^speaker(\s*\d+)?$/i.test(trimmed);
}

export function speakerAvatar(name: string): Promise<string | null> {
  const key = normalize(name);
  let hit = cache.get(key);
  if (!hit) {
    hit = fetch(`/api/v2/profiles/search?name=${encodeURIComponent(name.trim())}&skipAutoCreate=true&limit=5`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!json?.success || !Array.isArray(json.data)) return null;
        // Raw: the shared avatar resolves bare filenames and proxies it (`resolveAvatarSrc`).
        const match = (json.data as Row[]).find((row) => !!row.image_url && nameMatches(name, row));
        return match?.image_url ?? null;
      })
      .catch(() => null);
    cache.set(key, hit);
  }
  return hit;
}
