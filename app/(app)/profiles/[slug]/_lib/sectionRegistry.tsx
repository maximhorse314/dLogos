import { Suspense, type CSSProperties, type JSX, type ReactNode } from "react";
import { fitSlotStyle } from "@/app/_shared/lib/skeletonFit";
import { resolveSpeakerSections, type SpeakerSectionCanonicalId } from "@/lib/profile/sections";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SECTION_CONTAINER, SectionFrame } from "@/app/_shared/primitives/SectionFrame";
import { Bone, SectionFailed, SectionSkeleton, skeletonId, skeletonTarget, type SectionSkeletonBody } from "@/app/_shared/primitives/SectionSkeleton";
import { AppearancesSection } from "../_components/sections/AppearancesSection";
import { BoardSection } from "../_components/sections/BoardSection";
import { ActivitySection, FansSection, MediaSection, ShareSection, TopicsSection, mediaHasContent } from "../_components/sections/SpeakerSections";
import { KaironSection, SpinSection, SwipeSection } from "../_components/sections/PlaySections";
import { FindMoreSpeakersSkeleton } from "../_components/skeletons";
import { FanBodySkeleton } from "../_components/fan/FanSkeletons";
import type { ProfilePageModel } from "./pageModel";
import type { SectionProps } from "./sectionTypes";

/**
 * THE SPEAKER VIEW'S SECTION REGISTRY — canonical section id → component, skeleton, tier.
 *
 * Identity (config key, nav label, URL params, aliases) lives in `SPEAKER_SECTION_REGISTRY`
 * (`lib/profile/sections.ts`); this file maps each id to its server component. Order and
 * visibility come from `model.sections` (the admin's `page_config`, through the Pages route's own
 * merge), and each entry is wrapped once, here, in its anchor `<section>` + an error boundary + a
 * Suspense boundary whose fallback has the section's final size (`data-skeleton`, the region
 * `data-skeleton-target`, `npm run check:skeletons`).
 *
 * Tiers (docs/playbooks/caching.md §2): every section renders from cached reads (content tier),
 * so it lands in the saved page; the viewer bits inside one (each board row's Vote / Shape /
 * Rally) are their own small holes. A section that is often empty (`hasContent`) is asked inside
 * its own boundary, from the same cached read it renders, and renders nothing when it has nothing:
 * no section waits for another's read. The fan view has no `page_config`: its sections are fixed in `FanView`.
 */
type Entry = {
  Component: (props: SectionProps) => Promise<JSX.Element | null> | JSX.Element | null;
  /** The streaming fallback: a framed section skeleton of this body, or a play module's bone. */
  skeleton: SectionSkeletonBody | { bone: string; padding: string };
  /** The body's measured height at 390 px and from 640 px (a rich speaker: Saylor), so the
   *  skeleton has the section's final size; its shapes are enough to fill it. */
  size?: string;
  /** For the failure message. */
  title: string;
  /** A failure renders nothing, as the original's play modules do when their read fails. */
  failQuietly?: true;
  /** Whether a usually-empty section has anything, from the cached read it renders. */
  hasContent?: (model: ProfilePageModel) => Promise<boolean>;
};

