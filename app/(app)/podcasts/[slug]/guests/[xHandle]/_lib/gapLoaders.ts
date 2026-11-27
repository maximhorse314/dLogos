import { cache } from "react";
import { cacheLife } from "next/cache";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { formatRelativeTime } from "@/utils/utils";
import { timedQuery } from "./timing";
import { inWave2 } from "@/app/_shared/lib/waves";
import type { SignatureFilter, SignaturesPage } from "./types";
import { callService } from "@/lib/services/callService";
import { logEvent } from "@/lib/errors";
import type { Db } from "@/db/client";
import { listRecentlyVotedNominations, listSupporters, type RecentlyVotedNomination, type RecentVotePerson, type SupporterFilter } from "@/services/nominations";

/**
 * THE GAP LOADERS: the reads the page bundles (`./loaders.ts`) do not carry, each through its
 * service (`callService`): a Supporters tab's first page and the site-wide "Trending nominees"
 * carousel. The live supporter lists and pledge reads are the live bundle's (`loadNominationLive`).
 */

/** A Supporters tab's narrowing (`services/nominations` `listSupporters`). */
const SUPPORTER_FILTERS: Record<SignatureFilter, SupporterFilter> = { all: {}, featured: { featuredOnly: true }, comments: { withComment: true } };

/**
 * A Supporters tab's first page with its total (`services/nominations` `listSupporters`): the same
 * rows, redaction and money flags as the page's sections bundle. A private signer surfaces as
 * "Anonymous" with no name, avatar or profile link; the service's projection does it. A failed
 * read is an empty page.
 */
export const loadSignaturesPage = cache(
  async (
    podcastId: string,
    nomineeProfileId: string,
    boosted: boolean,
    pledged: boolean,
    filter: SignatureFilter = "all",
    limit: number = NOMINATION_PAGE_LIMITS.signatures,
  ): Promise<SignaturesPage> => {
    const query = { podcastId, nomineeProfileId, filter: SUPPORTER_FILTERS[filter], limit, gates: { boosted, pledged } };
    try {
      const { data } = await timedQuery(
        `signatures:${filter}`,
        callService(listSupporters, query),
        { slug: podcastId, nomineeSlug: nomineeProfileId },
      );
      return {
        signatures: data.rows,
        pagination: { page: 1, limit, total: data.total, totalPages: Math.max(1, Math.ceil(data.total / limit)), hasMore: data.total > data.rows.length },
      };
    } catch (error) {
      // callService logged it; the tab shows no rows.
      rethrowNextErrors(error);
      return { signatures: [], pagination: { page: 1, limit, total: 0, totalPages: 1, hasMore: false } };
    }
  },
);

/**
 * The "Trending Nominees" carousel (`services/nominations` `listRecentlyVotedNominations`):
 * site-wide, the most-voted nominations among the last `RECENT_VOTES.window` signatures, each with
 * its newest vote. A ranking of recent momentum, not all-time totals (docs/tech-debt.md).
 */
export const RECENT_VOTES = { window: 3000, limit: 20 } as const;

/** A carousel card as `RecentVotesSection` reads it. "2h ago" is computed here, inside the cache, so the saved page is deterministic. */
export function toRecentVoteCards(rows: RecentlyVotedNomination[]) {
  const person = (p: RecentVotePerson | null) =>
    p ? { id: p.id, first_name: p.firstName, last_name: p.lastName, x_handle: p.xHandle, username: p.username, slug: p.slug, image_url: p.imageUrl } : null;
  return rows.map((row) => ({
    podcast_id: row.podcast.id,
    x_handle: row.xHandle,
    podcast: { id: row.podcast.id, slug: row.podcast.slug, name: row.podcast.name, image_url: row.podcast.imageUrl },
    nominee: person(row.nominee),
    votes_count: row.votes,
    votes: [{ created_at: row.lastVoteAt, ago: row.lastVoteAt ? formatRelativeTime(row.lastVoteAt) : "", voter: person(row.lastVoter) }],
  }));
}

export type RecentVoteCard = ReturnType<typeof toRecentVoteCards>[number];

/**
 * CONTENT TIER. The scan is site-wide and carries nothing viewer-specific; it is cached with the
 * page's other below-the-fold content. A failed scan is held seconds inside the cache
 * (`nullOnFailure`) and degrades to an empty strip outside it.
 */
export const loadRecentVotes = cache(() =>
  inWave2(recentVotesCached)
    .then((votes) => votes ?? [])
    .catch((error) => {
      rethrowNextErrors(error);
      logEvent("error", "[nomination] recent votes failed", { error: String(error) });
      return [] as RecentVoteCard[];
    }),
);

async function recentVotesCached(): Promise<RecentVoteCard[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "recent votes",
    async () => toRecentVoteCards((await callService(listRecentlyVotedNominations, RECENT_VOTES)).data),
    { page: "nomination" },
  );
}
