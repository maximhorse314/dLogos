import { Fragment, Suspense, type JSX, type ReactNode } from "react";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { resolveNominationSections, type NominationSectionId } from "@/lib/nomination/sections";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import {
  BlockSkeleton,
  SectionFailed,
  SectionSkeleton,
  skeletonTarget,
  type SectionSkeletonBody,
} from "@/app/_shared/primitives/SectionSkeleton";
import { ContextSection } from "../_components/sections/ContextSection";
import { PledgesSection } from "../_components/sections/PledgesSection";
import { VoicesSection } from "../_components/sections/VoicesSection";
import { SponsorsSection } from "../_components/sections/SponsorsSection";
import { CatalystsSection, catalystsFirstPage } from "../_components/sections/CatalystsSection";
import { UpdatesSection, updatesFirstPage } from "../_components/sections/UpdatesSection";
import { ShapeSection } from "../_components/sections/ShapeSection";
import { SupportersSection } from "../_components/sections/SupportersSection";
import { FeaturedVideosSection } from "../_components/sections/FeaturedVideosSection";
import { DeepDiveSection, deepDiveLinks } from "../_components/sections/DeepDiveSection";
import { RelatedSection } from "../_components/sections/RelatedSection";
import { ShareSection } from "../_components/sections/ShareSection";
import { ChampionHub } from "../_components/champion/ChampionHub";
import { loadLiveModel, type NominationLiveModel } from "./liveModel";
import { loadNominationPageModel, loadPledgeReady, type NominationEntityModel } from "./pageModel";
import { buildRelatedCards } from "./relatedCards";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { fitSlotStyle } from "@/app/_shared/lib/skeletonFit";
import type { EntitySectionProps, LiveRequest, SectionProps } from "./sectionTypes";

/**
 * THE SECTION REGISTRY — `page_config` section id → component, skeleton, tier.
 *
 * Keyed by the one canonical id (the same string the nav, the DOM id, the anchor and list
 * search params use). Order and visibility come from the admin's `page_config` via
 * `model.sections`; each entry is wrapped once, here, in the canonical outer `<section>` + an
 * error boundary + a Suspense boundary with the section's own skeleton (`data-skeleton`) and
 * the region that replaces it (`data-skeleton-target`), so no section has to remember any of
 * them.
 *
 * Tiers (docs/playbooks/caching.md §2): a cached section renders from the entity model and its own
 * cached reads, so it lands in the saved page (one that binds the pledging decision, `pledging`, awaits
 * the page model inside its own boundary); a live one (`tier: "live"`) is a hole that builds the live
 * model inside its boundary and is never saved.
 *
 * A section that is often empty (`hasContent`) is asked from the same cached read it renders, inside
 * its own boundary (`Present`), so an empty one renders no frame and no other section waits for it.
 */
type Rendered = Promise<JSX.Element | null> | JSX.Element | null;
/** A cached section renders from the entity model; one that binds the pledging decision into its
 *  swap target (`pledging`) gets the page model, awaited inside its own boundary. */
type CachedEntry =
  | { tier?: "cached"; pledging?: undefined; Component: (props: EntitySectionProps & { live: LiveRequest }) => Rendered }
  | { tier?: "cached"; pledging: true; Component: (props: SectionProps & { live: LiveRequest }) => Rendered };
type LiveEntry = {
  tier: "live";
  Component: (props: { model: NominationLiveModel }) => Promise<JSX.Element | null> | JSX.Element | null;
};
type Entry = (CachedEntry | LiveEntry) & {
  /** The streaming fallback's body — shaped like the section (`SectionSkeleton`). */
  skeleton: SectionSkeletonBody;
  /** The body's height at 390 px and from 640 px (and signed in at 1440): a rich page's measured
   *  value (JRE × Saylor, `npm run check:skeletons`) as the default of the skeleton fit's variable
   *  where the section's height follows its content (`skeletonFit.ts` `BODY_KEY`), so the skeleton
   *  has the section's final size; its shapes are enough to fill it (bones to the edge, never blank space). */
  size?: string;
  title: string;
  /** The Pages route's `scroll-mt-[160px]` sections. */
  scrollMargin?: boolean;
  /** Whether a usually-empty section has anything, from the read it renders. */
  hasContent?: (model: NominationEntityModel) => boolean | Promise<boolean>;
  /** Hidden in the list's fallback by default (a rich page does not render it); the skeleton fit shows it. */
  hiddenInListSkeleton?: true;
};

