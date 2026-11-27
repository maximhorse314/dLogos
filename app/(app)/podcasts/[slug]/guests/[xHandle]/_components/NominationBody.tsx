import { Suspense } from "react";
import Grid from "@/components/ui/atoms/grid/Grid";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SectionFailed, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { PageEffects } from "@/app/_shared/islands/PageEffects";
import { NominationSectionListSkeleton } from "../_lib/sectionRegistry";
import type { LiveRequest } from "../_lib/sectionTypes";
import { NavBackLink, SectionNavBodySkeleton, SectionNavFrame } from "./sections/SectionNav";
import { RecentVotesSection } from "./sections/RecentVotesSection";
import { MOBILE_VOTE_BAR_CLASS } from "./rail/SignFormCard";
import { RailScroller } from "./rail/RailScroller";
import { BannerPlaceholder } from "./champion/championCopy";
import { BreadcrumbsSkeleton, HeroSkeleton, HubCardSkeleton, PulseSkeleton, RecentVotesSkeleton, VoteCardSkeleton } from "./skeletons";
import {
  ActionHostRegion,
  BannerRegion,
  SkeletonFitContentRegion,
  SkeletonFitEntityRegion,
  BreadcrumbsRegion,
  HeadRegion,
  HeroRegion,
  HubCardRegion,
  MobileStickyRegion,
  NavRegion,
  PulseRegion,
  SectionsRegion,
  SideEffectsRegion,
  VoteCardRegion,
  WelcomeRegion,
} from "./regions";
import { defaultVisibilityFor } from "@/lib/nomination/sections";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";

/** The Pages route's legacy navIds / hashes → canonical section ids (deep links). */
const LEGACY_SECTION_IDS: Record<string, string> = { media: "voices", videos: "featured_videos", why: "voices" };

const FOOTER_WIDTH =
  "footer > div.container{max-width:1440px!important;padding:0 1.5rem!important}" +
  "@media (min-width:768px){footer > div.container{padding:0 2.5rem!important}}";

/** The layout's default for the stats card / live band, for the pulse fallback before the model is known. */
const PULSE_DEFAULT = { showStats: defaultVisibilityFor("stats"), showChiron: defaultVisibilityFor("activity_chiron") };

/**
 * The page's frame and regions for one request (`live`). The page renders it with no viewer, inside
 * `ViewerHoles`; the hidden-page preview action renders it for an admin or the show's manager.
 * Live regions that show the viewer's own state sit in `ViewerSlot`s (`_lib/viewerHoles.tsx`):
 * each reads the session on the server and streams the signed-out region or the viewer's, behind
 * the region's own skeleton for everyone.
 */
