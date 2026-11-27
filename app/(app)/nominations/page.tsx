import { Suspense } from "react";
import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { FEATURED_DOMAINS } from "@/constants/categories";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import s from "@/app/_shared/styles/explore.module.css";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { BrowseSearch } from "@/app/_shared/islands/BrowseSearch";
import { BrowseActionHost } from "@/app/_shared/sections/browse/islands/BrowseActionHost";
import { GridCategories, GridSort } from "@/app/_shared/sections/browse/islands/GridControls";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { HeroStatsSkeleton } from "@/app/_shared/sections/browse/HeroStats";
import { CrawlerBlock, HeroStatsSection, RailsFitRegion } from "./_components/sections";
import { NominationsSection } from "./_lib/sectionRegistry";
import { NOMINATION_SORT_OPTIONS, NOMINATION_STAT_LABELS, NOMINATIONS_MODEL } from "./_lib/pageModel";

/**
 * /NOMINATIONS: built at deploy (docs/routes/browse-indexes.md). The page has no params, so its
 * shell is the page: this frame (hero, toolbar, the regions' boxes) is static, and each region is
 * its own `<Suspense>` with a skeleton of its final size (`_lib/sectionRegistry.tsx`), filled from
 * the deploy tier at build. The cards' counts are live holes; the grid's URL state and a typed
 * search are applied in the browser.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.nominations);

export default function NominationsIndexPage() {
  const model = NOMINATIONS_MODEL;
  return (
    <>
      {/* JSON-LD and an sr-only list: nothing visible to hold. */}
      <Suspense>
        <CrawlerBlock />
      </Suspense>
      {/* A <style> fitting the rails' skeleton to this build's rails: no box of its own. */}
      <Suspense>
        <RailsFitRegion />
      </Suspense>
      <div className={s.root} data-browse-root>
        <BrowsePageEffects pageView={{ event: ANALYTICS_EVENTS.nominations.pageView, props: { source: "page:nominations" } }} />
        <BrowseActionHost />

        <section className={s.hero} id="hero" data-section-ref-key="hero">
          <ArcPattern className={s.heroArcs} size={430} />
          <div className={`${s.container} ${s.heroInner}`}>
            <h1 className={s.heroTitle}>The conversations fans are asking for.</h1>
            <Suspense fallback={<HeroStatsSkeleton labels={NOMINATION_STAT_LABELS} />}>
              <HeroStatsSection />
            </Suspense>
          </div>
        </section>

        <BrowseSearch
          scope="nominations"
          placeholder="Search nominations by guest or show..."
          returnTo={model.pagePath}
          pledgingUi={model.pledgingUi}
          categories={<GridCategories options={FEATURED_DOMAINS.map((domain) => ({ key: domain, label: domain }))} />}
          sort={<GridSort options={NOMINATION_SORT_OPTIONS} defaultSort="trending" label="Sort nominations" />}
        >
          <div className={s.container}>
            <NominationsSection id="grid" />
            <div className={s.rails}>
              <NominationsSection id="rails" />
            </div>
          </div>
        </BrowseSearch>

        <NominationsSection id="closer" />
      </div>
    </>
  );
}