const REGISTRY: Partial<Record<NominationSectionId, Entry>> = {
  context: {
    Component: ContextSection,
    skeleton: {
      kind: "stack",
      parts: [
        { kind: "cards", cards: 2, className: "grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6", cardClassName: "h-[143px]" },
        { kind: "text", lines: 14 },
      ],
    },
    size: "h-[var(--sk-cx-m,544px)] sm:h-[var(--sk-cx-d,405px)] lg:[html[data-auth=in]_&]:h-[var(--sk-cx-i,var(--sk-cx-d,405px))]",
    title: "The Case for This Conversation",
    scrollMargin: true,
  },
  pledges: {
    tier: "live",
    Component: PledgesSection,
    skeleton: { kind: "cards", cards: 2, className: "grid grid-cols-1 gap-6 md:grid-cols-2", cardClassName: "h-[492px] md:h-[587px]" }, size: "h-[calc(1008px+var(--sk-pl-m,0px)+var(--sk-pl-r,0px))] sm:h-[calc(587px+var(--sk-pl-r,0px))] lg:[html[data-auth=in]_&]:h-[calc(581px+var(--sk-pl-r,0px))]",
    title: "Pledges",
    scrollMargin: true,
    hasContent: (model) => loadPledgeReady(model.routeParams.slug, model.routeParams.xHandle),
  },
  voices: {
    Component: VoicesSection,
    pledging: true,
    skeleton: { kind: "cards", cards: 4, tabs: 7, className: "grid grid-cols-1 gap-6 md:grid-cols-2", cardClassName: "h-[346px] md:h-[316px]" },
    size: "h-[var(--sk-vo-m,781px)] sm:h-[var(--sk-vo-d,721px)] lg:[html[data-auth=in]_&]:h-[var(--sk-vo-i,var(--sk-vo-d,721px))]",
    title: "What People Are Saying",
  },
  sponsor: {
    Component: SponsorsSection,
    skeleton: { kind: "cards", cards: 4, className: "grid grid-cols-1 gap-3 sm:grid-cols-2", cardClassName: "h-[353px] sm:h-[371px]" }, size: "h-[1447px] sm:h-[754px] lg:[html[data-auth=in]_&]:h-[773px]",
    title: "Campaign Made Possible By",
    scrollMargin: true,
    hasContent: (model) => model.core.sponsors.length > 0,
  },
  catalysts: {
    Component: CatalystsSection,
    pledging: true,
    skeleton: { kind: "cards", cards: 9, className: "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3", cardClassName: "h-[400px] lg:h-[372px]" }, size: "h-[calc(var(--sk-ca-m,387px)+13px)] sm:h-[calc(var(--sk-ca-d,1140px)+8px)] lg:[html[data-auth=in]_&]:h-[calc(var(--sk-ca-i,var(--sk-ca-d,1140px))+8px)]",
    title: "Key Catalysts",
    scrollMargin: true,
    hasContent: async (model) => !!model.core.nomination && (await catalystsFirstPage(model)).total > 0,
  },
  updates: {
    Component: UpdatesSection,
    pledging: true,
    skeleton: { kind: "cards", cards: 3, className: "space-y-4", cardClassName: "h-[155px] sm:h-[129px]" }, size: "h-[499px] sm:h-[275px]",
    title: "Updates",
    hasContent: async (model) => (await updatesFirstPage(model)).total > 0,
  },
  shape: { Component: ShapeSection, pledging: true, skeleton: { kind: "rows", rows: 8, tabs: 3, avatar: "tall" }, size: "h-[var(--sk-sh-m,514px)] sm:h-[var(--sk-sh-d,339px)] lg:[html[data-auth=in]_&]:h-[var(--sk-sh-i,var(--sk-sh-d,339px))]", title: "Shape What Gets Discussed" },
  supporters: { tier: "live", Component: SupportersSection, skeleton: { kind: "rows", rows: 9, tabs: 5 }, size: "h-[var(--sk-su-m,461px)] sm:h-[var(--sk-su-d,334px)] lg:[html[data-auth=in]_&]:h-[var(--sk-su-i,var(--sk-su-d,334px))]", title: "Supporters", scrollMargin: true },
  featured_videos: { Component: FeaturedVideosSection, skeleton: { kind: "cards", cards: 1, className: "grid grid-cols-1", cardClassName: "h-[373px] sm:h-[308px]" }, size: "h-[373px] sm:h-[308px]", title: "Featured Videos" },
  deep_dive: {
    Component: DeepDiveSection,
    skeleton: { kind: "cards", cards: 2, className: "grid grid-cols-1 gap-4 md:grid-cols-2", cardClassName: "h-24" },
    size: "h-[var(--sk-dd-m,66px)] sm:h-[var(--sk-dd-d,42px)] lg:[html[data-auth=in]_&]:h-[var(--sk-dd-i,var(--sk-dd-d,42px))]",
    title: "Deep Dive",
    hasContent: async (model) => (await deepDiveLinks(model)).length > 0,
    // Links an admin adds by hand, off by default; the rich pages (JRE × Saylor) have none, so its
    // slot in the list's fallback is hidden unless the skeleton fit shows it.
    hiddenInListSkeleton: true,
  },
  related: {
    Component: RelatedSection,
    skeleton: { kind: "cards", cards: 6, className: "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3", cardClassName: "h-[317px] lg:h-[310px]" }, size: "h-[calc(var(--sk-re-m,736px)-86px)] sm:h-[calc(var(--sk-re-d,723px)-86px)] lg:[html[data-auth=in]_&]:h-[calc(var(--sk-re-i,var(--sk-re-d,723px))-86px)]",
    title: "Related nominations",
    hasContent: async (model) => {
      const { moreVoicesOnPodcast, whereElseShouldAppear } = buildRelatedCards({
        podcast: model.core.podcast,
        nominee: model.core.nominee,
        xHandle: model.xHandle,
        discovery: await model.data.discovery(),
      });
      return moreVoicesOnPodcast.length > 0 || whereElseShouldAppear.length > 0;
    },
  },
  share: {
    Component: ShareSection,
    skeleton: { kind: "cards", cards: 1, className: "grid grid-cols-1", cardClassName: "h-[368px] sm:h-[213px] md:w-1/2" },
    size: "h-[368px] sm:h-[213px]",
    title: "Share this nomination",
  },
};

