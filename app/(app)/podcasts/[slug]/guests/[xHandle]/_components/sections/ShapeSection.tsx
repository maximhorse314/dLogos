import { ShapeSection as SharedShapeSection, type ShapeSectionBodyProps, type ShapeSubject } from "@/app/_shared/sections/shape";
import type { SectionProps } from "../../_lib/sectionTypes";
import type { NominationEntityModel } from "../../_lib/pageModel";
import { swapTarget, type SwapTarget, type SwapView } from "../../_lib/swapView";
import { loadShapeBody } from "../../_lib/sectionActions";
import { dialog, share } from "../primitives/delegated";
import { loadNominationShape } from "../../_lib/loaders/sectionPages";

/**
 * "Shape What Gets Discussed" — this page's binding of the shared section
 * (`app/_shared/sections/shape`): the PAIR as the subject (the show + the nominee's profile id,
 * the handle only as a legacy fallback), this page's frame and titles, and its row wiring — a
 * row's share is a direct link copy (the original's `ShareTopicModal` copy). "Suggest a topic or
 * question" opens the page's suggest dialog.
 *
 * Content tier: the page renders the default state from cached rows with no viewer; the
 * section's `SwapRegion` applies `?shape_*` and, for a signed-in fan, their own upvotes on
 * hydration (through `loadShapeBody`, which reads the viewer).
 */

const FRAME = "scroll-mt-24 pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10";

/** Everything but the state — identical on the page and in the swap action. */
export function shapeBodyProps(model: NominationEntityModel, viewerProfileId: string | null): Omit<ShapeSectionBodyProps, "tab" | "count" | "sort"> {
  const { core } = model;
  return shapePropsOf(
    {
      podcastId: core.podcast.id,
      podcastSlug: core.podcast.slug ?? "",
      speakerProfileId: core.resolvedNominee.id ?? null,
      speakerXHandle: model.xHandle ?? null,
      pair: { podcastSlug: model.routeParams.slug, nomineeSlug: model.routeParams.xHandle },
    },
    model.shareUrl,
    viewerProfileId,
  );
}

/** The pair as the section's subject, from a swap's bound target (the page's ids, its slug, the handle without "@"). */
export function shapeSubjectOf(target: SwapTarget): ShapeSubject {
  return { podcastId: target.podcastId, podcastSlug: target.podcastSlug, speakerProfileId: target.nomineeProfileId, speakerXHandle: target.xHandle?.replace(/^@/, "") || null };
}

/** `shapeBodyProps` in a swap action: the bound target's subject, the view's share URL. */
export function shapeSwapProps(target: SwapTarget, view: SwapView, viewerProfileId: string | null): Omit<ShapeSectionBodyProps, "tab" | "count" | "sort"> {
  return shapePropsOf(shapeSubjectOf(target), view.shareUrl, viewerProfileId);
}

function shapePropsOf(subject: ShapeSubject, shareUrl: string, viewerProfileId: string | null): Omit<ShapeSectionBodyProps, "tab" | "count" | "sort"> {
  return {
    subject,
    viewer: { viewerProfileId },
    rowOptions: {
      shareAttrs: (item) =>
        share(
          "copy_link",
          {
            url: `${shareUrl}?topic=${item.id}`,
            text: item.title,
            title: item.title,
            target: { kind: "content", contentType: item._type, contentId: item.id, title: item.title },
            surface: "shape",
          },
          "Link copied",
        ),
    },
  };
}

export async function ShapeSection({ model }: SectionProps) {
  // Every pair the core resolves has its nominee's profile id (the slug is a profile's); none, no section.
  const target = swapTarget(model);
  if (!target) return null;
  // The default state (the page's URL state is always the default here) comes with the page's other
  // section pages (one statement, `loaders/sectionPages.ts`).
  const data = await loadNominationShape(model.routeParams.slug, model.routeParams.xHandle);
  return (
    <SharedShapeSection
      {...shapeBodyProps(model, null)}
      data={data}
      cached
      url={model}
      title={model.titleFor("shape")}
      subtitle={model.subtitleFor("shape")}
      suggestAttrs={dialog("suggest-topic")}
      frameClassName={FRAME}
      action={loadShapeBody.bind(null, target)}
    />
  );
}
