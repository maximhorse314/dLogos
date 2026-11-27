import { categoryDomainOf, normalizeCategorySlugs } from "@/constants/categories";
import { profileUrl } from "@/lib/seo/profileUrl";
import { loadNominationMoneyTotals, moneyFromRows } from "@/services/pledges/totals";
import { boostCardFields, EMPTY_BOOST_TOTALS, EMPTY_TOTALS, pledgeCardFields } from "@/lib/pledging/nominationTotals";
import type { BrowsePodcast, BrowseSpeaker } from "@/lib/browse/types";
import type { ExploreNomination, ExplorePodcastCard, ExploreQuestionCard, ExploreSpeakerCard } from "@/lib/explore/types";
import type { RankedNomination, RankedPodcast, RankedSpeaker, RankNominationsQuery, TopQuestion } from "@/services/discovery";
import { discoveryBundle } from "./discovery";

/**
 * Discovery rows (`app/_shared/lib/discovery.ts`) → the cards the browse indexes and the landing
 * render. Pure, except `rankingsWithMoney` (rankings and their money, one statement) and `moneyFor`
 * (the money of rows already read, the landing's).
 */

export type Money = Awaited<ReturnType<typeof loadNominationMoneyTotals>>;
export const NO_MONEY: Money = { pledges: EMPTY_TOTALS, boosts: EMPTY_BOOST_TOTALS };

/** Pledge and boost totals for every show a list touches: one read per list (the landing, whose money may fail alone). */
export function moneyFor(rows: readonly RankedNomination[]): Promise<Money> {
  return loadNominationMoneyTotals({ podcastIds: Array.from(new Set(rows.map((r) => r.podcast.id))) });
}

/**
 * Nomination rankings with the pledge and boost totals of every show the rankings in `moneyOf` (all, by
 * default) list, in ONE statement (`getDiscoveryBundle` with `money`): each ranking as its runner returns it,
 * the money as `loadNominationMoneyTotals` builds it over their show ids. Throws on failure, both parts (one
 * statement): the caller's `nullOnFailure` holds it for seconds (at build, a per-request hole), where a failed
 * money read alone used to bake badge-less cards in for the deploy.
 */
export async function rankingsWithMoney<K extends string>(
  rankings: Record<K, RankNominationsQuery>,
  moneyOf: readonly NoInfer<K>[] = Object.keys(rankings) as K[],
): Promise<{ ranked: Record<K, RankedNomination[]>; money: Money }> {
  const bundle = await discoveryBundle({ nominations: rankings, money: moneyOf });
  return { ranked: bundle.nominations as Record<K, RankedNomination[]>, money: moneyFromRows(bundle.money ?? { pledges: [], boosts: [] }) };
}

export function domainsOf(categories: readonly string[]): string[] {
  return Array.from(new Set(categories.map(categoryDomainOf).filter((d): d is string => d !== null)));
}

/** A nomination's guest path key: the profile slug, else the handle. */
const guestKey = (n: RankedNomination) => n.nominee.slug || n.nominee.xHandle;

export function nominationCard(n: RankedNomination, money: Money, votes7d = 0): ExploreNomination {
  const tags = normalizeCategorySlugs(n.podcast.categories);
  return {
    id: `${n.podcast.id}:${guestKey(n)}`,
    podcastId: n.podcast.id,
    guest: n.nominee.name,
    guestImage: n.nominee.imageUrl,
    xHandle: n.nominee.xHandle,
    nomineeSlug: n.nominee.slug,
    nomineeProfileId: n.nominee.id,
    podcast: n.podcast.name,
    podcastSlug: n.podcast.slug,
    podcastImage: n.podcast.imageUrl,
    votes: n.votes,
    votes7d,
    tags,
    domains: domainsOf(tags),
    href: `/podcasts/${n.podcast.slug}/guests/${guestKey(n)}`,
    ...pledgeCardFields(money.pledges.totalsFor(n.podcast.id, n.nominee.id)),
    ...boostCardFields(money.boosts.totalsForHandle(n.podcast.id, n.nominee.xHandle)),
  };
}

/** The 7-day count for each nomination of a list, keyed like `nominationCard`'s id. */
export function votesByCardId(rows: readonly RankedNomination[]): Map<string, number> {
  return new Map(rows.map((n) => [`${n.podcast.id}:${guestKey(n)}`, n.votes]));
}

export function podcastCard(p: RankedPodcast): BrowsePodcast {
  const categories = normalizeCategorySlugs(p.categories);
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    image: p.imageUrl,
    nominations: p.nominations,
    votes: p.votes,
    votes30d: p.votesWindow,
    categories,
    domains: domainsOf(categories),
    href: `/podcasts/${p.slug}`,
  };
}

export function speakerCard(s: RankedSpeaker): BrowseSpeaker {
  const categories = normalizeCategorySlugs(s.categories);
  return {
    id: s.id,
    slug: s.slug,
    xHandle: s.xHandle,
    name: s.name,
    image: s.imageUrl,
    votes: s.votes,
    votes7d: s.votes7d,
    votes30d: s.votes30d,
    followers: s.followers,
    categories,
    domains: domainsOf(categories),
    href: profileUrl(s.slug || s.xHandle),
  };
}

/** A show on a rail: the window's count is the "this month" line. */
export function podcastRailCard(p: BrowsePodcast): ExplorePodcastCard {
  return { id: p.id, name: p.name, slug: p.slug, image: p.image, nominations: p.nominations, votes: p.votes, votesPeriod: p.votes30d, href: p.href };
}

/** A person on a rail: the last 30 days are the "this month" line. */
export function speakerRailCard(s: BrowseSpeaker): ExploreSpeakerCard {
  const month = s.votes30d ?? 0;
  return { handle: s.xHandle || s.id, name: s.name, image: s.image, votes: s.votes, votesPeriod: month > 0 ? month : null, href: s.href };
}

export function questionCard(q: TopQuestion): ExploreQuestionCard {
  return {
    id: q.id,
    text: q.text,
    votes: q.votes,
    guest: q.nominee.name,
    guestImage: q.nominee.imageUrl,
    podcast: q.podcast.name,
    podcastImage: q.podcast.imageUrl,
    href: `/podcasts/${q.podcast.slug}/guests/${q.nominee.slug || q.nominee.xHandle}?f=shape`,
  };
}
