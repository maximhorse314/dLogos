import { PLEDGE_TAKEOVER_COPY, rallyCopyFor } from "@/lib/nominate/pledgeLogic";
import { isWebSpeaker, payoffFromStatus, railFor, type FlowEntry } from "@/lib/nominate/logic";
import { AddCatalystGate } from "@/app/_shared/share/AddCatalystGate";
import type { PageViewerIdentity } from "@/app/_shared/lib/viewer/holes";
import type { OwnSignature } from "@/services/votes";
import { loadCatalysts, loadCustomCards, loadPairStatus } from "../../_lib/data";
import { loadConfirmedPledge, loadPaidBoost, loadViewerPledge } from "../../_lib/pledgeReads";
import { exitHref, flowHref } from "../../_lib/state";
import { claimsAVote, type PairModel } from "../Steps";
import type { RallyData, RallyVariant } from "../islands/RallyControls";

/*
 * RALLY'S DATA (step three, the share step): everything the step states is read here, for the
 * frame's controls (`RallyData`, published once per step by `RallyFacts` in `RallyFrame.tsx`, or by
 * the viewer part, `loadNominateViewerPart("rally")`). The count is live (it must include the vote
 * just cast); catalysts and custom cards are the pair's; after a pledge or boost, the money claims
 * come from the confirmed row. `own` (comment, `?ref=` code, voter number) is the fan's signature;
 * `backer` is the signed-in fan (the viewer part's): the money cards need the row to be theirs.
 */

/**
 * The step's variant, keyed on whether the money EXISTS, not on the entry. Signed out there is no
 * money (`pledge` / `boost` null), which is also the copy a signed-out render states.
 */
export function rallyVariant(kind: FlowEntry["kind"], pledge: unknown, boost: unknown): RallyVariant {
  if (kind === "rally") return "share";
  if (kind === "pledge") return pledge ? "after-pledge" : "share";
  if (kind === "boost") return boost ? "after-boost" : "share";
  return (kind === "voted" || kind === "nominate" || kind === "quick") && pledge ? "after-pledge" : "after-vote";
}

/**
 * Who answers the step's data: the URL alone (`none`: a `?sig=` vote and no money in the URL), the
 * viewer part over the signed-out data (`swap`), or the viewer part over a send to Shape (`goto`:
 * "you have voted" is never shown unearned, so no vote on record sends the fan to write one).
 */
export function rallyViewerMode({ state, entry }: PairModel, own: OwnSignature | null): "none" | "swap" | "goto" {
  if (own && !state.pledgeId && !state.boostId) return "none";
  if (!own && claimsAVote(entry.kind)) return "goto";
  return "swap";
}

/** Whether the step's copy (title, lead) can differ for a signed-in fan: only their own money in the URL changes it. */
export function rallyCopyFollowsViewer(model: PairModel, own: OwnSignature | null): boolean {
  const mode = rallyViewerMode(model, own);
  return mode === "goto" || (mode === "swap" && Boolean(model.state.pledgeId || model.state.boostId));
}

/**
 * Whether the amount choice's line is held before the data: only the fan's own money in the URL
 * (`pl` / `bo`) brings it (a standing pledge, known only from the viewer part, still arrives late).
 */
export function rallyAmountHeld({ state }: PairModel): boolean {
  return Boolean(state.pledgeId || state.boostId);
}

/** The signed-out copy (no money is anyone's until the viewer part says so): what the frame's text holes render. */
export function rallySignedOutCopy(model: PairModel) {
  return rallyCopyFor(rallyVariant(model.entry.kind, null, null), null, null);
}

export async function rallyData(model: PairModel, own: OwnSignature | null, backer: string | null, viewer: PageViewerIdentity | null = null): Promise<RallyData> {
  const { state, entry, speaker, show } = model;
  const [status, catalysts, customCards, pledge, boost, standingPledge] = await Promise.all([
    loadPairStatus(speaker, show),
    loadCatalysts(speaker, show),
    loadCustomCards(speaker, show),
    state.pledgeId ? loadConfirmedPledge(state.pledgeId, show, speaker, backer) : null,
    state.boostId ? loadPaidBoost(state.boostId, show, speaker, backer) : null,
    // A deck opened from the page carries no pledge id. The viewer's own standing
    // pledge still earns its cards; it never changes the copy, which stays keyed
    // on money that moved in THIS flow (`pledge`).
    state.pledgeId ? null : loadViewerPledge(backer, show, speaker),
  ]);
  const cardPledge = pledge ?? standingPledge;
  const kind = entry.kind;
  const rail = railFor(entry);
  const hasBackingComment = rail.includes("backingComment");
  const moneyMoved = Boolean(pledge || boost);
  const variant = rallyVariant(kind, pledge, boost);
  const money = (row: typeof pledge) => (row ? { amountCents: row.amountCents, organizationName: row.organizationName, organizationLogoUrl: row.organizationLogoUrl } : null);
  // Only a vote cast by this flow's journey (or a clicked ordinal) earns the Voter #N card.
  const voterNumber =
    kind === "rally"
      ? state.card === "voter" ? own?.signatureNumber ?? null : null
      : kind === "nominate" || kind === "quick"
        ? own?.signatureNumber ?? null
        : null;
  const pledgedHere = Boolean(pledge) && (kind === "pledge" || kind === "voted" || kind === "nominate" || kind === "quick");
  const deferLabel =
    pledgedHere || (kind === "boost" && boost)
      ? PLEDGE_TAKEOVER_COPY.rallyExit
      : kind === "nominate" || kind === "quick" || kind === "voice"
        ? "Share later"
        : "Done";
  // Back goes to Shape: the post-pledge one when money moved on a journey (C1).
  const backStep = hasBackingComment || (moneyMoved && rail.includes("comment")) ? "backingComment" : "comment";
  return {
    speaker,
    show,
    // Read after the vote was written, so the count already holds it (the card states `votes`).
    payoff: payoffFromStatus(speaker, show, status),
    variant,
    copy: rallyCopyFor(variant, pledge, boost),
    pledge: money(pledge),
    standingPledge: money(standingPledge),
    boost: boost ? { amountCents: boost.amountCents } : null,
    backerName: cardPledge?.backerName ?? boost?.backerName ?? null,
    backerImageUrl: cardPledge?.backerImageUrl ?? null,
    voterNumber,
    // A returning pledger lands on their own pledge card (the reason they came back to share).
    initialCardId: kind === "rally" && state.card === "voter" ? "voter" : boost ? "boost" : cardPledge ? "pledge" : null,
    inviteCode: own?.inviteCode ?? null,
    catalysts,
    // The + streams in for a viewer allowed to add catalysts (signed in: the viewer part only).
    addCatalyst: viewer && show.id && !isWebSpeaker(speaker) ? <AddCatalystGate viewer={viewer} podcastId={show.id} /> : null,
    customCards,
    comment: own?.comment ?? null,
    deferLabel,
    // No way back into a payment form for money that has already moved (A8).
    backHref: kind === "rally" || (moneyMoved && !hasBackingComment && !rail.includes("comment")) ? null : flowHref({ ...state, step: backStep, door: false }),
    // A takeover or share-only entry hands back to the caller when there is one; the journey ends on the next-up deck.
    doneHref:
      state.back && (kind === "rally" || kind === "pledge" || kind === "boost" || kind === "voted") ? exitHref(state, state.back) : flowHref({ ...state, step: "done", door: false }),
  };
}
