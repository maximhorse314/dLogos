import { Suspense } from "react";
import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { FEATURED_DOMAINS } from "@/constants/categories";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import s from "@/app/_shared/styles/explore.module.css";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { BrowseSearch } from "@/app/_shared/islands/BrowseSearch";
import { FavoritesPromptSlot } from "@/app/_shared/onboarding/FavoritesPromptSlot";
import { BrowseActionHost } from "@/app/_shared/sections/browse/islands/BrowseActionHost";
import { GridCategories, GridSort } from "@/app/_shared/sections/browse/islands/GridControls";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { HeroStatsSkeleton } from "@/app/_shared/sections/browse/HeroStats";
import { CrawlerBlock, HeroStatsSection, RailsFitRegion } from "./_components/sections";
import { PodcastsSection } from "./_lib/sectionRegistry";
import { PODCAST_SORT_OPTIONS, PODCAST_STAT_LABELS, PODCASTS_MODEL } from "./_lib/pageModel";

/**
 * /PODCASTS: built at deploy (docs/routes/browse-indexes.md). The page has no params, so its
 * shell is the page: this frame (hero, toolbar, the regions' boxes) is static, and each region is
 * its own `<Suspense>` with a skeleton of its final size (`_lib/sectionRegistry.tsx`), filled from
 * the deploy tier at build. The cards' counts are live holes; the grid's URL state and a typed
 * search are applied in the browser. It lives in the `(index)` group, beside the podcast pages.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.podcasts);

export default function PodcastsIndexPage() {
  const model = PODCASTS_MODEL;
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
        <BrowsePageEffects pageView={{ event: ANALYTICS_EVENTS.podcasts.pageView, props: { source: "direct_navigation" } }} />
        <BrowseActionHost />

        <section className={s.hero} id="hero" data-section-ref-key="hero">
          <ArcPattern className={s.heroArcs} size={430} />
          <div className={`${s.container} ${s.heroInner}`}>
            <h1 className={s.heroTitle}>Browse the shows fans are shaping</h1>
            <Suspense fallback={<HeroStatsSkeleton labels={PODCAST_STAT_LABELS} />}>
              <HeroStatsSection />
            </Suspense>
          </div>
        </section>

        <FavoritesPromptSlot surface="podcasts" />

        <BrowseSearch
          scope="podcasts"
          placeholder="Search podcasts..."
          returnTo={model.pagePath}
          pledgingUi={model.pledgingUi}
          categories={<GridCategories options={FEATURED_DOMAINS.map((domain) => ({ key: domain, label: domain }))} />}
          sort={<GridSort options={PODCAST_SORT_OPTIONS} defaultSort="trending" />}
        >
          <div className={s.container}>
            <PodcastsSection id="grid" />
            <div className={s.rails}>
              <PodcastsSection id="rails" />
              <PodcastsSection id="suggest" />
            </div>
          </div>
        </BrowseSearch>

        <PodcastsSection id="closer" />
      </div>
    </>
  );
}
