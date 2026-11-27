import { cache } from "react";
import { connection } from "next/server";
import { getBackerPaidBoost, getBoostSummary, hasPaidBackerBoost } from "@/services/boosts";
import { readPledgeAmounts } from "@/services/pledges/switchReads";
import { getBackerPledgeFact, getStandingPublicPledgeFact } from "@/services/pledges/backingFacts";
import { getNominationBeneficiaries, getNominationPagePledging, getPublicPledgeStats, hasConfirmedBackerPledge } from "@/services/pledges";
import { callService } from "@/lib/services/callService";
import { recentPledgesFrom, type PledgeBoardRowLike } from "@/lib/nominate/pledgeLogic";
import { offerKey, readPledgeOffers } from "@/app/_shared/lib/pledgeOffers";
import { timedQuery } from "@/app/_shared/lib/timing";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { BENEFICIARY_UNREACHABLE, NO_BENEFICIARY_MESSAGE, beneficiaryReadOf, type BeneficiaryRead } from "./beneficiary";

/**
 * THE PLEDGE AND BOOST STEPS' READS, over `services/pledges` and `services/boosts` (Drizzle,
 * through `callService`; docs/playbooks/services.md §7). Per request: each is a money fact, a gate or a count;
 * only the pledge offer's facts are cached (content tier). Each per-request read waits for
 * `connection()`, so a prerender of the step (Next's runtime prerender after every render) never
 * starts it.
 */

async function quiet<T>(label: string, read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await timedQuery(label, read(), { page: "nominate" });
  } catch (error) {
    console.error(`[nominate] ${label} failed`, String(error));
    return empty;
  }
}

/** `takeoverPledgeStats`'s shape: null until a real board answer exists. */
export interface TakeoverStats {
  totalAmountCents: number;
  uniqueBackers: number;
}

/** The nomination's pledge board totals. */
export async function loadPledgeStats(speaker: LiveSpeaker, show: LiveShow): Promise<TakeoverStats | null> {
  if (!show.id || !speaker.profileId) return null;
  await connection();
  const podcastId = show.id;
  const nomineeProfileId = speaker.profileId;
  const stats = await quiet("pledge stats", async () => (await callService(getPublicPledgeStats, { podcastId, nomineeProfileId })).data, null);
  return stats ? { totalAmountCents: stats.total_amount_cents, uniqueBackers: stats.unique_backers } : null;
}

/** Recent public pledges for the pledge step's social line (private backers already withheld). */
/** The board's recent public pledges, newest first; null when the read failed (not the same as none). */
export async function loadRecentPledges(speaker: LiveSpeaker, show: LiveShow): Promise<{ name: string; amountCents: number }[] | null> {
  if (!show.slug || !speaker.slug) return [];
  await connection();
  const podcastSlug = show.slug;
  const nomineeSlug = speaker.slug;
  const board = await quiet(
    "pledge board",
    async () => (await callService(getNominationPagePledging, { podcastSlug, nomineeSlug, limit: 20 })).data.board as PledgeBoardRowLike[],
    null,
  );
  return board === null ? null : recentPledgesFrom(board);
}

/**
 * Does this pair's journey offer a pledge (C1)? The shared offer read (`readPledgeOffers`: whether
 * the nomination takes pledges, the pair's beneficiary, `pledge_saving_enabled`, then
 * `journeyOffersPledge` with the host; content tier: an edit shows within its 5 minutes, and the
 * money actions check every gate again when they run), keyed by the URL's slugs so `resolveFlow`
 * starts it beside the speaker and show reads. The links into the flow read the same
 * (`nominateFlowHref({ pledgeOffer })`). The host is checked first; every read fails closed (no
 * pledge step, never a step that refuses).
 */
export const loadJourneyPledgeOffer = cache(async (podcastSlug: string, nomineeSlug: string, hostname: string | null): Promise<boolean> => {
  const pair = { podcastSlug, nomineeSlug };
  return (await readPledgeOffers([pair], hostname)).get(offerKey(pair)) ?? false;
});

/** The nomination's beneficiaries for the pledge card; a failed read is `unreachable`, never a claim about the campaign. */
export async function loadPledgeBeneficiary(speaker: LiveSpeaker, show: LiveShow): Promise<BeneficiaryRead> {
  const podcastId = show.id;
  if (!podcastId || (!speaker.profileId && !speaker.slug)) return { status: "unconfigured", message: NO_BENEFICIARY_MESSAGE };
  await connection();
  const result = await quiet(
    "pledge beneficiary",
    async () => ({ beneficiary: (await callService(getNominationBeneficiaries, { podcastId, nomineeProfileId: speaker.profileId ?? null, nomineeSlug: speaker.slug ?? null })).data }),
    null,
  );
  return result ? beneficiaryReadOf(result.beneficiary) : BENEFICIARY_UNREACHABLE;
}

