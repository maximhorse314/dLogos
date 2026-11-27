import { NOMINATION_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import { readAttribution, referrerCodeOf } from "@/lib/attribution";
import { shareLinkFromAlias } from "@/lib/urlAliases/shareLink";
import { primeShareLink } from "@/lib/urlAliases/shareLinkClient";
import { trackMetaPixelEvent } from "@/utils/metaPixel";
import { armFavoritesNudgeOnFirstSign } from "@/utils/favoritesNudge";
import type { VoteData } from "./actions";

/**
 * The sharer whose link brought the fan in: the tab's recorded landing, not this page's URL
 * (a vote's page, /nominate or a play section, never carries `?ref=`).
 */
export function referrerCode(): string | null {
  return referrerCodeOf(readAttribution()) ?? null;
}

/**
 * What only the browser can do once a vote lands (the analytics event is the action's, on the
 * server): seed the nomination's short link under every ref the share step builds, count a new
 * vote as a Meta Pixel Lead, tell mounted favourites lists the server favourited it, and arm the
 * sidebar's favourites nudge on a first vote.
 */
export function afterVoteInBrowser(vote: VoteData, show: { id: string | null; slug: string }): void {
  if (vote.shareAlias) {
    const link = shareLinkFromAlias(vote.shareAlias, window.location.origin);
    const podcasts = [show.id, show.slug].filter((v): v is string => Boolean(v));
    const profiles = [vote.votedFor.profileId, vote.votedFor.slug, vote.votedFor.handle ? `@${vote.votedFor.handle}` : null].filter((v): v is string => Boolean(v));
    for (const podcast of podcasts) for (const profile of profiles) primeShareLink({ kind: "nomination", podcast, profile }, link);
  }
  if (vote.alreadySigned) return;
  trackMetaPixelEvent("Lead", { content_name: vote.votedFor.slug, content_category: "nomination_vote", podcast_id: show.id ?? undefined });
  window.dispatchEvent(new Event(NOMINATION_FAVORITES_UPDATED_EVENT));
  armFavoritesNudgeOnFirstSign();
}
