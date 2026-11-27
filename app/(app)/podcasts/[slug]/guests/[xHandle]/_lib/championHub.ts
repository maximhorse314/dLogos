import { cache } from "react";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { getShareUrl } from "@/lib/share/shareMessageUtils";
import type { Podcast } from "@/interfaces/podcast";
import type { ChampionActionInput } from "@/lib/nomination/championHubLogic";
import type { FlowKind } from "@/app/_shared/lib/flow";
import type { V3Activity } from "@/lib/podcast/v3Types";
import { buildChironActivities, type BoostRow, type PledgeActivityRow } from "./chironActivities";
import type { NominationLiveModel } from "./liveModel";
import type { NominationViewer } from "./types";

/**
 * THE CHAMPION HUB'S INPUT, built once per request from the page's own reads —
 * the Pages route's `championActionInput` / `championHubData`. The banner, the
 * rail card, the section above Supporters, the Hub dialog and the welcome all
 * read this one object, so none of them can disagree about what the fan has
 * done or what the next goal is.
 *
 * Plain JSON: it crosses into the client islands (banner, welcome) as a prop
 * and into the Hub dialog as its trigger's `data-hub`.
 */
export interface ChampionHubData {
  podcast: { id: string; name: string | null; slug: string | null; image_url: string | null };
  /** The nominee's URL segment: profile slug first, X handle as the fallback. */
  nomineeIdentifier: string;
  nomineeSlug?: string;
  nomineeXHandle?: string;
  nomineeProfileId?: string;
  speakerName: string;
  speakerFirstName: string;
  speakerImageUrl: string | null;
  inviteCode?: string;
  /** The fan's own link (their invite code as `?ref=`), what every Hub share carries. */
  shareUrl: string;
  voteCount: number;
  voterNumber: number;
  votesSinceYou: number;
  viewsFromShares: number;
  nextMilestone: number;
  votesToMilestone: number;
  boostCents: number;
  actionInput: ChampionActionInput;
  /** Each flow act's link (the page's `flowCtx.flowHrefs`: the vote on the step the flow opens). */
  flowHrefs: Record<FlowKind, string>;
}

/** The ticker's rows (votes/topics/questions, then pledges, then boosts) — the
 *  banner's "since you last looked" and the welcome's activity strip read them. One array per
 *  request (`cache()` on the request's model): both islands get the same object, so the RSC
 *  payload carries it once and the second is a reference. */
export const loadChironActivities = cache(async function loadChironActivities(model: NominationLiveModel): Promise<V3Activity[]> {
  const [activity, pledgeActivity, boosting] = await Promise.all([
    model.data.activity(),
    model.data.pledgeActivity(),
    model.data.boosting(),
  ]);
  return buildChironActivities({
    activity: activity ?? [],
    pledgeActivity: (pledgeActivity ?? []) as PledgeActivityRow[],
    boosts: (boosting?.boosts ?? []) as BoostRow[],
    guestName: model.nomineeName,
  });
});

/** What the page knows about this fan. `voterNumber` is their signature's `signature_number`
 *  (as the Pages route reads it), 0 when unknown. `voted` is a vote the server could not see
 *  but the browser holds (`recoverVotedPart`): its invite code. */
export interface ChampionViewerState {
  viewer: NominationViewer | null;
  boostCents: number;
  voterNumber: number;
  voted?: { inviteCode: string | null };
}

/** An anonymous fan: the state every viewer-dependent Hub piece renders first. */
export const ANONYMOUS_CHAMPION: ChampionViewerState = { viewer: null, boostCents: 0, voterNumber: 0 };

/** The fan's own state: the viewer bundle, one statement (none for an anonymous request, so it resolves at once). */
export async function loadChampionViewerState(model: NominationLiveModel): Promise<ChampionViewerState> {
  const viewer = await model.data.viewer();
  const boostCents = viewer?.boostCents ?? 0;
  const voterNumber: number = viewer?.signerStats?.signature_number || viewer?.signature?.signature_number || 0;
  return { viewer, boostCents, voterNumber };
}

