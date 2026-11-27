import s from "@/app/_shared/styles/explore.module.css";
import type { BrowseSpeaker, SpeakerSortKey } from "@/lib/browse/types";
import type { ExploreNomination } from "@/lib/explore/types";
import { CATEGORIES } from "@/constants/categories";
import { SITE_URL } from "@/lib/seo";
import { buildBreadcrumbJsonLd, buildSpeakerListJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { SPEAKERS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import { deriveDomainPills, domainShelves, filterSpeakers, gridResultCount, sortSpeakers, speakerGridTitle } from "@/app/_shared/lib/browseLogic";
import type { BrowsePageModel } from "@/app/_shared/lib/browsePageModel";
import { speakerRailCard } from "@/app/_shared/lib/browseCards";
import { dialog } from "@/app/_shared/primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { HeroStats } from "@/app/_shared/sections/browse/HeroStats";
import { BrowseGridBody, type BrowseGridState } from "@/app/_shared/sections/browse/Grid";
import { SpeakerGridCard } from "@/app/_shared/sections/browse/GridCards";
import { SpeakerRailCard, speakerRailFactLines } from "@/app/_shared/sections/browse/RailCards";
import { ExploreNominationCard } from "@/app/_shared/sections/browse/ExploreNominationCard";
import { SHELF_CARD, Shelf, railCardHeight } from "@/app/_shared/sections/browse/Shelf";
import { RailsFitStyle, RailsSkeleton } from "@/app/_shared/sections/browse/railsFit";
import { CloserBand } from "@/app/_shared/sections/browse/CloserBand";
import { GridCategories } from "@/app/_shared/sections/browse/islands/GridControls";
import { liveNominationNumbers, liveNominationVotes, liveSpeakerGridFacts, liveSpeakerRailFacts } from "@/app/_shared/sections/browse/live";
import { loadCloser, loadHottest, loadSpeakers, loadTotals, loadTrending } from "../_lib/loaders";
import { SPEAKER_STAT_LABELS } from "../_lib/pageModel";

/**
 * /SPEAKERS' SECTIONS (`components/browse-delphi/SpeakersBrowse.tsx`, as Server Components),
 * each rendered from the deploy-tier reads (`_lib/loaders.ts`); every card's numbers are a live
 * hole.
 */

type Props = { model: BrowsePageModel };

export async function HeroStatsSection() {
  const totals = await loadTotals();
  const [speakers, votes, nominations, podcasts] = SPEAKER_STAT_LABELS;
  return (
    <HeroStats
      votes={totals.votes}
      stats={[
        { n: totals.speakers, label: speakers },
        { n: totals.votes, label: votes },
        { n: totals.nominations, label: nominations },
        { n: totals.podcasts, label: podcasts },
      ]}
    />
  );
}

/** The category menu's options come from the loaded speakers (hidden when they carry none). */
export async function Categories() {
  return <GridCategories options={deriveDomainPills(await loadSpeakers()).map(({ key, label }) => ({ key, label }))} />;
}

/** The category pill while the speakers stream. */
export function CategoriesSkeleton() {
  return (
    <div className={s.catDrop}>
      <Bone className="h-9 w-32 rounded-full" />
    </div>
  );
}

const speakerFacts = (sp: BrowseSpeaker) => liveSpeakerGridFacts({ id: sp.id, votes: sp.votes, votes7d: sp.votes7d, votes30d: sp.votes30d ?? 0 }, sp.followers);
const railFacts = (sp: BrowseSpeaker) => liveSpeakerRailFacts({ id: sp.id, votes: sp.votes, votes7d: sp.votes7d, votes30d: sp.votes30d ?? 0 });

/** One state of the grid: the pool sorted and narrowed, first page unless `all`. */
export async function SpeakersGridBody({ model, state }: Props & { state: BrowseGridState<SpeakerSortKey> }) {
  const speakers = await loadSpeakers();
  const sorted = sortSpeakers(filterSpeakers(speakers, { query: "", domains: state.domains }), state.sort);
  const narrowed = state.domains.length > 0;
  const visible = state.all || narrowed ? sorted : sorted.slice(0, LIMITS.gridPage);
  return (
    <BrowseGridBody
      state={state}
      title={speakerGridTitle(state.sort)}
      meta={gridResultCount(sorted.length, "speaker")}
      count={sorted.length}
      pageSize={LIMITS.gridPage}
      noun="speakers"
    >
      <div className={s.grid}>
        {visible.map((speaker) => (
          <SpeakerGridCard key={speaker.id} speaker={speaker} nominateHref={model.nominateSpeakerHref(speaker.slug)} facts={speakerFacts(speaker)} />
        ))}
      </div>
    </BrowseGridBody>
  );
}

type SpeakerShelf =
  | { kind: "speakers"; title: string; rows: BrowseSpeaker[] }
  | { kind: "nominations"; title: string; rows: ExploreNomination[] };

/** Every shelf a category can earn, plus trending and where they're wanted: the skeleton's slots. */
const RAIL_SLOTS = 2 + new Set(CATEGORIES.map((c) => c.domain)).size;

/** The shelves, in order: trending this week, where they're wanted (this month's hottest
 *  nominations), then a shelf per category. The rails and their skeleton fit both read it. */
async function loadShelves(): Promise<SpeakerShelf[]> {
  const [speakers, trending, hottest] = await Promise.all([loadSpeakers(), loadTrending(), loadHottest()]);
  const shelves: SpeakerShelf[] = [];
  if (trending.length >= 3) shelves.push({ kind: "speakers", title: "Trending this week", rows: trending });
  if (hottest.length >= 3) shelves.push({ kind: "nominations", title: "Where they're wanted", rows: hottest });
  for (const { domain, rows } of domainShelves(speakers)) shelves.push({ kind: "speakers", title: domain, rows });
  return shelves;
}

/** A shelf's card height: its tallest card. */
function shelfCardHeight(shelf: SpeakerShelf): number {
  if (shelf.kind === "nominations") return SHELF_CARD.nomination.height;
  return Math.max(...shelf.rows.map((sp) => railCardHeight("speaker", sp.name, speakerRailFactLines({ votes: sp.votes, votes30d: sp.votes30d ?? 0 }))));
}

export async function SpeakersRails({ model }: Props) {
  const shelves = await loadShelves();
  return (
    <div {...skeletonTarget("rails")}>
      {shelves.map((shelf) =>
        shelf.kind === "speakers" ? (
          <Shelf key={shelf.title} title={shelf.title}>
            {shelf.rows.map((speaker) => (
              <SpeakerRailCard key={speaker.id} speaker={speakerRailCard(speaker)} facts={railFacts(speaker)} />
            ))}
          </Shelf>
        ) : (
          <Shelf key={shelf.title} title={shelf.title}>
            {shelf.rows.map((n) => (
              <ExploreNominationCard
                key={n.id}
                nomination={n}
                size="rail"
                surface="speakers_rail"
                voteSuffix="this month"
                returnTo={model.pagePath}
                pledgingUi={model.pledgingUi}
                live={liveNominationNumbers(n, { size: "rail", window: "30d", voteSuffix: "this month", pledgingUi: model.pledgingUi })}
              />
            ))}
          </Shelf>
        ),
      )}
    </div>
  );
}

/** The reference page's rails (measured 2026-10-10): trending, where they're wanted, then seven
 *  category shelves. The skeleton's defaults (what shows if the fit cannot read); the fit corrects
 *  them to the build's shelves (eleven on 2026-10-15). */
const RAIL_REFERENCE = [
  SHELF_CARD.speaker,
  SHELF_CARD.nomination,
  SHELF_CARD.speakerShort,
  SHELF_CARD.speakerShort,
  SHELF_CARD.speaker,
  SHELF_CARD.speakerShort,
  SHELF_CARD.speaker,
  SHELF_CARD.speakerOneLine,
  SHELF_CARD.speakerOneLine,
];

export function SpeakersRailsSkeleton() {
  return <RailsSkeleton reference={RAIL_REFERENCE} slots={RAIL_SLOTS} />;
}

/** The rails' skeleton fit (`railsFit.tsx`): this build's shelves and their heights, a `<style>`. */
export async function RailsFitRegion() {
  const shelves = await loadShelves();
  return <RailsFitStyle reference={RAIL_REFERENCE} slots={RAIL_SLOTS} heights={shelves.map(shelfCardHeight)} />;
}

export function AddSpeaker() {
  return (
    <section className={s.section}>
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>Don&apos;t see a speaker?</h2>
      </div>
      <div className={s.showMoreRow}>
        <button type="button" className={s.btnSecondary} {...dialog("suggest-speaker")}>
          Add a speaker
        </button>
      </div>
    </section>
  );
}

const closerProps = { ghostHref: "/podcasts", ghostLabel: "Browse podcasts" };

export async function Closer({ model }: Props) {
  const pairs = await loadCloser();
  return <CloserBand pairs={pairs} startHref={model.startHref} pledgingUi={model.pledgingUi} want={liveNominationVotes} {...closerProps} />;
}

export function CloserSkeleton({ model }: Props) {
  return <CloserBand pairs={[]} pending startHref={model.startHref} pledgingUi={model.pledgingUi} {...closerProps} />;
}

/** For crawlers: the speaker-list and breadcrumb JSON-LD and an sr-only list of the most requested speakers. */
export async function CrawlerBlock() {
  const speakers = await loadSpeakers();
  if (speakers.length === 0) return null;
  const jsonLd = mergeJsonLdGraphs(
    buildSpeakerListJsonLd({
      siteUrl: SITE_URL,
      pageUrl: `${SITE_URL}/speakers`,
      speakers: speakers.slice(0, 20).map((sp) => ({ x_handle: sp.xHandle, display_name: sp.name, image_url: sp.image, votes_count: sp.votes })),
    }),
    buildBreadcrumbJsonLd({ crumbs: [{ name: "Home", url: SITE_URL }, { name: "Speakers" }] }),
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }} />
      <div className="sr-only">
        <p>
          <strong>The voices fans want to hear.</strong> Speakers on dLogos are nominated by fans onto the podcasts they should appear on.
        </p>
        <section aria-labelledby="top-speakers-ssr">
          <h2 id="top-speakers-ssr">Most requested speakers</h2>
          <ol>
            {speakers.slice(0, 12).map((sp) => (
              <li key={sp.id}>
                <SiteLink href={sp.href}>
                  {sp.name}: {sp.votes} votes
                </SiteLink>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
