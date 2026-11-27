import { Suspense } from "react";
import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { FEATURED_DOMAINS } from "@/constants/categories";
import s from "@/app/_shared/styles/explore.module.css";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { BrowseSearch } from "@/app/_shared/islands/BrowseSearch";
import { FavoritesPromptSlot } from "@/app/_shared/onboarding/FavoritesPromptSlot";
import { CyclingWord } from "@/app/_shared/islands/CyclingWord";
import { BrowseActionHost } from "@/app/_shared/sections/browse/islands/BrowseActionHost";
import { GridCategories, GridSort } from "@/app/_shared/sections/browse/islands/GridControls";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { CrawlerBlock, RailsFitRegion } from "./_components/sections";
import { ExploreSection } from "./_lib/sectionRegistry";
import { EXPLORE_MODEL, EXPLORE_SORT_OPTIONS } from "./_lib/pageModel";

/**
 * /EXPLORE: built at deploy (docs/routes/browse-indexes.md). The page has no params, so its shell
 * is the page: this frame (hero, toolbar, the regions' boxes) is static, and each region
 * (`_lib/sectionRegistry.tsx`) is its own `<Suspense>` with a skeleton of its final size, filled
 * from the deploy tier at build. The cards' counts and tickers are live holes; the grid's URL
 * state and a typed search are applied in the browser.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.explore);

/** The rotating tail completes "Explore the episodes …". */
const TAIL_PHRASES = ["fans are rallying behind", "the world wants", "that need to happen", "people are excited about"];

export default function ExplorePage() {
  const model = EXPLORE_MODEL;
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
        <BrowsePageEffects />
        <BrowseActionHost />

        <section className={s.hero} id="hero" data-section-ref-key="hero">
          <ArcPattern className={s.heroArcs} size={430} />
          <div className={`${s.container} ${s.heroInner}`}>
            <h1 className={s.heroTitle} aria-label="Explore the episodes fans are rallying behind.">
              <span aria-hidden="true">
                Explore the episodes
                <span className={s.heroTail}>
                  <CyclingWord words={TAIL_PHRASES} />
                </span>
              </span>
            </h1>
          </div>
        </section>

        <FavoritesPromptSlot surface="explore" />

        <BrowseSearch
          scope="everything"
          placeholder="Search guests, shows, and nominations..."
          returnTo={model.pagePath}
          pledgingUi={model.pledgingUi}
          categories={<GridCategories options={FEATURED_DOMAINS.map((domain) => ({ key: domain, label: domain }))} />}
          sort={<GridSort options={EXPLORE_SORT_OPTIONS} defaultSort="trending" label="Sort nominations" />}
        >
          <div className={s.container}>
            <ExploreSection id="grid" />
            <div className={s.rails}>
              <ExploreSection id="rails" />
            </div>
          </div>
        </BrowseSearch>

        <ExploreSection id="closer" />
      </div>
    </>
  );
}
