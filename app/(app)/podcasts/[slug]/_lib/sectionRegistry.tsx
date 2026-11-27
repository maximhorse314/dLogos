import { Suspense, type JSX } from "react";
import { PODCAST_SECTION_REGISTRY, resolvePodcastSections, type PodcastSectionCanonicalId } from "@/lib/podcast/sections";
import type { SectionId } from "@/interfaces/podcast";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { Bone, SectionFailed, SectionSkeleton, skeletonId, skeletonTarget, type SectionSkeletonBody } from "@/app/_shared/primitives/SectionSkeleton";
import { SECTION_CONTAINER, SectionFrame } from "@/app/_shared/primitives/SectionFrame";
import { HighlightsSection, highlightsHaveContent } from "../_components/sections/HighlightsSection";
import { LeaderboardSection } from "../_components/sections/LeaderboardSection";
import { FeaturedFansSection } from "../_components/sections/FeaturedFansSection";
import { ShareSection } from "../_components/sections/ShareSection";
import { EpisodesSection } from "../_components/sections/EpisodesSection";
import { FeaturedEpisodes } from "../_components/sections/FeaturedEpisodes";
import { TopicsSection } from "../_components/sections/TopicsSection";
import { KaironSection, SpinSection, SwipeSection } from "../_components/sections/PlaySections";
import { EpisodesBodySkeleton, LeaderboardBodySkeleton, SimilarPodsSkeleton, SpotlightBodySkeleton } from "../_components/skeletons";
import type { PodcastPageModel } from "./pageModel";
import { fitSlotStyle } from "@/app/_shared/lib/skeletonFit";
import type { FitSectionId } from "./skeletonFit";
import type { SectionProps } from "./sectionTypes";

/**
 * THE SECTION REGISTRY — canonical section id → component, skeleton, tier.
 *
 * Identity (config key, nav label, URL params, aliases) lives in `PODCAST_SECTION_REGISTRY`
 * (`lib/podcast/sections.ts`); this file maps each id to its server component. Order and
 * visibility come from `model.sections` (the admin's `page_config`, deduped first-wins), and each
 * entry is wrapped once, here, in its anchor `<section>` + an error boundary + a Suspense
 * boundary whose fallback has the section's final size (`data-skeleton`, the region
 * `data-skeleton-target`, `npm run check:skeletons`).
 *
 * Tiers (docs/playbooks/caching.md §2): every section renders from cached reads, so it lands in
 * the saved page, except Kairon (the live band: a hole that reads the activity per request); the
 * viewer bits inside a section (Vote / Voted, hearts, the featured episode's saves) are their own
 * small holes. The list renders every section's boundary at once and awaits none of them
 * (docs/playbooks/page.md §2): a section with nothing to show renders nothing inside its boundary
 * (its `<section>` then has no element child, so `PageEffects` hides its pill), and the skeleton fit
 * hides its skeleton on a saved page (`isEmpty`, from the same cached read it renders).
 */
type Entry = {
  Component: (props: SectionProps) => Promise<JSX.Element | null> | JSX.Element | null;
  /** The streaming fallback: a framed section skeleton of this body, or a play module's bone. */
  skeleton: SectionSkeletonBody | { bone: string; padding: string };
  /** The body's measured height at 390 px and from 640 px (JRE), so the skeleton has the
   *  section's final size; its shapes fill it (bones to the edge, never blank space). */
  size?: string;
  /** For the failure message. */
  title: string;
  /** A failure renders nothing, as the original's play modules do when their read fails. */
  failQuietly?: true;
  /** Whether a usually-empty section has nothing to render, from the cached read it renders (the skeleton fit's). */
  isEmpty?: (model: PodcastPageModel) => Promise<boolean>;
};

