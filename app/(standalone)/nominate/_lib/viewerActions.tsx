"use server";

import type { ReactNode } from "react";
import { z } from "zod";
import { guard } from "@/lib/guard";
import type { PageViewerIdentity } from "@/app/_shared/lib/viewer/holes";
import { claimsAVote, commentVariant, hasWholePair } from "../_components/Steps";
import { ChipVotedCheck } from "../_components/PairChip";
import { ShapeSub } from "../_components/ShapeCopy";
import { PublishShapeViewer } from "../_components/islands/ShapeViewer";
import { PublishPledgeViewer } from "../_components/islands/PledgeForm";
import { GoToStep } from "../_components/islands/GoToStep";
import { PublishStepData } from "../_components/islands/StepData";
import { rallyData } from "../_components/frames/rallyData";
import { BoostViewerKnown } from "../_components/islands/BoostStepIsland";
import { loadOwnSignature } from "./data";
import { loadBackingViewer } from "./backingViewer";
import { loadConfirmedPledge, loadViewerBoosted, loadViewerPledged, type BackingFact } from "./pledgeReads";
import type { PledgeRecapFact } from "../_components/PledgeRecap";
import { queryOf, resolveFlow } from "./flow";
import { flowHref, routeStepOf } from "./state";

export type ViewerPart = "comment" | "pledge" | "boost" | "rally" | "done";

/**
 * THE FLOW'S VIEWER PARTS, loaded in the browser (each step is a static shell; `ViewerSwap`
 * asks only once the hint-gated shell viewer is signed in). `href` is the step's own URL: the
 * route and the query are re-resolved here exactly as the page did, so nothing the browser sends
 * is trusted beyond naming the page. Null keeps the signed-out part.
 *
 * - `fav-*`: the Favorites tab with the fan's account favourites and "Pick your favorites".
 * - `comment`: Shape's line under the title (after a pledge or boost, whether `?pl=` / `?bo=` is
 *   the fan's own confirmed pledge / paid boost on the pair), and for its controls the fan's
 *   existing signature to attach to and prefill from, and their pledge's recap
 *   (`PublishShapeViewer`).
 * - `pledge` / `boost`: the money step for a signed-in fan: their name and address, and whether
 *   their vote on the pair exists (no identity fields, no email code). Each answers only that:
 *   Pledge's `PublishPledgeViewer`, Boost's `BoostViewerKnown` (the "Boosting as" line that hands
 *   the fan to the frame's form); their forms are in the steps' static frames.
 * - `rally` / `done`: the steps that say "you have voted", with the fan's own `?ref=` code and
 *   Voter #N; a fan with no vote on the pair is sent to the step that writes one. Rally's pledge
 *   and boost cards show only for the fan's own `?pl=` / `?bo=`. Rally answers with its data for
 *   the frame's controls (`PublishStepData`, `frames/rallyData.tsx`), not a card.
 *
 * `guard`: the rate limit, the signed-in viewer (the identity cookie; signed out or refused is
 * null) and the part and URL's schema.
 */
const PartInput = z.object({
  part: z.enum(["comment", "pledge", "boost", "rally", "done"]),
  href: z.string().min(1).max(2000),
});

export async function loadNominateViewerPart(part: ViewerPart, href: string): Promise<ReactNode> {
  const guarded = await guard({ part, href }, { schema: PartInput, auth: "viewer", limit: { key: "nominate-viewer-part", max: 120 } }).catch(() => null);
  if (!guarded?.viewer) return null;
  const viewer: PageViewerIdentity = { profileId: guarded.viewer.profile_id, email: guarded.viewer.email };
  const url = new URL(guarded.input.href, "http://flow.local");
  const route = routeStepOf(url.pathname);
  if (!route) return null;
  const resolution = await resolveFlow(route, await queryOf(Object.fromEntries(url.searchParams)));
  if (resolution.kind !== "ok") return null;
  const model = resolution.model;

  if (!hasWholePair(model)) return null;
  if (part === "boost") {
    if (route !== "boost") return null;
    return <BoostViewerKnown viewer={await loadBackingViewer(viewer, model.state.sig, model.show, model.speaker)} />;
  }
  if (part === "pledge") {
    if (route !== part) return null;
    const backing = await loadBackingViewer(viewer, model.state.sig, model.show, model.speaker);
    return <PublishPledgeViewer signal={backing} />;
  }
  // Shape after money says so only for the fan's own `?pl=` / `?bo=` (read with the signature).
  const variant = part === "comment" ? commentVariant(model) : null;
  const moneyRecorded =
    variant === "pledge"
      ? loadViewerPledged(viewer.profileId, model.state.pledgeId, model.show, model.speaker)
      : variant === "boost"
        ? loadViewerBoosted(viewer.profileId, model.state.boostId, model.show, model.speaker)
        : false;
  // The recap under the chip: the same pledge's amount and cause, shown only when it is confirmed.
  const pledgeFact =
    variant === "pledge" && model.state.pledgeId ? loadConfirmedPledge(model.state.pledgeId, model.show, model.speaker, viewer.profileId) : null;
  const own = await loadOwnSignature(model.state.sig, model.show, model.speaker, viewer);
  const toComment = flowHref({ ...model.state, step: "comment", door: false });
  switch (part) {
    case "comment":
      if ((route !== "comment" && route !== "backingComment") || !variant) return null;
      return (
        <>
          <ShapeSub variant={variant} speaker={model.speaker} show={model.show} own={own} moneyRecorded={await moneyRecorded} />
          <PublishShapeViewer data={{ existing: own, pledgeRecap: await recapOf(moneyRecorded, pledgeFact) }} />
        </>
      );
    case "rally":
      if (route !== "rally") return null;
      if (claimsAVote(model.entry.kind) && !own) return <GoToStep href={toComment} />;
      // The step's data only (the frame is static): the fan's own vote, money cards and +.
      return <PublishStepData data={await rallyData(model, own, viewer.profileId, viewer)} />;
    case "done":
      if (route !== "done") return null;
      // Only Done's "Vote recorded" differs: the rest of the step is the same for everyone.
      if (claimsAVote(model.entry.kind) && !own) return <GoToStep href={toComment} />;
      return <ChipVotedCheck />;
    default:
      return null;
  }
}

/** The recap shows a pledge only once it is confirmed (`moneyRecorded`); a failed read shows none. */
async function recapOf(recorded: Promise<boolean> | boolean, fact: Promise<BackingFact | null> | null): Promise<PledgeRecapFact | null> {
  const [confirmed, row] = await Promise.all([recorded, fact]);
  if (!confirmed || !row) return null;
  return { amountCents: row.amountCents, organizationName: row.organizationName, organizationLogoUrl: row.organizationLogoUrl };
}
