import type { PodcastHost } from "@/interfaces/podcast";

/**
 * A podcast's hosts live in `podcast_hosts` (one row per host profile, `position` 0 =
 * primary). Reads embed them on the podcasts row with this select fragment and turn
 * the result into `PodcastHost[]` with `toPodcastHosts` — one shape everywhere.
 */
export const PODCAST_HOSTS_EMBED =
  "hosts:podcast_hosts(id, position, profile_id, created_at, profile:profiles(slug, first_name, last_name, x_handle, image_url))";

type RawHostRow = {
  id?: unknown;
  position?: unknown;
  profile_id?: unknown;
  created_at?: unknown;
  profile?: { slug?: unknown; first_name?: unknown; last_name?: unknown; x_handle?: unknown; image_url?: unknown } | null;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** A profile's display name: first + last, else the slug. */
export function hostDisplayName(p: { first_name?: unknown; last_name?: unknown; slug?: unknown }): string {
  return [str(p.first_name), str(p.last_name)].map((s) => s.trim()).filter(Boolean).join(" ") || str(p.slug);
}

/**
 * Embedded `podcast_hosts` rows → `PodcastHost[]`, primary first. Idempotent: rows that
 * are already `PodcastHost`s pass through, so a podcast mapped twice keeps its hosts.
 * A row whose profile is missing (deleted mid-read) is dropped.
 */
export function toPodcastHosts(raw: unknown): PodcastHost[] {
  if (!Array.isArray(raw)) return [];
  const hosts: Array<PodcastHost & { _at: string }> = [];
  for (const item of raw as RawHostRow[]) {
    if (!item || typeof item !== "object") continue;
    const mapped = item as Partial<PodcastHost>;
    if (!item.profile && typeof mapped.slug === "string" && typeof mapped.name === "string") {
      hosts.push({ ...(mapped as PodcastHost), _at: "" });
      continue;
    }
    const p = item.profile;
    if (!p || !str(p.slug)) continue;
    hosts.push({
      id: str(item.id),
      profile_id: str(item.profile_id),
      position: typeof item.position === "number" ? item.position : 0,
      name: hostDisplayName(p),
      slug: str(p.slug),
      x_handle: str(p.x_handle) || null,
      image_url: str(p.image_url) || null,
      _at: str(item.created_at),
    });
  }
  return hosts
    .sort((a, b) => a.position - b.position || a._at.localeCompare(b._at))
    .map(({ _at: _ignored, ...h }) => h);
}