const REGISTRY: Partial<Record<PodcastSectionCanonicalId, Entry>> = {
  // The play modules. Kairon is shown when the show has nominations (its band then has votes to
  // tell); Spin and Swipe are client islands that paint their own frames.
  kairon: {
    Component: KaironSection,
    skeleton: { bone: "h-16 sm:h-[66px] rounded-[18px]", padding: "pb-4" },
    title: "Live activity",
    failQuietly: true,
    isEmpty: async (model) => (await model.data.nominations()).total === 0,
  },
  spin: { Component: SpinSection, skeleton: { bone: "h-[589px] sm:h-[336px] rounded-[24px]", padding: "pb-6 sm:pb-8" }, title: "Spin", failQuietly: true },
  swipe: { Component: SwipeSection, skeleton: { bone: "h-[382px] sm:h-[276px] rounded-[24px]", padding: "pb-6 sm:pb-10" }, title: "Swipe", failQuietly: true },
  nominations: {
    Component: LeaderboardSection,
    skeleton: { kind: "node", node: <LeaderboardBodySkeleton /> },
    // The show's own height from its first page (`--sk-nb-m/-d`, the content fit); without it, twelve rows
    // and a phone header a line taller for a long subtitle (`--sk-nom-sub`, the entity fit).
    size: "h-[var(--sk-nb-m,calc(1528px+(var(--sk-nom-sub,1)-1)*23px))] md:h-[var(--sk-nb-d,1420px)]",
    title: "Guest Leaderboard",
  },
  shape: {
    Component: TopicsSection,
    skeleton: { kind: "rows", rows: 10, tabs: 4, avatar: "tall" },
    size: "h-[749px] sm:h-[500px]",
    title: "Topics & Questions",
  },
  voices: {
    Component: HighlightsSection,
    skeleton: { kind: "cards", cards: 4, className: "grid grid-cols-1 gap-6 md:grid-cols-2", cardClassName: "h-[405px]" },
    size: "h-[694px] sm:h-[661px]",
    title: "Community Highlights",
    isEmpty: async (model) => !(await highlightsHaveContent(model)),
  },
  spotlight: {
    Component: FeaturedEpisodes,
    skeleton: { kind: "node", node: <SpotlightBodySkeleton /> },
    // The show's own height (`--sk-sp-m/-d`, the content fit: its episodes' title lines, artwork column and
    // breakdown); without it, one episode with a one-line title, audio and a breakdown.
    size: "h-[var(--sk-sp-m,1097px)] md:h-[var(--sk-sp-d,575px)]",
    title: "Featured Episode",
    isEmpty: async (model) => (await model.data.featuredEpisodes()).length === 0,
  },
  episodes: {
    Component: EpisodesSection,
    // The node sizes itself from its card rows (`--sk-er-*`) and the rest (`--sk-ex-*`, the content fit).
    skeleton: { kind: "node", node: <EpisodesBodySkeleton /> },
    size: "h-auto",
    title: "Latest Episodes",
    isEmpty: async (model) => (await model.data.episodes()).episodes.length === 0,
  },
  community: {
    Component: FeaturedFansSection,
    skeleton: { kind: "rows", rows: 12, avatar: "round" },
    size: "h-[663px] sm:h-[627px]",
    title: "Featured Fans",
    isEmpty: async (model) => (await model.data.topFans()).length === 0,
  },
  share: {
    Component: ShareSection,
    skeleton: { kind: "cards", cards: 1, className: "grid grid-cols-1", cardClassName: "h-[370px] sm:h-[207px] md:w-1/2" },
    size: "h-[370px] sm:h-[207px]",
    title: "Share this podcast",
  },
};

/** One section's fallback: a framed skeleton of its body, or a play module's bone. In the list's
 *  fallback, `style` places it as the show's layout says (`fitSlotStyle`). */
function SectionFallback({ id, entry, style }: { id: PodcastSectionCanonicalId; entry: Entry; style?: React.CSSProperties }) {
  if ("bone" in entry.skeleton) {
    return (
      <div {...skeletonId(id)} className={`${SECTION_CONTAINER} ${entry.skeleton.padding}`} style={style} aria-hidden="true">
        <Bone className={entry.skeleton.bone} />
      </div>
    );
  }
  return (
    <div {...skeletonId(id)} style={style} aria-hidden="true">
      <SectionFrame>
        <SectionSkeleton body={entry.skeleton} framed={false} bodyClassName={entry.size} />
      </SectionFrame>
    </div>
  );
}