/** A live section: the live model is built inside the section's own boundary. */
async function LiveSection({ live, Component }: { live: LiveRequest; Component: LiveEntry["Component"] }) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  return model ? <Component model={model} /> : null;
}

export async function LiveChampionHub({ live }: { live: LiveRequest }) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  return model ? <ChampionHub model={model} part="hub" /> : null;
}

/** The Champion Hub section's fallback: its card's box. */
export function ChampionHubSectionSkeleton() {
  // Fitted to the nomination's acts by the skeleton fit (`--sk-hb-m` / `--sk-hb-d`, `skeletonFit.ts`).
  return <BlockSkeleton id="champion-hub" className="h-[var(--sk-hb-m,762px)] sm:h-[var(--sk-hb-d,477px)] lg:[html[data-auth=in]_&]:h-[var(--sk-hb-i,var(--sk-hb-d,477px))] w-full rounded-2xl" />;
}

/**
 * Each section's skeleton is ONE element, made once per server process: the list's fallback
 * (`NominationSectionListSkeleton`) and the section's own boundary show the same skeleton, and
 * React's RSC encoder sends an element it meets twice as a reference to the first copy. Two
 * element objects with the same output would cross the wire twice in every payload.
 */
const SKELETONS = new Map<NominationSectionId, JSX.Element>();
function sectionSkeleton(id: NominationSectionId, entry: Entry): JSX.Element {
  let el = SKELETONS.get(id);
  if (!el) SKELETONS.set(id, (el = <SectionSkeleton id={id} body={entry.skeleton} bodyClassName={entry.size} />));
  return el;
}
const CHAMPION_HUB_SKELETON = <ChampionHubSectionSkeleton />;