const REGISTRY: Partial<Record<SpeakerSectionCanonicalId, Entry>> = {
  // The play modules. Kairon shows when the person has activity; Spin and Swipe are client
  // islands that paint their own frames.
  kairon: {
    Component: KaironSection,
    skeleton: { bone: "h-16 sm:h-[66px] rounded-[18px]", padding: "pb-4" },
    title: "Live activity",
    failQuietly: true,
    hasContent: async (model) => (await model.data.speakerActivity()).feed.length > 0,
  },
  spin: { Component: SpinSection, skeleton: { bone: "h-[589px] sm:h-[336px] rounded-[24px]", padding: "pb-6 sm:pb-8" }, title: "Spin", failQuietly: true },
  swipe: {
    Component: SwipeSection,
    // A phone's height follows the title's lines (`--sk-swl` extra lines, 25 px each: `skeletonFit.ts`).
    skeleton: { bone: "h-[calc(357px_+_var(--sk-swl,0)_*_25px)] sm:h-[276px] rounded-[24px]", padding: "pb-6 sm:pb-10" },
    title: "Swipe",
    failQuietly: true,
    // An empty deck renders nothing (a failed read still renders the machine's failed state).
    hasContent: async (model) => {
      const { swipe } = await model.data.play();
      return !swipe || swipe.rooms.length > 0;
    },
  },
  topics: {
    Component: TopicsSection,
    skeleton: { kind: "cards", cards: 2, className: "space-y-3", cardClassName: "h-28" },
    title: "Topics",
    hasContent: async (model) => !!model.xHandle && (await model.data.campaigns()).length > 0,
  },
  nominations: {
    Component: BoardSection,
    skeleton: { kind: "rows", rows: 17, avatar: "square" },
    // The body's height from the skeleton fit's row counts (`skeletonFit.ts`): rows (78 px a card
    // with its gap, 73 px a table row), rows carrying both money badges (+47 / +32 px) or one
    // (+18 / +3 px), the Frontrunners card gone for fewer than three shows, the Show more row, an
    // empty board's shorter line on a phone. Defaults: Saylor's six rows, one with both badges.
    size:
      "h-[calc(456px_+_var(--sk-nr,6)_*_78px_+_var(--sk-nx,1)_*_47px_+_var(--sk-ny,0)_*_18px_+_var(--sk-np,0px)_+_var(--sk-nl,0px)_+_var(--sk-n0,0px))] md:h-[calc(450px_+_var(--sk-nr,6)_*_73px_+_var(--sk-nx,1)_*_32px_+_var(--sk-ny,0)_*_3px_+_var(--sk-np,0px)_+_var(--sk-nl,0px))]",
    title: "Podcasts",
  },
  appearances: {
    Component: AppearancesSection,
    skeleton: { kind: "cards", cards: 4, className: "grid gap-3 sm:grid-cols-2", cardClassName: "h-[108px]" },
    // 108 px cards and 12 px gaps, then the Nominate link: the skeleton fit's count (`--sk-ar`, `--sk-ard`
    // two to a line from 640 px; default three).
    size: "h-[calc(46px_+_var(--sk-ar,3)_*_120px)] sm:h-[calc(46px_+_var(--sk-ard,2)_*_120px)]",
    title: "Recent Appearances",
    hasContent: async (model) => (await model.data.appearances()).length > 0,
  },
  voices: {
    Component: MediaSection,
    skeleton: { kind: "cards", cards: 4, className: "grid grid-cols-1 gap-6 md:grid-cols-2", cardClassName: "h-72" },
    size: "h-[313px] sm:h-[406px]",
    title: "What People Are Saying",
    hasContent: mediaHasContent,
  },
  activity: {
    Component: ActivitySection,
    skeleton: { kind: "cards", cards: 12, className: "grid gap-3 md:grid-cols-2", cardClassName: "h-20" },
    // The cards' heights from their text (`skeletonFit.ts` `activityBox`); defaults: Saylor's twelve.
    size: "h-[var(--sk-am,936px)] sm:h-[var(--sk-ad,385px)]",
    title: "Recent Activity",
  },
  community: {
    Component: FansSection,
    skeleton: { kind: "rows", rows: 11, avatar: "round" },
    // 57 px a fan row, from the skeleton fit's count (`--sk-fr`, default Saylor's ten); the empty
    // state's box when there is none (`--sk-fh`, `--sk-fhd`).
    size: "h-[var(--sk-fh,calc(53px_+_var(--sk-fr,10)_*_57px))] sm:h-[var(--sk-fhd,calc(49px_+_var(--sk-fr,10)_*_57px))]",
    title: "Featured Fans",
  },
  share: {
    Component: ShareSection,
    skeleton: { kind: "cards", cards: 1, className: "grid grid-cols-1", cardClassName: "h-[370px] sm:h-[207px] md:w-1/2" },
    size: "h-[370px] sm:h-[207px]",
    title: "Share this speaker",
  },
};

/** One section's fallback: a framed skeleton of its body, or a play module's bone. `style` places
 *  it in the list skeleton (the skeleton fit's order and visibility). */