/** The boost board's totals. */
export async function loadBoostSummary(speaker: LiveSpeaker, show: LiveShow): Promise<{ totalAmountCents: number; boostCount: number } | null> {
  if (!show.id) return null;
  if (!speaker.profileId) return null;
  await connection();
  const podcastId = show.id;
  const summary = await quiet(
    "boost summary",
    async () => (await callService(getBoostSummary, { podcastId, nomineeProfileId: speaker.profileId ?? null })).data,
    null,
  );
  return summary ? { totalAmountCents: summary.total_amount_cents, boostCount: summary.boost_count } : null;
}

/** The show's configured pledge ladder (`podcasts.page_config.pledge_amounts`). */
export async function loadPledgeAmounts(show: LiveShow): Promise<number[] | null> {
  if (show.pledgeAmounts !== undefined) return show.pledgeAmounts ?? null;
  if (!show.id) return null;
  await connection();
  const podcastId = show.id;
  return quiet("pledge amounts", async () => (await callService(readPledgeAmounts, podcastId)).data, null);
}

/**
 * What the rally step may claim about money, read from the ROW, never from the URL: a confirmed
 * pledge / a paid boost this flow just made (`?pl=` / `?bo=`), scoped to the pair and to the
 * signed-in fan who made it (`backer`, the viewer part's; null reads nothing).
 */
export interface BackingFact {
  amountCents: number;
  organizationName: string | null;
  /** The beneficiary's logo, resolved (`organizationLogoUrl`), or null. */
  organizationLogoUrl: string | null;
  /** The name the card prints, or null when the backer chose not to be named. */
  backerName: string | null;
  /** The backer's own profile photo (raw `image_url`), only for a backer who is named. */
  backerImageUrl: string | null;
}

const UUID = /^[0-9a-f-]{36}$/i;

/** The backer's own confirmed pledge on the pair (`?pl=` after paying). A failed read shows no card. */
export async function loadConfirmedPledge(id: string, show: LiveShow, speaker: LiveSpeaker, backer: string | null): Promise<BackingFact | null> {
  if (!backer || !UUID.test(id) || !show.id || !speaker.profileId) return null;
  await connection();
  const input = { pledgeId: id, backerId: backer, podcastId: show.id, nomineeProfileId: speaker.profileId };
  return quiet("confirmed pledge", async () => (await callService(getBackerPledgeFact, input)).data, null);
}

/**
 * The signed-in fan's own standing pledge on this nomination, for a deck opened WITHOUT a pledge
 * id (`backer`, the viewer part's; null reads nothing): every share control opens the deck as a
 * plain `rally` entry, so without this a fan sees their pledge cards once and never again. PUBLIC
 * PLEDGES ONLY: `backer` comes from the identity cookie, never proof for money, so this returns
 * only what the public board already shows. A private pledge's cards come with its `?pl=`.
 */
export async function loadViewerPledge(backer: string | null, show: LiveShow, speaker: LiveSpeaker): Promise<BackingFact | null> {
  if (!backer || !UUID.test(backer) || !show.id || !speaker.profileId) return null;
  await connection();
  const input = { backerId: backer, podcastId: show.id, nomineeProfileId: speaker.profileId };
  return quiet("viewer pledge", async () => (await callService(getStandingPublicPledgeFact, input)).data, null);
}

export async function loadPaidBoost(id: string, show: LiveShow, speaker: LiveSpeaker, backer: string | null): Promise<BackingFact | null> {
  if (!backer || !UUID.test(id) || !show.id) return null;
  await connection();
  // `nomination_boosts` has no `display_name` column: the old supabase-js select failed on it, so
  // this card never showed. The booster's name is the one given at checkout (`metadata.booster_name`).
  const subject = { profileId: backer, boostId: id, podcastId: show.id, nomineeProfileId: speaker.profileId ?? null };
  const row = await quiet("paid boost", async () => (await callService(getBackerPaidBoost, subject)).data, null);
  if (!row) return null;
  return { amountCents: row.amount_cents, organizationName: null, organizationLogoUrl: null, backerName: row.booster_name, backerImageUrl: null };
}

/**
 * Shape's "Your pledge is recorded": true only when `?pl=` is the signed-in fan's own confirmed
 * pledge on the pair (viewer part only). False without one, and on any failure.
 */
export async function loadViewerPledged(profileId: string, pledgeId: string | null, show: LiveShow, speaker: LiveSpeaker): Promise<boolean> {
  if (!pledgeId || !show.id || !speaker.profileId) return false;
  const subject = { profileId, pledgeId, podcastId: show.id, nomineeProfileId: speaker.profileId };
  return quiet("viewer pledge", async () => (await callService(hasConfirmedBackerPledge, subject)).data, false);
}

/**
 * Shape's "Your boost is recorded": true only when `?bo=` is the signed-in fan's own paid boost
 * on the pair (viewer part only). False without one, and on any failure.
 */
export async function loadViewerBoosted(profileId: string, boostId: string | null, show: LiveShow, speaker: LiveSpeaker): Promise<boolean> {
  if (!boostId || !show.id || !speaker.profileId) return false;
  const subject = { profileId, boostId, podcastId: show.id, nomineeProfileId: speaker.profileId };
  return quiet("viewer boost", async () => (await callService(hasPaidBackerBoost, subject)).data, false);
}