function frameClass(entry: Entry) {
  return entry.scrollMargin ? "scroll-mt-[160px]" : undefined;
}

/** A cached section that binds the pledging decision: the page model, inside the section's boundary. */
async function PledgingSection({ model, live, Component }: { model: NominationEntityModel; live: LiveRequest; Component: (props: SectionProps & { live: LiveRequest }) => Rendered }) {
  const result = await loadNominationPageModel(model.routeParams.slug, model.routeParams.xHandle);
  return result.kind === "ok" ? <Component model={result.model} live={live} /> : null;
}

/** One section: frame → error boundary → Suspense (its skeleton) → the region it streams. */
function SectionFrame({ id, entry, model, live }: { id: NominationSectionId; entry: Entry; model: NominationEntityModel; live: LiveRequest }) {
  const body =
    entry.tier === "live" ? (
      <LiveSection live={live} Component={entry.Component} />
    ) : entry.pledging ? (
      <PledgingSection model={model} live={live} Component={entry.Component} />
    ) : (
      <entry.Component model={model} live={live} />
    );
  return (
    <section id={id} data-section-ref-key={id} className={frameClass(entry)}>
      <SectionErrorBoundary sectionId={id} fallback={<SectionFailed title={entry.title} />}>
        <Suspense fallback={sectionSkeleton(id, entry)}>
          <div {...skeletonTarget(id)}>{body}</div>
        </Suspense>
      </SectionErrorBoundary>
    </section>
  );
}

/**
 * The sponsor section: the sponsors (when there are any) and the sponsor pitch, which
 * `PageEffects` shows instead when the URL says `?promo=1` (`data-url-flag`). The pitch renders
 * even where the section is hidden, as the original's promo mode did.
 */
function SponsorFrame({ entry, model, shown }: { entry: Entry; model: NominationEntityModel; shown: boolean }) {
  return (
    <section id="sponsor" data-section-ref-key="sponsor" className={frameClass(entry)}>
      {shown && (
        <div data-url-flag="promo" data-url-flag-off="" suppressHydrationWarning {...skeletonTarget("sponsor")}>
          <SponsorsSection model={model} />
        </div>
      )}
      <div data-url-flag="promo" hidden suppressHydrationWarning>
        <SponsorsSection model={model} promo />
      </div>
    </section>
  );
}

/** The model's sections with an entry, each with whether it renders anything: every usually-empty
 *  section is asked at once (cached reads its body reuses). The list and the skeleton fit read it. */
export async function presentSections(model: NominationEntityModel) {
  const entries = model.sections.flatMap((section) => {
    const entry = REGISTRY[section.id as NominationSectionId];
    const visible = model.visible(section.id as NominationSectionId);
    return entry ? [{ id: section.id as NominationSectionId, entry, visible }] : [];
  });
  const present = await Promise.all(entries.map(({ entry, visible }) => (visible ? (entry.hasContent ? entry.hasContent(model) : true) : false)));
  return entries.map((e, i) => ({ ...e, present: present[i] }));
}

/** A usually-empty section, asked inside its own boundary from the read its body renders: the
 *  section, or nothing. */
async function Present({ id, model, children }: { id: NominationSectionId; model: NominationEntityModel; children: ReactNode }) {
  return (await REGISTRY[id]!.hasContent!(model)) ? <>{children}</> : null;
}

/** A usually-empty section's fallback: its slot in the list's skeleton, hidden where the skeleton
 *  fit says the nomination has none (`--sk-d-<id>`). */
