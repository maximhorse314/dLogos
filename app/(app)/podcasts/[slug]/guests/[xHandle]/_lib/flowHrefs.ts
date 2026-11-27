import { nominateFlowHref, type EntryKind } from "@/app/(standalone)/nominate/_lib/state";
import { FLOW_KINDS, type FlowKind } from "@/app/_shared/lib/flow";

const ENTRY_FOR: Record<FlowKind, EntryKind> = {
  quick: "quick",
  pledge: "pledge",
  boost: "boost",
  rally: "rally",
  "next-step": "rally",
  voice: "voice",
  record: "voice",
  write: "voice",
  voted: "voted",
  "voter-rally": "rally",
};

type FlowHrefInput = {
  podcastSlug: string | null;
  guestSlug: string | null;
  returnTo: string;
};

/** The kinds whose step follows the pair's pledge offer: the vote, and the vote already cast (C1). */
export type OfferKind = "quick" | "voted";

/**
 * One control's link into the App Router nominate flow (`/nominate`), built on the server by the
 * flow's own `nominateFlowHref` — the one way into it — with the entries the Pages route hands
 * `NominateModal`. `returnTo` is this page, so the flow's Close and final exits come back here.
 * The vote kinds (`OfferKind`) take the page's `pledgeReady` as the pair's pledge offer, so they
 * link the step the flow opens (Pledge or Shape) and the flow's door never redirects; every other
 * kind opens on its own step whatever the offer, so a section without `pledgeReady` can link it.
 */
export function flowHrefOf(input: FlowHrefInput, kind: Exclude<FlowKind, OfferKind>): string;
export function flowHrefOf(input: FlowHrefInput & { pledgeReady: boolean }, kind: FlowKind): string;
export function flowHrefOf(input: FlowHrefInput & { pledgeReady?: boolean }, kind: FlowKind): string {
  return nominateFlowHref({
    entry: ENTRY_FOR[kind],
    podcast: input.podcastSlug,
    guest: input.guestSlug,
    pledge: kind === "voted" && Boolean(input.pledgeReady),
    pledgeOffer: kind === "quick" || kind === "voted" ? Boolean(input.pledgeReady) : undefined,
    voterCard: kind === "voter-rally",
    record: kind === "record",
    returnTo: input.returnTo,
  });
}

/** Every control's link (`flowHrefOf`), built server-side so the flow's URL code never ships in this page's bundle. */
export function buildFlowHrefs(opts: FlowHrefInput & { pledgeReady: boolean }): Record<FlowKind, string> {
  return Object.fromEntries(FLOW_KINDS.map((kind) => [kind, flowHrefOf(opts, kind)])) as Record<FlowKind, string>;
}