/** The model's sections with a component, in its order. */
function listedSections(model: PodcastPageModel) {
  return model.sections.flatMap(({ entry: { id } }) => {
    const entry = REGISTRY[id];
    return entry ? [{ id, entry }] : [];
  });
}

/** The ids of the sections the list renders, in its order. */
export const listedSectionIds = (model: PodcastPageModel): PodcastSectionCanonicalId[] => listedSections(model).map(({ id }) => id);

/** The sections that render nothing for want of data (the skeleton fit's content half): each asked from the cached read it renders. */
export async function emptySections(model: PodcastPageModel): Promise<PodcastSectionCanonicalId[]> {
  const entries = listedSections(model);
  const empty = await Promise.all(entries.map(({ entry }) => (entry.isEmpty ? entry.isEmpty(model) : false)));
  return entries.filter((_, i) => empty[i]).map(({ id }) => id);
}

/** A section's body inside its boundary: the region's target, or nothing at all when the section has nothing to render. */
async function SectionBody({ id, entry, model }: { id: PodcastSectionCanonicalId; entry: Entry; model: PodcastPageModel }) {
  const body = await entry.Component({ model });
  return body ? <div {...skeletonTarget(id)}>{body}</div> : null;
}

/** Every section of the show's layout as its own boundary, at once: the list awaits none of them. */
export function PodcastSectionList({ model }: SectionProps) {
  return (
    <>
      {listedSections(model).map(({ id, entry }) => (
        <section key={id} id={id} data-section-ref-key={id}>
          <SectionErrorBoundary
            sectionId={id}
            fallback={
              entry.failQuietly ? null : (
                <SectionFrame>
                  <SectionFailed title={entry.title} />
                </SectionFrame>
              )
            }
          >
            <Suspense fallback={<SectionFallback id={id} entry={entry} />}>
              <SectionBody id={id} entry={entry} model={model} />
            </Suspense>
          </SectionErrorBoundary>
        </section>
      ))}
    </>
  );
}

/** The list's fallback while the page model is unknown, generated from the registry: every
 *  section a rich show renders (JRE: the default layout plus Topics, Highlights, the Featured
 *  Episode and Featured Fans, which render when the layout or the data turns them on), in the
 *  default order. A sparser show collapses below the fold when the list streams in; that is
 *  better than a page that grows under the reader (docs/playbooks/page.md §5). */
const DEFAULT_SKELETON_SECTIONS = resolvePodcastSections(undefined, {
  alsoRender: Object.keys(PODCAST_SECTION_REGISTRY) as SectionId[],
}).flatMap(({ entry: { id } }) => {
  const entry = REGISTRY[id];
  return entry ? [{ id, entry }] : [];
});

/** The list skeleton's places, in its default order: every section, then "You Might Also Like". */
export const LIST_SKELETON_IDS: readonly FitSectionId[] = [...DEFAULT_SKELETON_SECTIONS.map(({ id }) => id), "similar"];

/** The section list's fallback: each section as its own skeleton, so the list's skeleton and each
 *  section's are the same boxes, then "You Might Also Like" (JRE has picked pods). The show's
 *  skeleton fit (`skeletonFit.ts`) orders and hides them through CSS variables, so a saved page's
 *  first paint has the show's own sections in its own order. */
export function PodcastSectionListSkeleton() {
  return (
    <div className="flex flex-col">
      {DEFAULT_SKELETON_SECTIONS.map(({ id, entry }, i) => (
        <SectionFallback key={id} id={id} entry={entry} style={fitSlotStyle(id, i)} />
      ))}
      <SimilarPodsSkeleton style={fitSlotStyle("similar", DEFAULT_SKELETON_SECTIONS.length)} />
    </div>
  );
}
