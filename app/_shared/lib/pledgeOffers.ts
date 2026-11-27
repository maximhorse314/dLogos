import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { callService } from "@/lib/services/callService";
import { findPledgeOfferFactsBySlugs, type PledgeOfferFacts } from "@/services/pledges";
import { readPledgeGating } from "@/services/appConfig/pledgeGating";
import { journeyOffersPledge } from "@/lib/nominate/journeyPledge";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { liveBatch } from "./liveBatch";
import { rethrowNextErrors } from "./loaderUtils";
import { nullOnFailure } from "./nullOnFailure";
import { timedQuery } from "./timing";

/**
 * THE JOURNEY'S PLEDGE OFFER (C1) FOR LINKS INTO THE FLOW: does a vote on this pair continue to
 * Pledge? A link that knows links that step (`nominateFlowHref({ pledgeOffer })`), so the flow's
 * door never redirects (docs/routes/nominate.md, "Callers link the step"). One rule
 * (`journeyOffersPledge` over the database facts, `findPledgeOfferFactsBySlugs`), the same the
 * flow's own `resolveFlow` reads (`loadJourneyPledgeOffer`).
 *
 * Content tier (5 minutes, caching.md §2), keyed by the pairs' slugs; a list asks for all its pairs
 * at once (one statement). A failed read is held seconds and reads as no offer: the link then takes
 * the door, which still lands the fan on the right step.
 */

export type OfferPair = { podcastSlug: string; nomineeSlug: string };

/** A pair's key in the answer (slugs are path segments: no "/" in either). */
export const offerKey = (pair: OfferPair) => `${pair.podcastSlug}/${pair.nomineeSlug}`;

type OfferFacts = { savingEnabled: boolean; pairs: PledgeOfferFacts[] };

/** The facts for these pairs and the saving switch, read now (one statement for the pairs); throws when a read fails. */
async function readOfferFacts(pairs: OfferPair[]): Promise<OfferFacts> {
  const gatingRead = callService((db) => readPledgeGating(db), undefined).then((r) => r.data);
  const [facts, gating] = await Promise.all([callService(findPledgeOfferFactsBySlugs, pairs).then((r) => r.data), gatingRead]);
  if (!gating) throw new Error("pledge gating read failed");
  return { savingEnabled: gating.savingEnabled, pairs: facts };
}

/** `readOfferFacts` for one set of pairs (sorted, unique: one entry per set), at the content tier. */
async function offerFactsCached(pairs: OfferPair[]): Promise<OfferFacts | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("pledge offers", () => readOfferFacts(pairs), { page: "pledge-offers", pairs: pairs.length });
}

/** The pairs as one read asks for them: unique, in a stable order (the cache key). */
const uniquePairs = (pairs: OfferPair[]): OfferPair[] =>
  Array.from(new Map(pairs.map((pair) => [offerKey(pair), pair])).entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, pair]) => ({ podcastSlug: pair.podcastSlug, nomineeSlug: pair.nomineeSlug }));

/** Each pair's offer from the facts (`journeyOffersPledge`, the flow's rule); false where none were read. */
function offersFrom(pairs: OfferPair[], unique: OfferPair[], facts: OfferFacts | null, hostname: string | null): Map<string, boolean> {
  const offers = new Map(pairs.map((pair) => [offerKey(pair), false]));
  unique.forEach((pair, i) => {
    const one = facts?.pairs[i];
    if (one && facts) offers.set(offerKey(pair), journeyOffersPledge({ hostname, savingEnabled: facts.savingEnabled, ...one }));
  });
  return offers;
}

/**
 * Each pair's offer, by `offerKey`, at the content tier; false for every pair on a host without the
 * pledging UI (nothing read), and when the read failed. `hostname` is the deployment's
 * (`DEPLOYMENT_HOSTNAME`).
 */
export async function readPledgeOffers(pairs: OfferPair[], hostname: string | null = DEPLOYMENT_HOSTNAME): Promise<Map<string, boolean>> {
  if (pairs.length === 0 || !isPledgingUiHost(hostname)) return offersFrom(pairs, [], null, hostname);
  const unique = uniquePairs(pairs);
  return offersFrom(pairs, unique, await timedQuery("pledge offers", offerFactsCached(unique), { page: "pledge-offers" }), hostname);
}

/**
 * The same, read now, for a caller's own cached body (a page's content-tier bundle, which holds a
 * failure itself): throws when a read fails, so the body can mark its answer degraded instead of
 * keeping "no offer" for its whole lifetime.
 */
export async function readPledgeOffersNow(pairs: OfferPair[], hostname: string | null = DEPLOYMENT_HOSTNAME): Promise<Map<string, boolean>> {
  if (pairs.length === 0 || !isPledgingUiHost(hostname)) return offersFrom(pairs, [], null, hostname);
  const unique = uniquePairs(pairs);
  return offersFrom(pairs, unique, await readOfferFacts(unique), hostname);
}

/** One pair's offer through the request's batch: the holes of a page's cards ask together, one read. */
const offerBatch = liveBatch<OfferPair, boolean>(offerKey, (pairs) => readPledgeOffers(pairs));

/**
 * One card's offer, from its own hole on a page built at deploy (`FlowVoteLink`): per request
 * (`connection()` first, so the build never reads it and the page keeps its tier), asked through
 * the request's batch, so a page of cards is one read.
 */
export async function livePledgeOffer(pair: OfferPair): Promise<boolean> {
  await connection();
  try {
    return (await offerBatch(pair)) ?? false;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[pledge-offers] the batch failed", error);
    return false;
  }
}