function SlotSkeleton({ id, entry }: { id: NominationSectionId; entry: Entry }) {
  return (
    <div className={frameClass(entry)} style={{ display: `var(--sk-d-${id},${entry.hiddenInListSkeleton ? "none" : "block"})` }}>
      {sectionSkeleton(id, entry)}
    </div>
  );
}

/**
 * Every section of the layout, at once (docs/playbooks/page.md §2, "A list region renders its
 * sections without awaiting them"): each section awaits its own read inside its own boundary. A
 * usually-empty section (`hasContent`) answered from the page model renders or not at once; one that
 * needs a read asks it inside a boundary of its own, behind its slot's skeleton.
 */
export function NominationSectionList({ model, live }: EntitySectionProps & { live: LiveRequest }) {
  return (
    <>
      {model.sections.map((section) => {
        const id = section.id as NominationSectionId;
        const entry = REGISTRY[id];
        if (!entry) return null;
        const visible = model.visible(id);
        const present = visible ? (entry.hasContent ? entry.hasContent(model) : true) : false;
        if (id === "sponsor") return <SponsorFrame key={id} entry={entry} model={model} shown={present === true} />;
        if (present === false) return null;
        const frame = <SectionFrame id={id} entry={entry} model={model} live={live} />;
        // THE CHAMPION HUB SECTION sits directly above Supporters (the Pages route's placement).
        // It is not a registry section: no nav pill, no data-section-ref-key. A live hole.
        const node =
          id === "supporters" ? (
            <>
              <div id="champion-hub" className="scroll-mt-[160px]">
                <ViewerSlot id="champion-hub" pending={CHAMPION_HUB_SKELETON}>
                  <div {...skeletonTarget("champion-hub")}>
                    <LiveChampionHub live={live} />
                  </div>
                </ViewerSlot>
              </div>
              {frame}
            </>
          ) : (
            frame
          );
        if (present === true) return <Fragment key={id}>{node}</Fragment>;
        return (
          <Suspense key={id} fallback={<SlotSkeleton id={id} entry={entry} />}>
            <Present id={id} model={model}>
              {node}
            </Present>
          </Suspense>
        );
      })}
    </>
  );
}

/**
 * The list's fallback while the page model is unknown, generated from the registry: every
 * section, in the default order, each as its own skeleton, so the list's skeleton and each
 * section's are the same boxes (pledges only where this deployment shows pledging). The
 * nomination's skeleton fit (`skeletonFit.ts`) orders and hides them through CSS variables
 * (`fitSlotStyle`) and sizes the sections that follow their rows, so a saved page's first paint
 * has the nomination's own sections in its own order (docs/playbooks/page.md §5). The flex gap is
 * the column's `space-y-16` (an empty sponsor frame takes no gap: its margins collapse).
 */
const DEFAULT_SKELETON_SECTIONS = resolveNominationSections(undefined).filter((s) => {
  const entry = REGISTRY[s.id as NominationSectionId];
  return entry && (s.id !== "pledges" || isPledgingUiHost(DEPLOYMENT_HOSTNAME));
});

/** The list skeleton's slots, in their default order (what the skeleton fit orders and hides). */
export const LIST_SKELETON_IDS: readonly NominationSectionId[] = DEFAULT_SKELETON_SECTIONS.map((s) => s.id as NominationSectionId);

export function NominationSectionListSkeleton() {
  return (
    <div className="flex flex-col gap-16">
      {DEFAULT_SKELETON_SECTIONS.map((s, i) => {
        const id = s.id as NominationSectionId;
        const entry = REGISTRY[id]!;
        const style = fitSlotStyle(id, i);
        if (entry.hiddenInListSkeleton) style.display = `var(--sk-d-${id},none)`;
        const skeleton = (
          <div className={frameClass(entry)}>
            {sectionSkeleton(id, entry)}
          </div>
        );
        return (
          <div key={id} style={style}>
            {id === "supporters" ? (
              <div className="flex flex-col gap-16">
                <div className="scroll-mt-[160px]">
                  {CHAMPION_HUB_SKELETON}
                </div>
                {skeleton}
              </div>
            ) : (
              skeleton
            )}
          </div>
        );
      })}
    </div>
  );
}
