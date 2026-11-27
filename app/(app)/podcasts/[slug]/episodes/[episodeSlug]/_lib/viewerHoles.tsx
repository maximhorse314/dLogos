import { cache } from "react";
import { holeKey, pageViewerOf, renderHole, type HoleRenderers } from "@/app/_shared/lib/viewer/holes";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { episodeSavesHole } from "@/app/_shared/sections/episode/viewerHoles";
import { ViewerEpisodeStar } from "../_components/regions";
import { ViewerRateForm } from "../_components/Rail";
import { ViewerAsk, ViewerDiscussion } from "../_components/sections/Conversation";
import { ViewerCardHeart } from "../_components/sections/Onward";
import { startViewerReads } from "./firstWave";
import { liveData } from "./liveModel";
import { loadEpisodePageModel, type EpisodePageModel } from "./pageModel";

/**
 * THE EPISODE PAGE'S VIEWER SLOTS, by kind (docs/playbooks/page.md §6a): what a viewer hole renders
 * for the signed-in viewer (`model.viewer`), on the server, in the page's own response. Every one reads
 * the viewer's one statement (`liveData(model)`, `getEpisodeViewer`), started at the first hole the
 * session answers, beside the gate: the click host's (`action-host`, the only slot outside the gated
 * regions), so it lands in the request's first wave. A renderer that returns null keeps the slot's
 * signed-out default.
 */
export const EPISODE_VIEWER_HOLES: HoleRenderers<EpisodePageModel> = {
  /** The visitor's click host stays (it needs no viewer); the slot only starts the viewer's statement. */
  "action-host": () => null,
  star: (model) => ViewerEpisodeStar({ model }),
  "episode-saves": (model, hole) =>
    model.viewer ? episodeSavesHole(model.viewer.profileId, hole, [model.route.slug, model.route.episodeSlug], () => liveData(model).viewer()) : null,
  rate: (model) => ViewerRateForm({ model }),
  ask: (model) => ViewerAsk({ model }),
  discussion: (model) => ViewerDiscussion({ model }),
  /** `heart:<episode id>`, on a "More from" card. */
  heart: (model, hole) => ViewerCardHeart({ model, episodeId: holeKey(hole) }),
};

/** One model per request and viewer, so every hole shares its reads. */
const viewerModel = cache(async (slug: string, episodeSlug: string, profileId: string, email: string): Promise<EpisodePageModel | null> => {
  // The viewer's statement starts now, beside the gate, never after it.
  startViewerReads(slug, episodeSlug, profileId);
  const model = await loadEpisodePageModel(slug, episodeSlug);
  return model ? { ...model, viewer: { profileId, email } } : null;
});

/** The page's viewer holes for an episode (`ViewerHoles` in `page.tsx`); the slugs decoded. */
export function episodeViewerHoles(route: Promise<{ slug: string; episodeSlug: string }>): PageHoleRenderer {
  return async (hole, viewer) => {
    const me = pageViewerOf(viewer);
    if (!me) return null;
    const { slug, episodeSlug } = await route;
    const model = await viewerModel(slug, episodeSlug, me.profileId, me.email);
    return model ? renderHole(EPISODE_VIEWER_HOLES, model, hole) : null;
  };
}