export function NominationBody({ live }: { live: LiveRequest }) {
  const { params } = live;
  return (
    <div data-nomination-page className="min-h-screen">
      {/* The canonical page widens the site footer to its own 1440px grid. */}
      <style dangerouslySetInnerHTML={{ __html: FOOTER_WIDTH }} />
      <HexagonGradientDefs />
      <PageEffects aliases={LEGACY_SECTION_IDS} />
      {/* No output, so nothing to hold: JSON-LD, the address swap, side effects, the click
          host and the first-visit welcome modal. */}
      <SectionErrorBoundary sectionId="head" fallback={null}>
        <Suspense>
          <HeadRegion params={params} viewer={live.viewer} />
        </Suspense>
      </SectionErrorBoundary>
      <Suspense>
        <SideEffectsRegion params={params} />
      </Suspense>
      <Suspense>
        <ActionHostRegion {...live} />
      </Suspense>
      <ViewerSlot id="welcome" pending="none">
        <WelcomeRegion {...live} />
      </ViewerSlot>
      {/* A <style> that fits the static skeletons to the nomination (no box of its own): its layout
          and hero (entity), then what its sections hold (content, in two <style>s: each stays
          under React's 500 B outlining threshold). */}
      <Suspense>
        <SkeletonFitEntityRegion params={params} />
      </Suspense>
      <Suspense>
        <SkeletonFitContentRegion params={params} chunk={0} />
      </Suspense>
      <Suspense>
        <SkeletonFitContentRegion params={params} chunk={1} />
      </Suspense>

      <SectionNavFrame
        back={
          <Suspense fallback={<NavBackLink href="/podcasts" />}>
            {params.then(({ slug }) => (
              <NavBackLink href={`/podcasts/${slug}`} />
            ))}
          </Suspense>
        }
      >
        <Suspense fallback={<SectionNavBodySkeleton />}>
          <NavRegion {...live} />
        </Suspense>
      </SectionNavFrame>

      <Grid width="contained" className="pb-16">
        {/* THE PROGRESS BANNER: what this fan has done here, what happened since they last
            looked, and the one next step. Spans both columns, above the fold. */}
        <div className="col-span-2 md:col-span-12 lg:col-span-12 pt-6">
          <ViewerSlot id="banner" pending={<BannerPlaceholder />}>
            <BannerRegion {...live} />
          </ViewerSlot>
        </div>
        <div className="col-span-2 md:col-span-12 lg:col-span-12 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px] gap-6 md:gap-10 lg:gap-20">
          {/* Main content */}
          <div className="col-span-1 space-y-16 pt-10">
            {/* A wrapper, because a pending boundary leaves a <template> before its fallback: as
                the column's first child it would pick up the space-y margin until it resolves. */}
            <div>
              <SectionErrorBoundary sectionId="hero" fallback={<SectionFailed title="This nomination" />}>
                <Suspense fallback={<HeroSkeleton />}>
                  <HeroRegion {...live} />
                </Suspense>
              </SectionErrorBoundary>
            </div>

            {/* Mobile/tablet vote card — right after the hero, before the ticker. Both elements
                PageEffects observes (the card and the sticky bar) are static frame. */}
            <div className="lg:hidden" data-mobile-vote-card>
              <SectionErrorBoundary sectionId="sign-form-mobile" fallback={<SectionFailed title="Vote" />}>
                <ViewerSlot id="vote-card-mobile" pending={<VoteCardSkeleton variant="mobile" />}>
                  <VoteCardRegion {...live} variant="mobile" />
                </ViewerSlot>
              </SectionErrorBoundary>
              <div
                data-mobile-vote-bar
                data-sticky-vote-bar="true"
                data-visible="false"
                className={MOBILE_VOTE_BAR_CLASS}
                style={{ bottom: "calc(44px + var(--tab-bar-h, env(safe-area-inset-bottom)))" }}
              >
                {/* Inside the fixed bar, out of the flow: no space to hold. */}
                <ViewerSlot id="mobile-sticky" pending="none">
                  <MobileStickyRegion {...live} />
                </ViewerSlot>
              </div>
            </div>

            <SectionErrorBoundary sectionId="pulse" fallback={null}>
              <Suspense fallback={<PulseSkeleton {...PULSE_DEFAULT} />}>
                <PulseRegion {...live} />
              </Suspense>
            </SectionErrorBoundary>

            <SectionErrorBoundary sectionId="sections" fallback={<SectionFailed />}>
              <Suspense fallback={<NominationSectionListSkeleton />}>
                <SectionsRegion {...live} />
              </Suspense>
            </SectionErrorBoundary>

            <Suspense fallback={<BreadcrumbsSkeleton />}>
              <BreadcrumbsRegion params={params} viewer={live.viewer} />
            </Suspense>

            <div className="mt-12">
              <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2 to-transparent opacity-80 dark:opacity-50" />
            </div>
            <div className="pt-8">
              <div className="space-y-4">
                <h2 className="font-author text-[22px] sm:text-[28px] font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15]">
                  You Might Also Enjoy
                </h2>
                <SectionErrorBoundary sectionId="recent-votes" fallback={<SectionFailed title="You Might Also Enjoy" />}>
                  <Suspense fallback={<RecentVotesSkeleton />}>
                    <div {...skeletonTarget("recent-votes")}>
                      <RecentVotesSection />
                    </div>
                  </Suspense>
                </SectionErrorBoundary>
              </div>
            </div>
          </div>

          {/* Right rail (desktop). pt-10 = the main column's own top gap, so both columns start
              on one line. The rail is its own scroller (RailScroller): it sticks under the nav,
              is capped to the window below it, and a taller rail scrolls by itself. The sticky
              offset clears SectionNav (a fixed ~47px row) plus the same 40px as pt-10. */}
          <aside className="hidden lg:block pt-10">
            <RailScroller offset="calc(var(--shell-top, 0px) + 47px + 2.5rem)">
              {/* space-y-14 keeps the next rail card clear of the vote card's 56px shadow. */}
              <div className="space-y-14">
                <div>
                  <SectionErrorBoundary sectionId="sign-form-rail" fallback={<SectionFailed title="Vote" />}>
                    <ViewerSlot id="vote-card-rail" pending={<VoteCardSkeleton variant="rail" />}>
                      <VoteCardRegion {...live} variant="rail" />
                    </ViewerSlot>
                  </SectionErrorBoundary>
                </div>
                {/* Champion Hub (was the Rally Toolkit): every way to push this nomination forward. */}
                <ViewerSlot id="hub-card" pending={<HubCardSkeleton />}>
                  <HubCardRegion {...live} />
                </ViewerSlot>
              </div>
            </RailScroller>
          </aside>
        </div>
      </Grid>
    </div>
  );
}
