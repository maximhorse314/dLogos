import s from "@/app/_shared/styles/explore.module.css";
import type { ExploreNomination, SortKey } from "@/lib/explore/types";
import { SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd, buildNominationListJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { NOMINATIONS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import { filterNominations, gridCount, gridTitle } from "@/app/_shared/lib/browseLogic";
import type { BrowsePageModel } from "@/app/_shared/lib/browsePageModel";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { HeroStats } from "@/app/_shared/sections/browse/HeroStats";
import { BrowseGridBody, type BrowseGridState } from "@/app/_shared/sections/browse/Grid";
import { ExploreNominationCard } from "@/app/_shared/sections/browse/ExploreNominationCard";
import { CardMotion } from "@/app/_shared/sections/nominationCard/islands/CardMotion";
import { QuestionRailCard } from "@/app/_shared/sections/browse/RailCards";
import { SHELF_CARD, Shelf } from "@/app/_shared/sections/browse/Shelf";
import { RailsFitStyle, RailsSkeleton } from "@/app/_shared/sections/browse/railsFit";
import { CloserBand } from "@/app/_shared/sections/browse/CloserBand";
import { liveNominationNumbers, liveNominationVotes, liveQuestionVotes } from "@/app/_shared/sections/browse/live";
import { loadPools, loadQuestions, loadTotals, POOL_FOR_SORT } from "../_lib/loaders";
import { NOMINATION_STAT_LABELS } from "../_lib/pageModel";
import { nominationRails } from "../_lib/rails";

/**
 * /NOMINATIONS' SECTIONS, Server Components over the shared browse parts (/explore's grid card,
 * /podcasts' and /speakers' hero counters), each rendered from the deploy-tier reads
 * (`_lib/loaders.ts`); every card's numbers are a live hole.
 */

type Props = { model: BrowsePageModel };

export async function HeroStatsSection() {
  const totals = await loadTotals();
  const [nominations, votes, speakers, podcasts] = NOMINATION_STAT_LABELS;
  return (
    <HeroStats
      votes={totals.votes}
      stats={[
        { n: totals.nominations, label: nominations },
        { n: totals.votes, label: votes },
        { n: totals.speakers, label: speakers },
        { n: totals.podcasts, label: podcasts },
      ]}
    />
  );
}

/** One state of the grid: its sort's own ranking, narrowed to its domains (never re-sorted), first page unless `all`. */
export async function NominationsGridBody({ model, state }: Props & { state: BrowseGridState<SortKey> }) {
  const pools = await loadPools();
  const rows = filterNominations(pools[POOL_FOR_SORT[state.sort]], { query: "", tags: state.domains });
  const narrowed = state.domains.length > 0;
  const visible = state.all || narrowed ? rows : rows.slice(0, LIMITS.gridPage);
  return (
    <BrowseGridBody state={state} title={gridTitle(state.sort)} meta={gridCount(rows.length, narrowed)} count={rows.length} pageSize={LIMITS.gridPage} noun="nominations">
      <CardMotion>
        <div className={`${s.grid} ${s.gridNom}`}>
          {visible.map((n) => (
            <ExploreNominationCard
              key={n.id}
              nomination={n}
              surface="nominations"
              returnTo={model.pagePath}
              pledgingUi={model.pledgingUi}
              live={liveNominationNumbers(n, { pledgingUi: model.pledgingUi })}
            />
          ))}
        </div>
      </CardMotion>
    </BrowseGridBody>
  );
}

/** The rails' rows (`_lib/rails.ts`), from the page's reads. */
async function loadRails() {
  const [pools, questions] = await Promise.all([loadPools(), loadQuestions()]);
  return nominationRails(pools, questions);
}

export async function NominationsRails({ model }: Props) {
  const { tagShelves, fresh, questions } = await loadRails();
  const rail = { size: "rail" as const, pledgingUi: model.pledgingUi };
  const railCard = (n: ExploreNomination) => (
    <ExploreNominationCard
      key={n.id}
      nomination={n}
      size="rail"
      surface="nominations_rail"
      returnTo={model.pagePath}
      pledgingUi={model.pledgingUi}
      live={liveNominationNumbers(n, rail)}
    />
  );
  // Animations only on the cards in view (`CardMotion`): ~100 rail cards ran them all (QA F1).
  return (
    <CardMotion>
      <div {...skeletonTarget("rails")}>
        {tagShelves.map(({ tag, rows }) => (
          <Shelf key={tag.slug} title={tag.label}>
            {rows.map(railCard)}
          </Shelf>
        ))}
        {fresh.length > 0 && <Shelf title="New nominations">{fresh.map(railCard)}</Shelf>}
        {questions.length > 0 && (
          <Shelf title="Top questions">
            {questions.map((q) => (
              <QuestionRailCard key={q.id} question={q} votes={liveQuestionVotes(q)} />
            ))}
          </Shelf>
        )}
      </div>
    </CardMotion>
  );
}

/** Every rail a full page renders: the domain shelves, new nominations, questions. */
const RAIL_SLOTS = LIMITS.shelfDomains + 2;

/** Every rail shown: the skeleton's defaults (what shows if the fit cannot read); the fit
 *  corrects them to the build's rails. */
const RAIL_REFERENCE = [...Array.from({ length: LIMITS.shelfDomains }, () => SHELF_CARD.nomination), SHELF_CARD.nomination, SHELF_CARD.question];

export function NominationsRailsSkeleton() {
  return <RailsSkeleton reference={RAIL_REFERENCE} slots={RAIL_SLOTS} />;
}

/** The rails' skeleton fit (`railsFit.tsx`): this build's rails and their heights, a `<style>`.
 *  A nomination rail's cards have one height; the questions rail is taken at its measured height
 *  (a three-line question, `SHELF_CARD.question`). */
export async function RailsFitRegion() {
  const { tagShelves, fresh, questions } = await loadRails();
  const heights = [
    ...tagShelves.map(() => SHELF_CARD.nomination.height),
    ...(fresh.length > 0 ? [SHELF_CARD.nomination.height] : []),
    ...(questions.length > 0 ? [SHELF_CARD.question.height] : []),
  ];
  return <RailsFitStyle reference={RAIL_REFERENCE} slots={RAIL_SLOTS} heights={heights} />;
}

export async function Closer({ model }: Props) {
  const pools = await loadPools();
  return <CloserBand pairs={pools.most.slice(0, LIMITS.closer)} startHref={model.startHref} pledgingUi={model.pledgingUi} want={liveNominationVotes} />;
}

export function CloserSkeleton({ model }: Props) {
  return <CloserBand pairs={[]} pending startHref={model.startHref} pledgingUi={model.pledgingUi} />;
}

/** For crawlers: the nomination-list and breadcrumb JSON-LD and an sr-only list of the most voted nominations. */
export async function CrawlerBlock() {
  const pools = await loadPools();
  if (pools.trending.length === 0 && pools.most.length === 0) return null;
  const listed = pools.trending.length > 0 ? pools.trending : pools.most;
  const jsonLd = mergeJsonLdGraphs(
    buildNominationListJsonLd({ siteUrl: SITE_URL, pageUrl: `${SITE_URL}/nominations`, nominations: listed.slice(0, 20) }),
    buildBreadcrumbJsonLd({ crumbs: [{ name: "Home", url: SITE_URL }, { name: "Nominations" }] }),
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }} />
      <div className="sr-only">
        <p>
          <strong>The conversations fans are asking for.</strong> Each nomination on dLogos is a guest fans want on a podcast,
          ranked by their votes.
        </p>
        <section aria-labelledby="top-nominations-ssr">
          <h2 id="top-nominations-ssr">Most voted nominations</h2>
          <ol>
            {pools.most.slice(0, 12).map((n) => (
              <li key={n.id}>
                <SiteLink href={n.href}>
                  {n.guest} on {n.podcast}: {n.votes} votes
                </SiteLink>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
