import { VoicesSection, type VoicesSubject } from "@/app/_shared/sections/voices";
import { HIGHLIGHTS_PAGE_SIZE } from "../../_lib/loaders/bundles";
import { sectionTarget } from "../../_lib/requestModel";
import { loadHighlightsBody } from "../../_lib/sectionActions";
import type { PodcastPageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { dialog } from "../primitives/delegated";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";

/**
 * "Community Highlights" — this page's binding of the shared embedded-media
 * section (`app/_shared/sections/voices`, a server copy of the
 * `CommunityHighlightsV2` this page mounts): the podcast's `show_on_podcast`
 * rows, this page's frame, headings, page size and swap action. Like the
 * original, a podcast with nothing approved renders nothing (no empty state for
 * visitors; the admin empty state is the Admin Hub's). "Submit Highlight"
 * opens the shared submit dialog (`_shared/islands/dialogs/SubmitHighlightDialog`).
 *
 * Content tier: the default tab and page from the page's sections statement (`model.data.highlights`);
 * `?voices_*` is applied by the section's `SwapRegion` on hydration.
 */

export { HIGHLIGHTS_PAGE_SIZE };

export function highlightsSubject(model: PodcastPageModel): VoicesSubject {
  return { surface: "podcast", podcastId: model.podcast.id, profileId: null, pair: null };
}

/** Anything approved to show, from the first page the section renders. */
export async function highlightsHaveContent(model: PodcastPageModel): Promise<boolean> {
  const { media, links } = await model.data.highlights();
  return media.rows.length > 0 || links.rows.length > 0;
}

export async function HighlightsSection({ model }: SectionProps) {
  const data = await model.data.highlights();
  // Nothing approved: no section (no empty state for visitors).
  if (data.media.rows.length === 0 && data.links.rows.length === 0) return null;
  return (
    <VoicesSection
      subject={highlightsSubject(model)}
      url={model}
      sectionId="voices"
      // The registry's wrapper already carries id="voices"; the shell keeps the
      // Pages route's own DOM id, so `#highlights` links land natively too.
      anchorId="highlights"
      title={model.titleFor("voices")}
      subtitle={model.subtitleFor("voices")}
      submitAttrs={dialog("submit-highlight", { podcastId: model.podcast.id, podcastName: model.podcast.name })}
      pageSize={HIGHLIGHTS_PAGE_SIZE}
      collapsible
      frameClassName={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
      action={loadHighlightsBody.bind(null, sectionTarget(model))}
      logPage="podcast"
      cached
      data={data}
    />
  );
}
