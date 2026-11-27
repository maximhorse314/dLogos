import { Suspense } from "react";
import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import s from "@/app/_shared/styles/explore.module.css";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { BrowseSearch } from "@/app/_shared/islands/BrowseSearch";
import { FavoritesPromptSlot } from "@/app/_shared/onboarding/FavoritesPromptSlot";
import { BrowseActionHost } from "@/app/_shared/sections/browse/islands/BrowseActionHost";
import { GridSort } from "@/app/_shared/sections/browse/islands/GridControls";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { HeroStatsSkeleton } from "@/app/_shared/sections/browse/HeroStats";
import { Categories, CategoriesSkeleton, CrawlerBlock, HeroStatsSection, RailsFitRegion } from "./_components/sections";
import { SpeakersSection } from "./_lib/sectionRegistry";
import { SPEAKER_SORT_OPTIONS, SPEAKER_STAT_LABELS, SPEAKERS_MODEL } from "./_lib/pageModel";

/**
 * /SPEAKERS: built at deploy (docs/routes/browse-indexes.md). The page has no params, so its
 * shell is the page: this frame (hero, toolbar, the regions' boxes) is static, and each region is
 * its own `<Suspense>` with a skeleton of its final size (`_lib/sectionRegistry.tsx`), filled from
 * the deploy tier at build. The cards' counts are live holes; the grid's URL state and a typed
 * search are applied in the browser.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.speakers);

export default function SpeakersIndexPage() {
  const model = SPEAKERS_MODEL;
  return (
    <>
      {/* JSON-LD and an sr-only list: nothing visible to hold. */}
      <Suspense>
        <CrawlerBlock />
      </Suspense>
      {/* A <style> fitting the rails' skeleton to this build's shelves: no box of its own. */}
      <Suspense>
        <RailsFitRegion />
      </Suspense>
      <div className={s.root} data-browse-root>
        <BrowsePageEffects pageView={{ event: ANALYTICS_EVENTS.speakers.pageView, props: { source: "page:speakers" } }} />
        <BrowseActionHost />

        <section className={s.hero} id="hero" data-section-ref-key="hero">
          <ArcPattern className={s.heroArcs} size={430} />
          <div className={`${s.container} ${s.heroInner}`}>
            <h1 className={s.heroTitle}>The voices fans want to hear.</h1>
            <Suspense fallback={<HeroStatsSkeleton labels={SPEAKER_STAT_LABELS} />}>
              <HeroStatsSection />
            </Suspense>
          </div>
        </section>

        <FavoritesPromptSlot surface="speakers" />

        <BrowseSearch
          scope="speakers"
          placeholder="Search speakers..."
          returnTo={model.pagePath}
          pledgingUi={model.pledgingUi}
          categories={
            <Suspense fallback={<CategoriesSkeleton />}>
              <Categories />
            </Suspense>
          }
          sort={<GridSort options={SPEAKER_SORT_OPTIONS} defaultSort="trending" />}
        >
          <div className={s.container}>
            <SpeakersSection id="grid" />
            <div className={s.rails}>
              <SpeakersSection id="rails" />
              <SpeakersSection id="suggest" />
            </div>
          </div>
        </BrowseSearch>

        <SpeakersSection id="closer" />
      </div>
    </>
  );
}
