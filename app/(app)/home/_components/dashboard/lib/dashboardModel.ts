import { nominationActivityKey } from "@/lib/nomination/activityTypes";
import type { HottestNomination } from "@/app/_shared/lib/deckNomination";
import type { WatchlistItem } from "@/services/episodes";
import { suggestionVotesLabel } from "./fanLogic";
import type { Campaign, Suggestion, WatchEpisode } from "./types";
import { imageUrlOr } from "@/lib/images/renderable";
import { bareHandle as normalizeHandle } from "@/services/profiles/identity";

/**
 * The parts of `prototypes/fan-home/components/useFanHomeData.ts` that were
 * derivations rather than I/O, as pure functions the server loader calls —
 * the hook's own rules, moved out of `useMemo`s (§2c).
 */

/** One watchlist row — the service's own type (`services/episodes`). */
export type { WatchlistItem };

/**
 * "Your nominations" is what the fan ACTED on, not everything a star touched.
 * Until the whole-history vote read answers, the full list shows (hiding real
 * campaigns is worse than briefly showing an extra one).
 */
export function engagedCampaigns(all: Campaign[], votesAnswered: boolean): Campaign[] {
  if (!votesAnswered) return all;
  const engaged = all.filter((c) => c.steps.voted || c.steps.commented || c.steps.topic || c.steps.shared || c.steps.boosted);
  return engaged.length > 0 ? engaged : all;
}

export function toWatchEpisodes(items: WatchlistItem[]): WatchEpisode[] {
  return items.map((item) => ({
    id: item.episode.id,
    title: item.episode.title,
    podcastName: item.episode.podcast?.name ?? "",
    imageUrl: item.episode.image_url ?? item.episode.podcast?.image_url ?? "",
    href: item.episode.podcast?.slug ? `/podcasts/${item.episode.podcast.slug}/episodes/${item.episode.slug}` : "/explore",
    // Not on the watchlist payload: shown only for rows that carry them.
    durationMin: 0,
    takeawaysCount: 0,
    factChecked: false,
    kind: "watchlist",
  }));
}

/**
 * "Suggested for you": the deck minus what the fan already backs.
 *
 * Matched by id, page URL, OR show + handle: a personalized row carries no
 * nominee id (`toDeckNomination`), so the id check alone let the fan's own
 * campaigns back into the rail (the Pages hook still does — docs/tech-debt.md).
 */
export function toSuggestions(deck: HottestNomination[], campaigns: Campaign[]): Suggestion[] {
  const backed = new Set<string>();
  for (const c of campaigns) {
    backed.add(c.id);
    backed.add(c.href);
    if (c.podcastId && c.nomineeXHandle) backed.add(`${c.podcastId}:@${normalizeHandle(c.nomineeXHandle)}`);
  }
  const isBacked = (n: HottestNomination) => {
    const segment = n.nominee?.slug || n.x_handle?.replace(/^@/, "") || "";
    return (
      backed.has(`${n.top_podcast_id}:${n.nominee_profile_id}`) ||
      (!!n.podcast?.slug && !!segment && backed.has(`/podcasts/${n.podcast.slug}/guests/${segment}`)) ||
      (!!n.x_handle && backed.has(`${n.top_podcast_id}:@${normalizeHandle(n.x_handle)}`))
    );
  };
  return deck
    .filter((n) => !isBacked(n))
    .slice(0, 8)
    .map((n) => {
      const segment = n.nominee?.slug || n.x_handle?.replace(/^@/, "") || "";
      return {
        id: `${n.top_podcast_id}:${n.nominee_profile_id}`,
        podcastId: n.top_podcast_id,
        podcastSlug: n.podcast?.slug ?? undefined,
        nomineeXHandle: n.x_handle ?? null,
        nomineeProfileId: n.nominee_profile_id ?? null,
        nomineeSlug: n.nominee?.slug ?? null,
        guestName: [n.nominee?.first_name, n.nominee?.last_name].filter(Boolean).join(" ") || n.x_handle || "This guest",
        guestImageUrl: n.nominee?.image_url ? imageUrlOr(n.nominee.image_url) : "",
        podcastName: n.podcast?.name ?? "",
        podcastImageUrl: n.podcast?.image_url ? imageUrlOr(n.podcast.image_url) : "",
        votes: n.votes_count ?? 0,
        reason: suggestionVotesLabel(n.votes_count ?? 0),
        href: n.podcast?.slug && segment ? `/podcasts/${n.podcast.slug}/guests/${segment}` : "/explore",
      };
    });
}

/** Every card on the page, deduped by activity key, for ONE batched activity read. */
export function activityTargets(campaigns: Campaign[], suggestions: Suggestion[]) {
  const seen = new Set<string>();
  const targets: { podcastId: string; nomineeProfileId: string | null; xHandle: string | null }[] = [];
  const add = (podcastId?: string, profileId?: string | null, handle?: string | null) => {
    if (!podcastId) return;
    const req = { podcastId, nomineeProfileId: profileId || null, xHandle: profileId ? null : handle ?? null };
    const key = nominationActivityKey(req);
    if (!key || seen.has(key)) return;
    seen.add(key);
    targets.push(req);
  };
  for (const c of campaigns) add(c.podcastId, c.nomineeProfileId, c.nomineeXHandle);
  for (const s of suggestions) add(s.podcastId, s.nomineeProfileId, s.nomineeXHandle);
  return targets;
}
