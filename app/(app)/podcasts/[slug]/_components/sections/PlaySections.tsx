import { mapPodcastToV3Meta } from "@/lib/podcast/v3Mappers";
import type { V3Activity } from "@/lib/podcast/v3Types";
import { podcastSectionSubtitleOverride } from "@/lib/podcast/sections";
import { subtitleOr } from "@/lib/pageLayout/sectionManifest";
import { podcastSpinCopy, podcastSwipeCopy } from "@/lib/play/playCopy";
import type { ShareContext } from "@/app/_shared/share/shareContext";
import { SECTION_CONTAINER } from "@/app/_shared/primitives/SectionFrame";
import { LiveBand } from "@/app/_shared/sections/play/LiveBand";
import { PageSpin } from "@/app/_shared/sections/play/PageSpin";
import { PageSwipe } from "@/app/_shared/sections/play/PageSwipe";
import { cn } from "@/utils/utils";
import { dialog } from "../primitives/delegated";
import type { SectionProps } from "../../_lib/sectionTypes";
import { liveData } from "../../_lib/liveModel";

/**
 * The show's play modules, each a layout section an admin shows, hides and moves (`V3PodcastPage`'s
 * `activity_chiron`, `spin` and `swipe` cases): Kairon (the show's live band), the show's Spin (the show held,
 * guests spinning) and its Swipe (the board's guests, one at a time). By default Kairon and Spin open the page and
 * the Swipe follows the board. They sit on their own cards, so they carry no divider and only bottom padding:
 * wherever an admin moves them, the section before them supplies the space above.
 */

/** Kairon: the show's own activity on the lit band, a live hole (the activity is read per request).
 *  The model drops it when the band is switched off; a show with no nominations has none to tell. */
export async function KaironSection({ model }: SectionProps) {
  const [board, activities] = await Promise.all([model.data.nominations(), liveData(model).activity()]);
  if (board.total === 0 || activities.length === 0) return null;
  return (
    <div className={cn(SECTION_CONTAINER, "pb-4")}>
      <LiveBand
        activities={activities}
        // The original passes the hero's saved speed or nothing (the band's own 34 px/s).
        speed={model.podcast.page_config?.hero?.activity_feed_speed ?? undefined}
        shareAttrs={(item) => dialog("share", { context: JSON.stringify(activityShareContext(item)) })}
        allActivity={{ attrs: dialog("activity", { podcastId: model.podcast.id, podcastName: model.podcast.name }) }}
      />
    </div>
  );
}

export async function SpinSection({ model }: SectionProps) {
  const { podcast } = model;
  // The pool from the page's sections statement (null: the read failed).
  const { spin } = await model.data.play();
  // The hero's own host line (podcast.host, else the feed's author), so the two never disagree.
  const copy = podcastSpinCopy({ name: podcast.name, host: mapPodcastToV3Meta(podcast).host });
  return (
    <div className={cn(SECTION_CONTAINER, "pb-6 sm:pb-8")}>
      <PageSpin
        scope={{ kind: "podcast", id: podcast.id }}
        pool={spin}
        pinned={{ name: podcast.name, imageUrl: podcast.image_url ?? null }}
        surface="podcast_page"
        title={model.titleFor("spin") ?? copy.title}
        subtitle={subtitleOr(podcastSectionSubtitleOverride(podcast.page_config?.sections, "spin"), copy.subtitle)}
      />
    </div>
  );
}

export async function SwipeSection({ model }: SectionProps) {
  const { podcast } = model;
  const { swipe } = await model.data.play();
  const copy = podcastSwipeCopy(podcast.name);
  return (
    <div className={cn(SECTION_CONTAINER, "pb-6 sm:pb-10")}>
      <PageSwipe
        scope={{ podcastId: podcast.id }}
        data={swipe}
        surface="podcast_page"
        title={model.titleFor("swipe") ?? copy.title}
        subtitle={subtitleOr(podcastSectionSubtitleOverride(podcast.page_config?.sections, "swipe"), copy.subtitle)}
      />
    </div>
  );
}

/** `V3ActivityFeed`'s `activityToShareContext`. */
function activityShareContext(item: V3Activity): ShareContext {
  switch (item.type) {
    case "vote":
      return { type: "nominee", name: item.target || "", xHandle: "", field: "", voteCount: 0, rank: 0 };
    case "topic":
      return { type: "topic", text: item.detail || item.target || "", topicType: "statement", upvotes: 0, submitter: item.actor.name };
    case "question":
      return { type: "topic", text: item.detail || item.target || "", topicType: "question", upvotes: 0, submitter: item.actor.name };
    case "comment":
      return { type: "commentary", text: item.detail || item.target || "", authorName: item.actor.name, upvotes: 0, tags: [] };
    default:
      return { type: "podcast" };
  }
}
