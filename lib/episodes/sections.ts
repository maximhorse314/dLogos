/**
 * THE EPISODE PAGE'S SECTION REGISTRY — every fact about a section of
 * `/podcasts/[slug]/episodes/[episodeSlug]`, in page order.
 *
 * Episodes have no `page_config`, so there is no stored layout to merge: order
 * is fixed, and a section shows when it has something to show. `id` is the DOM
 * id, the `#anchor`, `data-section-ref-key` and the nav pill's target, exactly
 * the ids the Pages route renders. `nav` is the pill label (absent: no pill).
 * `needsTranscript` sections exist only for an episode whose transcript is
 * ready; every other section decides for itself whether it renders (an empty
 * one leaves an empty anchor and `PageEffects` hides its pill).
 *
 * The App Router page reads this; the Pages route keeps its inline list.
 */

export type EpisodeSectionId =
  | "overview"
  | "takeaways"
  | "fact-check"
  | "chapters"
  | "transcript"
  | "ask"
  | "reviews"
  | "discussion"
  | "follow-ups"
  | "more-episodes";

export interface EpisodeSectionEntry {
  id: EpisodeSectionId;
  nav?: string;
  needsTranscript?: boolean;
  /** Pinned above the section column (the hero), not rendered by the column. */
  pinned?: boolean;
}

export const EPISODE_SECTION_REGISTRY: readonly EpisodeSectionEntry[] = [
  { id: "overview", nav: "Overview", pinned: true },
  { id: "takeaways", nav: "Takeaways" },
  { id: "fact-check", nav: "Fact check" },
  { id: "chapters", nav: "Chapters" },
  { id: "transcript", nav: "Transcript", needsTranscript: true },
  { id: "ask", nav: "Ask", needsTranscript: true },
  { id: "reviews", nav: "Reviews" },
  { id: "discussion", nav: "Discussion" },
  { id: "follow-ups" },
  { id: "more-episodes" },
];

/** The sections this episode can render, in order. */
export function resolveEpisodeSections({ hasTranscript }: { hasTranscript: boolean }): EpisodeSectionEntry[] {
  return EPISODE_SECTION_REGISTRY.filter((s) => hasTranscript || !s.needsTranscript);
}
