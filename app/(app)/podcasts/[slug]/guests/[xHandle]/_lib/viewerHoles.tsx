import { cache } from "react";
import { jsonArg, renderHole, type HoleRenderers } from "@/app/_shared/lib/viewer/holes";
import { ShapeSectionBody, parseShapeState, startShapeViewerPage } from "@/app/_shared/sections/shape";
import { shapeBodyProps } from "../_components/sections/ShapeSection";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { BannerRegion, HubCardRegion, MobileStickyRegion, VoteCardRegion, WelcomeRegion } from "../_components/regions";
import { ActionHost } from "../_components/islands/ActionHost";
import { ViewerBoostBolt, ViewerFavoriteStar } from "../_components/sections/SectionNav";
import { ViewerHeroShareCarousel } from "../_components/sections/HeroSection";
import { ViewerPrompt } from "../_components/sections/FeaturedVideosSection";
import { seesHiddenNomination, startNominationReads } from "./liveModel";
import { loadNominationViewer, resolveNomineeSlug } from "./loaders";
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";
import type { NominationViewer } from "./types";
import { loadNominationEntityModel, loadNominationPageModel, type NominationEntityModel, type NominationPageModel } from "./pageModel";
import type { LiveRequest } from "./sectionTypes";
import { LiveChampionHub } from "./sectionRegistry";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";

/**
 * What a viewer hole renders from: the page's request with the viewer set, the entity model (`core`
 * alone: the hidden gate and the facts a spot shows), the viewer's own read (`state`, one statement
 * per request), and the page model for the spots that read `flowCtx` (`page()`: the pledging
 * decision's further reads, awaited only there).
 */
export type NominationViewerCtx = {
  live: LiveRequest;
  model: NominationEntityModel;
  state: Promise<NominationViewer | null>;
  page: () => Promise<NominationPageModel | null>;
};

/**
 * THE NOMINATION PAGE'S VIEWER SLOTS, by kind (docs/playbooks/page.md §6a): what a viewer hole
 * renders for the signed-in viewer, on the server, in the page's own response. A renderer that
 * returns null keeps the slot's signed-out default.
 *
 * A hole awaits only its own tier (page.md §2): the viewer-only spots (the click host, the star, the
 * bolt, the hero's `?ref=` links, the video prompt) await the viewer read (`state`) and nothing
 * live. The live regions render whole for the viewer (`live.viewer` set: their vote, invite code,
 * the Hub's state), so they also await the live counts they show (`regions.tsx`).
 */
export const NOMINATION_VIEWER_HOLES: HoleRenderers<NominationViewerCtx> = {
  "action-host": async ({ page, state }) => {
    const [model, viewer] = await Promise.all([page(), state]);
    if (!model) return null;
    const inviteCode = viewer?.signature?.invite_code ?? viewer?.inviteCode ?? null;
    return <ActionHost ctx={{ ...model.flowCtx, inviteCode }} isSignedIn />;
  },
  welcome: ({ live }) => WelcomeRegion(live),
  banner: ({ live }) => BannerRegion(live),
  "vote-card-mobile": ({ live }) => VoteCardRegion({ ...live, variant: "mobile" }),
  "vote-card-rail": ({ live }) => VoteCardRegion({ ...live, variant: "rail" }),
  "mobile-sticky": ({ live }) => MobileStickyRegion(live),
  "hub-card": ({ live }) => HubCardRegion(live),
  // Inside the region's measured box, as the signed-out section is (`NominationSectionList`).
  "champion-hub": async ({ live }) => <div {...skeletonTarget("champion-hub")}>{await LiveChampionHub({ live })}</div>,
  boost: async ({ page, state }) => {
    const model = await page();
    return model ? ViewerBoostBolt({ model, state }) : null;
  },
  star: ({ model, state }) => ViewerFavoriteStar({ model, state }),
  "hero-share": ({ model, state }) => ViewerHeroShareCarousel({ model, state }),
  "video-prompt": ({ state }) => ViewerPrompt({ state }),
  /** Topics & questions with the viewer's own rows and upvotes, in the cached body's `state`. */
  shape: ({ live, model }, hole) =>
    ShapeSectionBody({ ...shapeBodyProps(model, live.viewer?.identity?.profile_id ?? null), ...parseShapeState(jsonArg(hole, "state")) }),
};

/**
 * The viewer model, once per request (`cache()`, keyed by the page's own `params` promise and the
 * session's viewer, the same objects for every hole): the entity model (`core` alone: the hidden gate
 * and the facts a spot renders) and the viewer's own read, side by side. The viewer read (and the live and
 * cached ones) starts here, at the first hole the session answers, never after the model; nothing
 * here awaits the live counts. `null` for a missing pair or a hidden page this viewer may not see.
 */
const loadViewerModel = cache(
  async (params: LiveRequest["params"], viewer: SessionViewer): Promise<Omit<NominationViewerCtx, "live"> | null> => {
    const identity = viewer.identity;
    if (!identity) return null;
    const { slug, xHandle } = await params;
    const nomineeSlug = await resolveNomineeSlug(slug, xHandle);
    if (!nomineeSlug) return null;
    await startNominationReads(slug, xHandle, viewer);
    // The viewer bundle `startNominationReads` started (`cache()`d on the same primitives); a failed read is no viewer state.
    const state = loadNominationViewer(slug, nomineeSlug, identity.profile_id ?? null, identity.email ?? null);
    const result = await loadNominationEntityModel(slug, xHandle);
    if (result.kind !== "ok") return null;
    if (result.model.hidden && !(await seesHiddenNomination(result.model.core.podcast.id, viewer))) return null;
    // The Shape section's viewer hole renders inside the section, after the section pages statement: its
    // read starts here instead, once the entity has settled, so it is in the second wave, not a third.
    if (identity.profile_id && result.model.core.resolvedNominee.id && result.model.visible("shape")) {
      startShapeViewerPage(shapeBodyProps(result.model, identity.profile_id).subject, identity.profile_id);
    }
    const page = async () => {
      const full = await loadNominationPageModel(slug, xHandle);
      return full.kind === "ok" ? full.model : null;
    };
    return { model: result.model, state: result.model.core.ids ? state : Promise.resolve(null), page };
  },
);

/**
 * The page's viewer holes for a request (`ViewerHoles`, in the page and the hidden-page preview).
 * The pair resolves from the route; a hidden page answers only an admin or the show's manager.
 */
export function nominationViewerHoles({ params, searchParams }: Pick<LiveRequest, "params" | "searchParams">): PageHoleRenderer {
  return async (hole, viewer) => {
    const ctx = await loadViewerModel(params, viewer);
    if (!ctx) return null;
    return renderHole(NOMINATION_VIEWER_HOLES, { live: { params, searchParams, viewer }, ...ctx }, hole);
  };
}