function SectionFallback({ id, entry, style }: { id: SpeakerSectionCanonicalId; entry: Entry; style?: CSSProperties }) {
  if ("bone" in entry.skeleton) {
    return (
      // w-full: the list's fallback sits in a flex column, where `mx-auto` alone shrinks it to nothing.
      <div {...skeletonId(id)} className={`${SECTION_CONTAINER} w-full ${entry.skeleton.padding}`} style={style} aria-hidden="true">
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

/** The model's sections with a component, each with whether it has anything to render: every
 *  usually-empty section is asked at once, from the cached reads its body reuses. The list and the
 *  skeleton fit (`skeletonFit.ts`) both read it. */
export async function presentSections(model: ProfilePageModel) {
  const entries = model.sections.flatMap(({ entry: { id } }) => {
    const entry = REGISTRY[id];
    return entry ? [{ id, entry }] : [];
  });
  const present = await Promise.all(entries.map(({ entry }) => (entry.hasContent ? entry.hasContent(model) : true)));
  return entries.map((e, i) => ({ ...e, present: present[i] }));
}

/** The ids of the model's sections that have a component, in its order (the skeleton fit's places). */
export function renderedSectionIds(model: ProfilePageModel): SpeakerSectionCanonicalId[] {
  return model.sections.flatMap(({ entry: { id } }) => (REGISTRY[id] ? [id] : []));
}

/** A usually-empty section, asked inside its own boundary from the read its body renders: the
 *  section, or nothing (its anchor left empty, so PageEffects hides its nav pill). */
async function Present({ id, model, children }: { id: SpeakerSectionCanonicalId; model: ProfilePageModel; children: ReactNode }) {
  return (await REGISTRY[id]!.hasContent!(model)) ? <>{children}</> : null;
}

/**
 * Every section of the layout, at once (docs/playbooks/page.md §2, "A list region renders its sections
 * without awaiting them"): each section awaits its own read inside its own boundary. A usually-empty
 * section (`hasContent`) asks its read inside that boundary, behind its skeleton, which the skeleton fit
 * hides where the profile has none (`--sk-d-<id>`).
 */
export function SpeakerSectionList({ model }: SectionProps) {
  return (
    <>
      {model.sections.map(({ entry: { id } }) => {
        const entry = REGISTRY[id];
        if (!entry) return null;
        const { Component } = entry;
        const body = (
          <div {...skeletonTarget(id)}>
            <Component model={model} />
          </div>
        );
        return (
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
              <Suspense fallback={<SectionFallback id={id} entry={entry} style={entry.hasContent ? maybeEmptyStyle(id) : undefined} />}>
                {entry.hasContent ? (
                  <Present id={id} model={model}>
                    {body}
                  </Present>
                ) : (
                  body
                )}
              </Suspense>
            </SectionErrorBoundary>
          </section>
        );
      })}
    </>
  );
}

/** A usually-empty section's fallback, hidden where the fit says the profile has none (Topics: shown only where it says so). */
const maybeEmptyStyle = (id: SpeakerSectionCanonicalId): CSSProperties => ({ display: `var(--sk-d-${id},${id === "topics" ? "none" : "block"})` });

/** The list skeleton's places: every section of the default layout with a component, in its order.
 *  Topics (legacy campaigns, almost always empty) is hidden unless the skeleton fit shows it. */
const DEFAULT_SKELETON_SECTIONS = resolveSpeakerSections(undefined).flatMap(({ entry: { id } }) => {
  const entry = REGISTRY[id];
  return entry ? [{ id, entry }] : [];
});

export const LIST_SKELETON_IDS: readonly SpeakerSectionCanonicalId[] = DEFAULT_SKELETON_SECTIONS.map(({ id }) => id);

/** Below the hero, before the page model is known: the speaker's sections, each as its own
 *  skeleton (so the list's skeleton and each section's are the same boxes) placed by the skeleton
 *  fit, then "Find more speakers"; or the fan's body when the fit says the profile is a fan. */
export function BodySkeleton() {
  return (
    <>
      <div className="flex flex-col" style={{ display: "var(--sk-d-speaker,flex)" }}>
        {DEFAULT_SKELETON_SECTIONS.map(({ id, entry }, i) => (
          <SectionFallback
            key={id}
            id={id}
            entry={entry}
            style={id === "topics" ? { ...fitSlotStyle(id, i), display: "var(--sk-d-topics,none)" } : fitSlotStyle(id, i)}
          />
        ))}
        <div style={{ order: DEFAULT_SKELETON_SECTIONS.length }}>
          <FindMoreSpeakersSkeleton />
        </div>
      </div>
      <FanBodySkeleton />
    </>
  );
}
