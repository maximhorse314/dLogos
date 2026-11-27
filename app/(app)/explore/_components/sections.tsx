import s from "@/app/_shared/styles/explore.module.css";
import type { SortKey } from "@/lib/explore/types";
import { SITE_URL } from "@/lib/seo";
import { buildPodcastListJsonLd, buildWebSiteJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { EXPLORE_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { dedupeRising, filterNominations, gridCount, gridTitle, shelfFor, sortNominations, topTagsByCount } from "@/app/_shared/lib/browseLogic";
import type { BrowsePageModel } from "@/app/_shared/lib/browsePageModel";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { BrowseGridBody, type BrowseGridState } from "@/app/_shared/sections/browse/Grid";
import { ExploreNominationCard } from "@/app/_shared/sections/browse/ExploreNominationCard";
import { PodcastRailCard, podcastRailFactLines, QuestionRailCard, SpeakerRailCard, speakerRailFactLines } from "@/app/_shared/sections/browse/RailCards";
import { SHELF_CARD, Shelf, railCardHeight } from "@/app/_shared/sections/browse/Shelf";
import { RailsFitStyle, RailsSkeleton } from "@/app/_shared/sections/browse/railsFit";
import { CloserBand } from "@/app/_shared/sections/browse/CloserBand";
import { speakerRailCard } from "@/app/_shared/lib/browseCards";
import {
  liveNominationNumbers,
  liveNominationVotes,
  livePodcastRailFacts,
  liveQuestionVotes,
  liveSpeakerRailFacts,
} from "@/app/_shared/sections/browse/live";
import { loadPodcasts, loadPools, loadQuestions, loadSpeakers } from "../_lib/loaders";

/**
 * /EXPLORE'S SECTIONS (`components/explore-delphi/ExploreDelphi.tsx`, as Server Components).
 * Each renders from the deploy-tier reads (`_lib/loaders.ts`); every card's numbers are a live
 * hole. The grid renders one state (`ExploreGridBody`, also the grid action's body); the rails
 * are one region (`ExploreRails`), drawn only when they have rows.
 */

type Props = { model: BrowsePageModel };

/** One state of the grid: the pool for its sort, narrowed to its domains, first page unless `all`. */
export async function ExploreGridBody({ model, state }: Props & { state: BrowseGridState<SortKey> }) {
  const pools = await loadPools();
  // "New" reads its own pool (real first-vote order), not a re-rank of the top-voted set.
  const pool = state.sort === "new" ? pools.newest : pools.nominations;
  const sorted = sortNominations(filterNominations(pool, { query: "", tags: state.domains }), state.sort);
  const narrowed = state.domains.length > 0;
  const visible = state.all || narrowed ? sorted : sorted.slice(0, LIMITS.gridPage);
  return (
    <BrowseGridBody
      state={state}
      title={gridTitle(state.sort)}
      meta={gridCount(sorted.length, narrowed)}
      count={sorted.length}
      pageSize={LIMITS.gridPage}
      noun="nominations"
    >
      <div className={`${s.grid} ${s.gridNom}`}>
        {visible.map((n) => (
          <ExploreNominationCard
            key={n.id}
            nomination={n}
            surface="explore"
            returnTo={model.pagePath}
            pledgingUi={model.pledgingUi}
            live={liveNominationNumbers(n, { pledgingUi: model.pledgingUi })}
          />
        ))}
      </div>
    </BrowseGridBody>
  );
}

/** The rails' rows, in order: the top domain shelves, shows, people, rising, questions; a rail
 *  without enough rows is empty and not drawn. The rails and their skeleton fit both read it. */
async function loadRails() {
  const [pools, podcasts, speakers, questions] = await Promise.all([loadPools(), loadPodcasts(), loadSpeakers(), loadQuestions()]);
  return {
    tagShelves: topTagsByCount(pools.tags, LIMITS.shelfDomains)
      .map((tag) => ({ tag, rows: shelfFor(pools.nominations, tag.slug, "trending", LIMITS.shelfMin) }))
      .filter((shelf) => shelf.rows.length > 0),
    podcasts: podcasts.length >= 3 ? podcasts : [],
    speakers: speakers.length >= 3 ? speakers : [],
    rising: dedupeRising(
      pools.rising,
      pools.nominations.slice(0, LIMITS.gridPage).map((n) => n.id),
    ),
    questions: questions.length >= 3 ? questions : [],
  };
}

export async function ExploreRails({ model }: Props) {
  const { tagShelves, podcasts, speakers, rising, questions } = await loadRails();
  const rail = { size: "rail" as const, pledgingUi: model.pledgingUi };
  return (
    <div {...skeletonTarget("rails")}>
      {tagShelves.map(({ tag, rows }) => (
        <Shelf key={tag.slug} title={tag.label}>
          {rows.map((n) => (
            <ExploreNominationCard
              key={n.id}
              nomination={n}
              size="rail"
              surface="explore_rail"
              returnTo={model.pagePath}
              pledgingUi={model.pledgingUi}
              live={liveNominationNumbers(n, rail)}
            />
          ))}
        </Shelf>
      ))}
      {podcasts.length > 0 && (
        <Shelf title="Up-and-coming podcasts">
          {podcasts.map((pod) => (
            <PodcastRailCard key={pod.id} pod={pod} facts={livePodcastRailFacts({ id: pod.id, nominations: pod.nominations, votes: pod.votes, votes30d: pod.votesPeriod })} />
          ))}
        </Shelf>
      )}
      {speakers.length > 0 && (
        <Shelf title="Emerging voices">
          {speakers.map((speaker) => (
            <SpeakerRailCard key={speaker.id} speaker={speakerRailCard(speaker)} facts={liveSpeakerRailFacts({ id: speaker.id, votes: speaker.votes, votes7d: speaker.votes7d, votes30d: speaker.votes30d ?? 0 })} />
          ))}
        </Shelf>
      )}
      {rising.length > 0 && (
        <Shelf title="Rising this month">
          {rising.map((n) => (
            <ExploreNominationCard
              key={n.id}
              nomination={n}
              size="rail"
              surface="explore_rail"
              voteSuffix="this month"
              returnTo={model.pagePath}
              pledgingUi={model.pledgingUi}
              live={liveNominationNumbers(n, { ...rail, window: "30d", voteSuffix: "this month" })}
            />
          ))}
        </Shelf>
      )}
      {questions.length > 0 && (
        <Shelf title="Top questions">
          {questions.map((q) => (
            <QuestionRailCard key={q.id} question={q} votes={liveQuestionVotes(q)} />
          ))}
        </Shelf>
      )}
    </div>
  );
}

/** Every rail a full page renders: the domain shelves, shows, people, rising, questions. */
const RAIL_SLOTS = LIMITS.shelfDomains + 4;

/** The reference page's rails (staging, 2026-10-15), all of them: the skeleton's defaults; the
 *  fit corrects them to the build's rails. */
const RAIL_REFERENCE = [
  ...Array.from({ length: LIMITS.shelfDomains }, () => SHELF_CARD.nomination),
  SHELF_CARD.podcast,
  SHELF_CARD.speaker,
  SHELF_CARD.nomination,
  SHELF_CARD.question,
];

export function ExploreRailsSkeleton() {
  return <RailsSkeleton reference={RAIL_REFERENCE} slots={RAIL_SLOTS} />;
}

/** The rails' skeleton fit (`railsFit.tsx`): this build's rails and their heights, a `<style>`.
 *  A nomination rail's cards have one height; the questions rail is taken at its measured
 *  height (a three-line question, `SHELF_CARD.question`). */
export async function RailsFitRegion() {
  const { tagShelves, podcasts, speakers, rising, questions } = await loadRails();
  const tallest = (heights: number[]) => (heights.length > 0 ? [Math.max(...heights)] : []);
  const heights = [
    ...tagShelves.map(() => SHELF_CARD.nomination.height),
    ...tallest(podcasts.map((pod) => railCardHeight("podcast", pod.name, podcastRailFactLines({ votes30d: pod.votesPeriod })))),
    ...tallest(speakers.map((sp) => railCardHeight("speaker", sp.name, speakerRailFactLines({ votes: sp.votes, votes30d: sp.votes30d ?? 0 })))),
    ...(rising.length > 0 ? [SHELF_CARD.nomination.height] : []),
    ...(questions.length > 0 ? [SHELF_CARD.question.height] : []),
  ];
  return <RailsFitStyle reference={RAIL_REFERENCE} slots={RAIL_SLOTS} heights={heights} />;
}

export async function Closer({ model }: Props) {
  const pools = await loadPools();
  return <CloserBand pairs={pools.nominations.slice(0, LIMITS.closer)} startHref={model.startHref} pledgingUi={model.pledgingUi} want={liveNominationVotes} />;
}

export function CloserSkeleton({ model }: Props) {
  return <CloserBand pairs={[]} pending startHref={model.startHref} pledgingUi={model.pledgingUi} />;
}

/**
 * For crawlers: the WebSite + podcast-list JSON-LD and an sr-only list of the rising nominations
 * (the Pages route's block). Its links are `SiteLink`s, so a screen reader's tap is a soft
 * navigation.
 */
export async function CrawlerBlock() {
  const [pools, podcasts] = await Promise.all([loadPools(), loadPodcasts()]);
  const jsonLd = mergeJsonLdGraphs(
    buildWebSiteJsonLd({ siteUrl: SITE_URL }),
    podcasts.length > 0
      ? buildPodcastListJsonLd({
          siteUrl: SITE_URL,
          pageUrl: `${SITE_URL}/explore`,
          podcasts: podcasts.map((p) => ({ slug: p.slug, name: p.name, image_url: p.image, votes_count: p.votes, nominations_count: p.nominations })),
          pageName: "Explore podcast nominations on dLogos",
          pageDescription: "Discover rising nominations and the fastest-climbing guests fans want podcasts to cover.",
        })
      : { "@context": "https://schema.org" as const, "@graph": [] },
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }} />
      <div className="sr-only">
        <p>
          <strong>Explore the conversations fans want next.</strong> Discover rising nominations and the fastest-climbing guests fans want
          podcasts to cover next.
        </p>
        <section aria-labelledby="rising-nominations-ssr">
          <h2 id="rising-nominations-ssr">Rising nominations</h2>
          <ol>
            {pools.rising.slice(0, 12).map((n) => (
              <li key={n.id}>
                <SiteLink href={n.href}>
                  {n.guest} on {n.podcast}: {n.votes} votes this month
                </SiteLink>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
