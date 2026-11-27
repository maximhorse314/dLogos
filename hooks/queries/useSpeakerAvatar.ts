// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery } from "@tanstack/react-query";
import { profileSearchKeys } from "@/lib/queryKeys";
import { getAvatarImageUrl } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

/** The subset of the profiles-search row this lookup reads. */
interface SearchProfileRow {
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Accept a candidate only when EVERY token of the searched name appears in the
 * candidate's full name — the search is fuzzy (ES + ilike), so this guards
 * against showing a different person's face next to a transcript speaker.
 */
function nameMatches(query: string, row: SearchProfileRow): boolean {
  const full = normalizeName(`${row.first_name ?? ""} ${row.last_name ?? ""}`);
  if (!full) return false;
  const tokens = normalizeName(query).split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => full.includes(t));
}

async function fetchAvatarByName(name: string): Promise<string | null> {
  // skipAutoCreate: this is a passive display lookup — it must never trigger
  // the search route's Apify profile auto-creation side effect.
  const res = await fetch(
    `/api/v2/profiles/search?name=${encodeURIComponent(name)}&skipAutoCreate=true&limit=5`
  );
  if (!res.ok) return null;
  const json = await res.json();
  if (!json?.success || !Array.isArray(json.data)) return null;
  const match = (json.data as SearchProfileRow[]).find(
    (row) => !!row.image_url && nameMatches(name, row)
  );
  if (!match?.image_url) return null;
  // Bare storage filenames resolve to a public URL first (g19: raw filenames
  // break <img>); external hosts then route through the image proxy.
  const resolved = getAvatarImageUrl(match.image_url);
  if (!resolved) return null;
  return imageUrlOr(resolved, "") || null;
}

/**
 * Resolve a person's display name (e.g. a transcript speaker like
 * "David Senra") to their dLogos profile image via the open profiles-search
 * API. Cached per normalized name so every block for the same speaker shares
 * one request; returns null (→ initials fallback) when there's no confident
 * match. Pass null/undefined to disable.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useSpeakerAvatar(name: string | null | undefined): string | null {
  const trimmed = name?.trim() ?? "";
  // Diarization placeholders ("Speaker", "Speaker 2") aren't searchable names.
  const resolvable = trimmed.length > 1 && !/^speaker(\s*\d+)?$/i.test(trimmed);
  const { data } = useQuery({
    queryKey: profileSearchKeys.avatarByName(normalizeName(trimmed)),
    queryFn: () => fetchAvatarByName(trimmed),
    enabled: resolvable,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
  return data ?? null;
}
