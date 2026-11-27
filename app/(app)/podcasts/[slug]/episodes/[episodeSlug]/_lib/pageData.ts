import { offerFromInput } from "@/lib/nominate/journeyPledge";
import { loadEpisodeContent, loadEpisodeOnward } from "./loaders";

/**
 * EVERY CACHED READ THE PAGE RENDERS, IN ONE PLACE (content tier: `"use cache"`, so each lands in the
 * saved page), keyed by the route's two slugs. Two statements (`loaders.ts`): the content (breakdown,
 * ratings and reviews, discussion, campaign guest) and the onward lists (follow-ups, more episodes).
 * Each getter is one part of its statement; a region awaits only the parts it renders, and the parts
 * of one statement land together. The live and viewer reads are `liveModel.ts`'.
 */
export interface EpisodeDataKey {
  slug: string;
  episodeSlug: string;
}

export function createEpisodeData({ slug, episodeSlug }: EpisodeDataKey) {
  const content = () => loadEpisodeContent(slug, episodeSlug);
  const onward = () => loadEpisodeOnward(slug, episodeSlug);
  return {
    /** The rating summary and the written reviews (Reviews, JSON-LD). */
    ratings: async () => (await content()).ratings,
    campaignGuest: async () => (await content()).campaignGuest,
    breakdown: async () => (await content()).breakdown,
    comments: async () => (await content()).comments,
    followUps: async () => (await onward()).followUps,
    /** Each follow-up's pledge offer by the nominee's slug (its Nominate's step), from the same statement. */
    followUpOffers: async (): Promise<Record<string, boolean>> =>
      Object.fromEntries(Object.entries((await onward()).followUpOffers).map(([slug, input]) => [slug, offerFromInput(input)])),
    moreEpisodes: async () => (await onward()).moreEpisodes,
  };
}

export type EpisodeData = ReturnType<typeof createEpisodeData>;