/** One object per request (`cache()` on the request's model): the banner, the welcome, the rail
 *  card and the section all get the same one, so the RSC payload carries it once. Its parts: the
 *  viewer's row and the live vote count. */
export const loadChampionHubData = cache(async (model: NominationLiveModel): Promise<ChampionHubData> => {
  const [state, tally] = await Promise.all([loadChampionViewerState(model), model.data.tally()]);
  return buildChampionHubData(model, state, tally.signatureCount);
});

/** `signatureCount` is the live vote count (`data.tally()`); the viewer's own total wins where they voted. */
export function buildChampionHubData(model: NominationLiveModel, state: ChampionViewerState, signatureCount: number): ChampionHubData {
  const { core } = model;
  const { podcast, nominee, resolvedNominee } = core;
  const { viewer, boostCents, voterNumber, voted } = state;

  const signature = viewer?.signature ?? null;
  const stats = viewer?.signerStats ?? null;
  const hasVoted = !!signature || !!voted;
  const voteCount = stats?.total_signatures || signatureCount || 0;
  const milestone = getFOMOMilestone(voteCount);
  const speakerName = model.nomineeName || (model.xHandle ? `@${model.xHandle}` : "") || "this guest";

  const actionInput: ChampionActionInput = {
    hasVoted,
    hasComment: !!signature?.comment,
    hasBoosted: boostCents > 0,
    boostAvailable: model.boostReady,
    pledgeAvailable: model.pledgeReady,
    cardsAvailable: model.visible("share"),
    questionsAvailable: model.visible("shape"),
    highlightsAvailable: model.visible("voices"),
  };

  const inviteCode = voted?.inviteCode ?? signature?.invite_code ?? viewer?.inviteCode ?? undefined;

  return {
    podcast: {
      id: podcast.id,
      name: podcast.name ?? null,
      slug: podcast.slug ?? null,
      image_url: podcast.image_url ?? null,
    },
    nomineeIdentifier: model.nomineeIdentifier,
    nomineeSlug: resolvedNominee.slug ?? nominee?.slug ?? undefined,
    nomineeXHandle: model.xHandle ?? undefined,
    nomineeProfileId: resolvedNominee.id ?? nominee?.id ?? undefined,
    speakerName,
    speakerFirstName: nominee?.first_name?.trim() || speakerName,
    speakerImageUrl: nominee?.image_url ?? null,
    inviteCode,
    shareUrl: getShareUrl(podcast as Podcast, model.nomineeIdentifier, undefined, inviteCode, model.origin),
    voteCount,
    voterNumber,
    votesSinceYou: hasVoted ? stats?.signatures_since ?? 0 : 0,
    viewsFromShares: hasVoted ? stats?.views_from_shares ?? 0 : 0,
    nextMilestone: milestone,
    votesToMilestone: Math.max(0, milestone - voteCount),
    boostCents,
    actionInput,
    flowHrefs: model.flowCtx.flowHrefs,
  };
}

/**
 * The localStorage keys a vote cast without a login cookie lives under (the Pages
 * route's `nomination_signature_*` / `nomination_invite_code_*`), for each handle
 * form the nominee can be stored under.
 */
export const localVoteStorageKeys = cache(function localVoteStorageKeys(model: NominationLiveModel): { signature: string[]; inviteCode: string[] } {
  const podcastId = model.core.podcast.id;
  const handles = Array.from(
    new Set([model.core.resolvedNominee.x_handle || model.core.nomineeCacheKey, model.core.nominee?.x_handle].filter(Boolean)),
  );
  return {
    signature: handles.map((h) => `nomination_signature_${podcastId}_${h}`),
    inviteCode: handles.map((h) => `nomination_invite_code_${podcastId}_${h}`),
  };
});
