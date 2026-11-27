import s from "@/app/_shared/styles/explore.module.css";
import type { PodcastSortKey } from "@/lib/browse/types";
import { SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd, buildPodcastListJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { PODCASTS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import { filterPodcasts, gridResultCount, podcastGridTitle, podcastShelfFor, sortPodcasts, topTagsByCount } from "@/app/_shared/lib/browseLogic";
import type { BrowsePageModel } from "@/app/_shared/lib/browsePageModel";
import { podcastRailCard } from "@/app/_shared/lib/browseCards";
import { dialog } from "@/app/_shared/primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { HeroStats } from "@/app/_shared/sections/browse/HeroStats";
import { BrowseGridBody, type BrowseGridState } from "@/app/_shared/sections/browse/Grid";
import { PodcastGridCard } from "@/app/_shared/sections/browse/GridCards";
import { PodcastRailCard, podcastRailFactLines } from "@/app/_shared/sections/browse/RailCards";
import { SHELF_CARD, Shelf, railCardHeight } from "@/app/_shared/sections/browse/Shelf";
import { RailsFitStyle, RailsSkeleton } from "@/app/_shared/sections/browse/railsFit";
import { CloserBand } from "@/app/_shared/sections/browse/CloserBand";
import { liveNominationVotes, livePodcastGridFacts, livePodcastRailFacts } from "@/app/_shared/sections/browse/live";
import { loadCloser, loadEmerging, loadPool, loadTotals, type PodcastPool } from "../_lib/loaders";
import { PODCAST_STAT_LABELS } from "../_lib/pageModel";

/**
 * /PODCASTS' SECTIONS (`components/browse-delphi/PodcastsBrowse.tsx`, as Server Components), each
 * rendered from the deploy-tier reads (`_lib/loaders.ts`); every card's numbers are a live hole.
 */

type Props = { model: BrowsePageModel };

export async function HeroStatsSection() {
  const totals = await loadTotals();
  const [podcasts, nominations, votes, speakers] = PODCAST_STAT_LABELS;
  return (
    <HeroStats
      votes={totals.votes}
      stats={[
        { n: totals.podcasts, label: podcasts },
        { n: totals.nominations, label: nominations },
        { n: totals.votes, label: votes },
        { n: totals.speakers, label: speakers },
      ]}
    />
  );
}

/** One state of the grid: the pool sorted and narrowed, first page unless `all`. A swap passes the pool it read. */
export async function PodcastsGridBody({ model, state, pool }: Props & { state: BrowseGridState<PodcastSortKey>; pool?: PodcastPool }) {
  const { podcasts } = pool ?? (await loadPool());
  const sorted = sortPodcasts(filterPodcasts(podcasts, { query: "", domains: state.domains }), state.sort);
  const narrowed = state.domains.length > 0;
  const visible = state.all || narrowed ? sorted : sorted.slice(0, LIMITS.gridPage);
  return (
    <BrowseGridBody
      state={state}
      title={podcastGridTitle(state.sort)}
      meta={gridResultCount(sorted.length, "show")}
      count={sorted.length}
      pageSize={LIMITS.gridPage}
      noun="shows"
    >
      <div className={s.grid}>
        {visible.map((pod) => (
          <PodcastGridCard key={pod.id} pod={pod} nominateHref={model.nominateShowHref(pod.slug)} facts={livePodcastGridFacts(pod)} />
        ))}
      </div>
    </BrowseGridBody>
  );
}

/** The top domains by real count, each a shelf in trending order, then the up-and-coming rail.
 *  The rails and their skeleton fit both read it. */
async function loadShelves() {
  const [{ podcasts, tags }, emerging] = await Promise.all([loadPool(), loadEmerging()]);
  const shelves = topTagsByCount(tags, LIMITS.shelfDomains)
    .map((tag) => ({ key: tag.slug, title: tag.label, rows: podcastShelfFor(podcasts, tag.slug, LIMITS.shelfMin) }))
    .filter((shelf) => shelf.rows.length > 0);
  if (emerging.length >= 3) shelves.push({ key: "up-and-coming", title: "Up-and-coming", rows: emerging });
  return shelves;
}

export async function PodcastsRails() {
  const shelves = await loadShelves();
  return (
    <div {...skeletonTarget("rails")}>
      {shelves.map(({ key, title, rows }) => (
        <Shelf key={key} title={title}>
          {rows.map((pod) => (
            <PodcastRailCard key={pod.id} pod={podcastRailCard(pod)} facts={livePodcastRailFacts(pod)} />
          ))}
        </Shelf>
      ))}
    </div>
  );
}

/** The top domain shelves and the up-and-coming rail: the skeleton's slots. */
const RAIL_SLOTS = LIMITS.shelfDomains + 1;

/** The reference page's rails (measured 2026-10-10): five domain shelves and the up-and-coming
 *  rail. The skeleton's defaults (what shows if the fit cannot read); the fit corrects them to the
 *  build's shelves. */
const RAIL_REFERENCE = [SHELF_CARD.podcastShort, SHELF_CARD.podcast, SHELF_CARD.podcast, SHELF_CARD.podcast, SHELF_CARD.podcastShort, SHELF_CARD.podcast];

export function PodcastsRailsSkeleton() {
  return <RailsSkeleton reference={RAIL_REFERENCE} slots={RAIL_SLOTS} />;
}

/** The rails' skeleton fit (`railsFit.tsx`): this build's shelves and their heights, a `<style>`. */
export async function RailsFitRegion() {
  const shelves = await loadShelves();
  const heights = shelves.map(({ rows }) => Math.max(...rows.map((pod) => railCardHeight("podcast", pod.name, podcastRailFactLines(pod)))));
  return <RailsFitStyle reference={RAIL_REFERENCE} slots={RAIL_SLOTS} heights={heights} />;
}

export function Suggest() {
  return (
    <section className={s.section}>
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>Not seeing a show?</h2>
      </div>
      <div className={s.showMoreRow}>
        <button type="button" className={s.btnSecondary} {...dialog("suggest-podcast")}>
          Suggest a podcast
        </button>
      </div>
    </section>
  );
}

export async function Closer({ model }: Props) {
  const pairs = await loadCloser();
  return <CloserBand pairs={pairs} startHref={model.startHref} pledgingUi={model.pledgingUi} want={liveNominationVotes} />;
}

export function CloserSkeleton({ model }: Props) {
  return <CloserBand pairs={[]} pending startHref={model.startHref} pledgingUi={model.pledgingUi} />;
}

/** For crawlers: the podcast-list and breadcrumb JSON-LD and an sr-only list of the most active shows. */
export async function CrawlerBlock() {
  const { podcasts } = await loadPool();
  const jsonLd = mergeJsonLdGraphs(
    podcasts.length > 0
      ? buildPodcastListJsonLd({
          siteUrl: SITE_URL,
          pageUrl: `${SITE_URL}/podcasts`,
          podcasts: podcasts.map((p) => ({ slug: p.slug, name: p.name, image_url: p.image, votes_count: p.votes, nominations_count: p.nominations })),
        })
      : { "@context": "https://schema.org" as const, "@graph": [] },
    buildBreadcrumbJsonLd({ crumbs: [{ name: "Home", url: SITE_URL }, { name: "Podcasts" }] }),
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }} />
      <div className="sr-only">
        <p>
          <strong>Browse the shows fans are shaping.</strong> Every podcast page on dLogos takes guest nominations and votes from fans.
        </p>
        <section aria-labelledby="top-shows-ssr">
          <h2 id="top-shows-ssr">Most active shows</h2>
          <ol>
            {podcasts.slice(0, 12).map((p) => (
              <li key={p.id}>
                <SiteLink href={p.href}>
                  {p.name}: {p.nominations} nominations, {p.votes} votes
                </SiteLink>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
