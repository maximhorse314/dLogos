import { Suspense } from "react";
import s from "./landing.module.css";
import hv from "./heroVote.module.css";
import { SITE_URL } from "@/lib/seo";
import { buildPodcastListJsonLd, buildSpeakerListJsonLd, buildWebSiteJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { BrowseActionHost } from "@/app/_shared/sections/browse/islands/BrowseActionHost";
import { loadLanding } from "../../_lib/loaders";
import { HeroRegion, HeroSkeleton } from "./Hero";
import { HowItWorks, StepsCta } from "./StaticSections";
import { BlogSection, FeaturedNominations, SignalBand, TrendingSection, UseCasesSection, WhySection } from "./DataSections";
import { LandingEffects } from "./islands/LandingEffects";
import { FaqSection } from "@/app/_shared/sections/faq";

/**
 * THE LANDING (`/`): built at deploy (docs/routes/home.md). The page has no params, so its shell
 * is the page: this frame (every section's box and copy) is static, and each section's data is
 * its own `<Suspense>` with a skeleton of its shape, filled from the deploy tier at build. The
 * picker's URL state, the cards' counts, the trending rows' counts and the activity feed are
 * applied per visit. The nav and the footer are the `(app)` shell's.
 */
export function Landing() {
  const pledgingUi = isPledgingUiHost(DEPLOYMENT_HOSTNAME);
  const startHref = nominateFlowHref({ returnTo: "/" });

  return (
    // data-nav-overlay: the shell's bar lies over the hero, which pads for it (siteNav.module.css).
    <div className={s.root} data-landing-root data-nav-overlay>
      <HexagonGradientDefs />
      <LandingEffects />
      <BrowsePageEffects />
      <BrowseActionHost />
      {/* JSON-LD and an sr-only list: nothing visible to hold. */}
      <Suspense>
        <CrawlerBlock />
      </Suspense>
      <main>
        <section className={hv.wrap} aria-label="Start a nomination" data-nominate-root>
          <Suspense fallback={<HeroSkeleton />}>
            <HeroRegion />
          </Suspense>
        </section>
        <HowItWorks />
        <UseCasesSection />
        <FeaturedNominations pledgingUi={pledgingUi} />
        <SignalBand />
        <WhySection />
        <TrendingSection />
        <BlogSection />
        <FaqSection />
        <StepsCta startHref={startHref} />
      </main>
    </div>
  );
}

/** For crawlers: the WebSite + trending podcasts and speakers JSON-LD, and their sr-only ranked lists. */
async function CrawlerBlock() {
  const { trendingShows, trendingSpeakerList } = await loadLanding();
  const empty = { "@context": "https://schema.org" as const, "@graph": [] };
  const jsonLd = mergeJsonLdGraphs(
    buildWebSiteJsonLd({ siteUrl: SITE_URL }),
    trendingShows.length > 0
      ? buildPodcastListJsonLd({
          siteUrl: SITE_URL,
          pageUrl: SITE_URL,
          podcasts: trendingShows.map((p) => ({ slug: p.slug, name: p.name, image_url: p.imageUrl, votes_count: p.votes, nominations_count: p.nominations })),
          pageName: "Trending podcasts on dLogos",
          pageDescription: "Podcasts where listener demand is shaping the next conversation.",
        })
      : empty,
    trendingSpeakerList.length > 0
      ? buildSpeakerListJsonLd({
          siteUrl: SITE_URL,
          pageUrl: `${SITE_URL}/speakers`,
          speakers: trendingSpeakerList.map((sp) => ({ x_handle: sp.handle, display_name: sp.name, image_url: sp.imageUrl, votes_count: sp.totalVotes })),
        })
      : empty,
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }} />
      <div className="sr-only">
        <section aria-labelledby="trending-podcasts-ssr">
          <h2 id="trending-podcasts-ssr">Trending podcasts this week</h2>
          <ol>
            {trendingShows.slice(0, 5).map((p, i) => (
              <li key={p.slug}>
                <SiteLink href={`/podcasts/${p.slug}`}>
                  {i + 1}. {p.name} — {p.votes} votes
                </SiteLink>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="trending-speakers-ssr">
          <h2 id="trending-speakers-ssr">Trending speakers this week</h2>
          <ol>
            {trendingSpeakerList.slice(0, 5).map((sp, i) => (
              <li key={sp.handle}>
                <SiteLink href={sp.href}>
                  {i + 1}. {sp.name} — {sp.totalVotes} votes
                </SiteLink>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
