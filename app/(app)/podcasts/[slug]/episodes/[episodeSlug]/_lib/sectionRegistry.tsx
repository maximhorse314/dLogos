import { Suspense, type CSSProperties, type JSX } from "react";
import { resolveEpisodeSections, type EpisodeSectionId } from "@/lib/episodes/sections";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SectionFailed, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { ChaptersSection, FactCheckSection, TakeawaysSection } from "../_components/sections/Breakdown";
import { AskSection, DiscussionSection, ReviewsSection, TranscriptSection } from "../_components/sections/Conversation";
import { FollowUpsSection, MoreEpisodesSection } from "../_components/sections/Onward";
import { SectionFallback } from "../_components/skeletons";
import styles from "../_components/episode.module.css";
import type { EpisodePageModel } from "./pageModel";
import type { SectionProps } from "./sectionTypes";

/**
 * THE SECTION REGISTRY — section id → component, skeleton, and whether it has anything to show.
 * Identity and order live in `EPISODE_SECTION_REGISTRY` (`lib/episodes/sections.ts`); this maps
 * each id of the section column to its server component and wraps it once: the anchor
 * `<section>` (DOM id + `data-section-ref-key`) → an error boundary → a Suspense whose fallback
 * has the section's final size (`_components/skeletons.tsx`, `npm run check:skeletons`).
 *
 * Tiers (docs/playbooks/caching.md §2): every section renders from cached reads (content), so it
 * lands in the saved page; the viewer bits inside (Ask's sign-in state, the signed-in thread, the
 * carousel hearts) are their own holes. A section that is often empty (`hasContent`) is asked
 * inside its own boundary, from the same cached read it renders; an empty one leaves an empty
 * anchor, which the column's CSS drops and `PageEffects` takes out of the nav.
 */
type Entry = {
  Component: (props: SectionProps) => Promise<JSX.Element | null> | JSX.Element | null;
  title: string;
  hasContent?: (model: EpisodePageModel) => Promise<boolean>;
};

type ColumnId = Exclude<EpisodeSectionId, "overview">;

const REGISTRY: Record<ColumnId, Entry> = {
  takeaways: { Component: TakeawaysSection, title: "Key takeaways", hasContent: async (m) => (await m.data.breakdown()).takeaways.length > 0 },
  "fact-check": { Component: FactCheckSection, title: "Fact check", hasContent: async (m) => (await m.data.breakdown()).claims.length > 0 },
  chapters: { Component: ChaptersSection, title: "Chapters", hasContent: async (m) => (await m.data.breakdown()).chapters.length > 0 },
  transcript: { Component: TranscriptSection, title: "Full transcript" },
  ask: { Component: AskSection, title: "Ask the episode" },
  reviews: { Component: ReviewsSection, title: "Ratings & reviews" },
  discussion: { Component: DiscussionSection, title: "Discussion" },
  "follow-ups": { Component: FollowUpsSection, title: "Keep the conversation going", hasContent: async (m) => (await m.data.followUps()).length > 0 },
  "more-episodes": { Component: MoreEpisodesSection, title: "More episodes", hasContent: async (m) => (await m.data.moreEpisodes()).length > 0 },
};

/** The section column's box (the grid's left column; `episode.module.css` sets its rhythm). */
export const COLUMN = `min-w-0 ${styles.column}`;

/**
 * The section column, in the registry's order. It renders every section's boundary at once, awaiting
 * nothing (docs/playbooks/page.md §2, "A list region renders its sections without awaiting them"):
 * each section awaits its own read inside its boundary and renders its body, or nothing when it has
 * nothing to show, which leaves its anchor empty (the column's CSS drops it, `PageEffects` hides its
 * pill). So the breakdown's sections reveal with the content statement and the last two with the
 * onward one, never all with the slowest.
 */
export function EpisodeSectionColumn({ model }: SectionProps) {
  const ids = model.sections.flatMap(({ id }) => (id === "overview" ? [] : [id]));
  return (
    <div className={COLUMN}>
      {ids.map((id) => (
        <section key={id} id={id} data-section-ref-key={id} className="scroll-mt-28">
          <SectionErrorBoundary sectionId={id} fallback={<SectionFailed title={REGISTRY[id].title} />}>
            <Suspense fallback={<SectionFallback id={id} />}>
              <SectionBody id={id} model={model} />
            </Suspense>
          </SectionErrorBoundary>
        </section>
      ))}
    </div>
  );
}

/** One section's body: nothing when it has nothing to show (asked from the read it renders), else the section. */
async function SectionBody({ id, model }: { id: ColumnId; model: EpisodePageModel }) {
  const { Component, hasContent } = REGISTRY[id];
  if (hasContent && !(await hasContent(model))) return null;
  return (
    // flow-root: the section's trailing margin is measured inside it, as its skeleton is.
    <div className="flow-root" {...skeletonTarget(id)}>
      <Component model={model} />
    </div>
  );
}

/** Every section a rich episode renders (transcript ready, a breakdown, follow-ups, more
 *  episodes), in order: the column's fallback while the page model is unknown. */
const RICH_SECTIONS = resolveEpisodeSections({ hasTranscript: true }).flatMap(({ id }) => (id === "overview" ? [] : [id]));

/** The column's fallback, generated from the registry: each section as its own skeleton, so the
 *  column's skeleton and each section's are the same boxes. The episode's skeleton fit
 *  (`skeletonFit.ts`) hides the sections it does not render (`--sk-d-<id>`), gives the first one
 *  shown the column's lead spacing (`--sk-l-<id>`: no top rule, a tighter top) and sizes each, so a
 *  saved page's first paint has the episode's own column (docs/playbooks/page.md §5). */
export function EpisodeSectionColumnSkeleton() {
  return (
    <div className={COLUMN}>
      {RICH_SECTIONS.map((id, i) => (
        <section key={id} style={leadStyle(id, i === 0)}>
          <SectionFallback id={id} />
        </section>
      ))}
    </div>
  );
}

/** A skeleton section's place in the column: shown or not, and the lead's spacing when it is first. */
function leadStyle(id: string, first: boolean): CSSProperties {
  const lead = `var(--sk-l-${id},${first ? 1 : 0})`;
  return {
    display: `var(--sk-d-${id},block)`,
    paddingTop: `calc(3rem - ${lead} * 2.5rem)`,
    borderTopWidth: `calc((1 - ${lead}) * 1px)`,
  };
}
