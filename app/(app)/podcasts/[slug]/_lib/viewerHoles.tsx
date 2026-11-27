import { cache } from "react";
import { holeKey, idListArg, jsonArg, pageViewerOf, renderHole, type HoleRenderers } from "@/app/_shared/lib/viewer/holes";
import { ShapeSectionBody, parseShapeState, startShapeViewerPage } from "@/app/_shared/sections/shape";
import { topicsBodyProps } from "../_components/sections/TopicsSection";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { episodeSavesHole } from "@/app/_shared/sections/episode/viewerHoles";
import { ViewerPodcastStar } from "../_components/SectionNav";
import { PodcastWelcome } from "../_components/PodcastWelcome";
import { ViewerVoted } from "../_components/sections/LeaderboardSection";
import { ViewerSaveHeart } from "../_components/sections/EpisodesSection";
import { ActionHost } from "../_components/islands/ActionHost";
import { hostCtx } from "../_components/regions";
import { loadPodcastPageModel, type PodcastPageModel } from "./pageModel";
import { liveData } from "./liveModel";
import { loadPodcastViewer } from "./loaders/bundles";

/**
 * THE PODCAST PAGE'S VIEWER SLOTS, by kind (docs/playbooks/page.md §6a): what a viewer hole renders
 * for the signed-in viewer (`model.viewer`), on the server, in the page's own response. A renderer
 * that returns null keeps the slot's signed-out default.
 */
export const PODCAST_VIEWER_HOLES: HoleRenderers<PodcastPageModel> = {
  "action-host": (model) => <ActionHost ctx={hostCtx(model, true)} nominateHref={model.nominateHref} />,
  star: (model) => ViewerPodcastStar({ model }),
  welcome: (model) => PodcastWelcome({ model }),
  /** `vote:<nominee profile id>:<m|d>`: Voted on a board row the viewer voted on. */
  vote: (model, hole) => {
    const [profileId, size] = holeKey(hole).split(":");
    return profileId ? ViewerVoted({ model, profileId, mobile: size === "m" }) : null;
  },
  /** `episode-heart:<episode id>`, `ids`: the card list's ids, one read for every card. */
  "episode-heart": (model, hole) => {
    const ids = idListArg(hole, "ids");
    return ids ? ViewerSaveHeart({ model, episodeId: holeKey(hole), ids }) : null;
  },
  /** The Featured Episode's saves, from the viewer's one statement. */
  "episode-saves": (model, hole) =>
    model.viewer
      ? episodeSavesHole(model.viewer.profileId, hole, [model.podcast.slug, "featured"], async () => {
          const saves = await liveData(model).featuredSaves(hole.id.split(":")[1] ?? "");
          return { favorite: saves?.favorite ?? false, watchlist: saves?.watchlist ?? false };
        })
      : null,
  /** Topics & questions with the viewer's own rows and upvotes, in the cached body's `state`. */
  shape: async (model, hole) =>
    ShapeSectionBody({
      ...topicsBodyProps(model, model.viewer?.profileId ?? null),
      ...parseShapeState(jsonArg(hole, "state")),
      // The show's speaker names from the sections statement (in by now: the slot renders inside the section).
      speakerNames: (await model.data.topics().catch(() => null))?.speakerNames,
    }),
};

/** One model per request and viewer, so every hole shares its reads. The viewer's one statement (by the
 *  route's slug) starts before the model waits for the gate. */
const viewerModel = cache(async (slug: string, profileId: string, email: string): Promise<PodcastPageModel | null> => {
  void loadPodcastViewer(slug, profileId, email);
  const model = await loadPodcastPageModel(slug);
  // Topics' viewer hole renders inside the section, after the sections statement: its read starts here
  // instead, once the gate has settled, so it is in the second wave, not a third.
  if (model?.visible("shape")) startShapeViewerPage(topicsBodyProps(model, profileId).subject, profileId);
  return model ? { ...model, viewer: { profileId, email } } : null;
});

/** The page's viewer holes for a show (`ViewerHoles`, in the page and its section actions). */
export function podcastViewerHoles(slug: Promise<string> | string): PageHoleRenderer {
  return async (hole, viewer) => {
    const me = pageViewerOf(viewer);
    const model = me ? await viewerModel(await slug, me.profileId, me.email) : null;
    return model ? renderHole(PODCAST_VIEWER_HOLES, model, hole) : null;
  };
}
