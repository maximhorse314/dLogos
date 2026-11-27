import { cache } from "react";
import { holeKey, pageViewerOf, renderHole, stringArg, type HoleRenderers } from "@/app/_shared/lib/viewer/holes";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { ActionHost } from "../_components/islands/ActionHost";
import { hostCtx, ViewerFanBody, ViewerFit, ViewerForcedView, ViewerNavStar, ViewerOwner } from "../_components/regions";
import { SpeakerWelcome } from "../_components/hero/SpeakerWelcome";
import { ViewerHeroStar } from "../_components/hero/SpeakerHero";
import { ViewerFanActions } from "../_components/fan/FanView";
import { ViewerVote } from "../_components/sections/BoardSection";
import { loadProfilePageModel, type ProfilePageModel, type ProfileView } from "./pageModel";
import { loadProfileViewer } from "./loaders/page";
import { normalizeSlug } from "./loaders";
import { liveData } from "./liveModel";

/** The view this request shows (`model`, after a `?v=`) and the profile's default one (`base`). */
export type ProfileViewerModels = { model: ProfilePageModel; base: ProfilePageModel };

/**
 * THE PROFILE PAGE'S VIEWER SLOTS, by kind (docs/playbooks/page.md §6a): what a viewer hole renders
 * for the signed-in viewer (`model.viewer`), on the server, in the page's own response. A renderer
 * that returns null keeps the slot's visitor default.
 */
export const PROFILE_VIEWER_HOLES: HoleRenderers<ProfileViewerModels> = {
  "action-host": ({ base }) => (
    <ActionHost ctx={{ ...hostCtx(base), isSignedIn: true, isOwner: base.viewer?.profileId === base.profile.id }} />
  ),
  "nav-star": ({ model }) => ViewerNavStar({ model }),
  "hero-star": ({ model }) => ViewerHeroStar({ model }),
  "fan-actions": ({ model }) => ViewerFanActions({ model }),
  welcome: ({ model }) => (model.view === "speaker" ? SpeakerWelcome({ model }) : null),
  owner: ({ model, base }) => ViewerOwner({ model, base }),
  "fan-body": ({ model }) => ViewerFanBody({ model }),
  forced: ({ model, base }) => ViewerForcedView({ model, base }),
  /** The page's per-viewer skeleton fit (a `<style>`): the fan view's owner's parts. */
  fit: ({ model }) => ViewerFit({ model }),
  /** `vote:<podcast id>`, `podcastSlug`: a board row's Vote / Shape / Rally. */
  vote: ({ model }, hole) => ViewerVote({ model, podcastId: holeKey(hole), podcastSlug: stringArg(hole, "podcastSlug") }),
};

/** One pair of models per request and viewer, so every hole shares its reads. */
const viewerModels = cache(
  async (
    slug: string,
    view: ProfileView | null,
    profileId: string,
    email: string,
    favoritesPromptDismissed: boolean,
  ): Promise<ProfileViewerModels | null> => {
    const [base, model] = await Promise.all([loadProfilePageModel(slug), loadProfilePageModel(slug, view)]);
    if (!base || !model) return null;
    const viewer = { profileId, email, favoritesPromptDismissed };
    const models = { base: { ...base, viewer }, model: { ...model, viewer } };
    startEngagedReads(models.model);
    return models;
  },
);

/**
 * The board rows' Shape / Rally states (`ViewerVote`), started once the viewer's statement answers rather
 * than when a row's hole renders: the board is in the second wave, so a read started from its rows would
 * be a third. The same `cache()`d read `ViewerVote` asks for (`liveData(model).engaged`, the voted ids
 * sorted), only where the board shows and the viewer voted on one of its shows.
 */
function startEngagedReads(model: ProfilePageModel): void {
  if (model.view !== "speaker" || !model.visible("nominations")) return;
  const live = liveData(model);
  void live
    .voted()
    .then((voted) => (voted.length ? live.engaged(voted.slice().sort().join(",")) : null))
    .catch(() => {});
}

/**
 * The page's viewer holes for a profile (`ViewerHoles`, in the page and its section actions):
 * the decoded slug and the view the request shows (a `?v=`, or a section action's bound view).
 */
export function profileViewerHoles(route: Promise<{ slug: string; view: ProfileView | null }>): PageHoleRenderer {
  return async (hole, viewer) => {
    const me = pageViewerOf(viewer);
    if (!me) return null;
    const { slug, view } = await route;
    // The viewer's statement starts now, beside the page's wave, before any hole awaits the gate.
    void loadProfileViewer(normalizeSlug(slug), me.profileId, me.email).catch(() => {});
    const models = await viewerModels(slug, view, me.profileId, me.email, viewer.favoritesPromptDismissed);
    return models ? renderHole(PROFILE_VIEWER_HOLES, models, hole) : null;
  };
}
