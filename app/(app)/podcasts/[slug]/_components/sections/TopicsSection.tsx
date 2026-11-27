import { ShapeSection, type ShapeRow, type ShapeSectionBodyProps } from "@/app/_shared/sections/shape";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { sectionTarget } from "../../_lib/requestModel";
import { loadTopicsBody } from "../../_lib/sectionActions";
import type { PodcastPageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { dialog } from "../primitives/delegated";

/**
 * "Topics & Questions" — this page's binding of the shared section (`app/_shared/sections/shape`):
 * the SHOW as the subject (no nominee, so rows name their speaker), this page's frame and titles,
 * and its row wiring — a row's share opens the page's share dialog (`onShareTopic`), and an
 * upvote carries that context for the share-after-upvote sheet.
 *
 * Content tier: the page renders the default state from the sections statement with no viewer; the
 * section's `SwapRegion` applies `?shape_*` and, for a signed-in fan, their own upvotes on
 * hydration (through `loadTopicsBody`, which reads the viewer). A show with no topics asks
 * ops-runner to seed them per request (`SideEffectsRegion`).
 */

/** The page's share dialog context for a row (`handleShare`'s topic case). */
const topicShareContext = (item: ShapeRow) =>
  JSON.stringify({
    type: "topic",
    text: item.title,
    topicType: item._type === "question" ? "question" : "statement",
    upvotes: item.votes_count || 0,
    submitter: item.creator?.first_name || "A supporter",
  });

/** Everything but the state — identical on the page and in the swap action. */
export function topicsBodyProps(model: PodcastPageModel, viewerProfileId: string | null): Omit<ShapeSectionBodyProps, "tab" | "count" | "sort"> {
  const { podcast } = model;
  return {
    subject: { podcastId: podcast.id, podcastSlug: podcast.slug, speakerProfileId: null, speakerXHandle: null },
    viewer: { viewerProfileId },
    rowOptions: {
      shareAttrs: (item) => dialog("share", { context: topicShareContext(item) }),
      upvoteExtra: (item) => ({ shareContext: topicShareContext(item) }),
    },
  };
}

export async function TopicsSection({ model }: SectionProps) {
  const { rows, totals, speakerNames } = await model.data.topics();
  return (
    <ShapeSection
      {...topicsBodyProps(model, null)}
      cached
      // The default state, from the page's sections statement; another state is the swap's.
      data={{ rows, totals }}
      speakerNames={speakerNames}
      url={model}
      title={model.titleFor("shape")}
      subtitle={model.subtitleFor("shape")}
      suggestAttrs={dialog("suggest-topic")}
      frameClassName={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
      action={loadTopicsBody.bind(null, sectionTarget(model))}
    />
  );
}
