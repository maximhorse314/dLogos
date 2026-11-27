import { useCallback, useMemo, useState } from "react";
import { SiteFooter } from "@/components/footer/SiteFooter";
import s from "./explore.module.css";
import { ExploreHero } from "./ExploreHero";
// import { HeroVote } from "@/prototypes/delphi-landing/components/HeroVote";
import { ExploreToolbar } from "./ExploreToolbar";
import { ExploreNominationCard } from "./ExploreNominationCard";
import { Shelf } from "./Shelf";
import { PodcastRailCard, QuestionRailCard, SpeakerRailCard } from "./cards";
import { CloserBand } from "./CloserBand";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { useRemoteSearch } from "@/components/browse-delphi/useRemoteSearch";
import { PodcastGridCard, SpeakerGridCard } from "@/components/browse-delphi/cards";
import {
  dedupeRising,
  filterNominations,
  formatCount,
  gridCount,
  gridTitle,
  isNarrowed,
  shelfFor,
  sortNominations,
  toggleFacet,
  topTagsByCount,
} from "./exploreLogic";
import type { ExploreDelphiData, SortKey } from "./types";

const GRID_PAGE = 12;

/**
 * /explore in the landing page's design language. All state lives here: one
 * filter pipeline feeds the grid, the shelves and the rails, and every one of
 * them renders the SAME card (components/nomination/card) at one of two scales.
 *
 * THERE IS NO SIGNED-OUT PRE-GATE. Vote used to open an AuthenticationDialog
 * this component owned before the flow could start; it now opens the flow
 * directly and the flow asks for identity at the point it needs one — at the
 * commit, where the reader has already said what they want. One gate, in one
 * place, instead of a page-level one that had to be threaded into every card.
 */
export function ExploreDelphi({ data }: { data: ExploreDelphiData }) {
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<readonly string[]>([]);
  const [sort, setSort] = useState<SortKey>("trending");
  const [showAll, setShowAll] = useState(false);

  // Clears the narrowing filters only — sort is a plain toggle (Ankit), so
  // "Most voted" never summons Clear and clearing never resets it.
  const clearAll = useCallback(() => {
    setQuery("");
    setTags([]);
  }, []);

  /**
   * Explore searches EVERYTHING — nominations, shows and speakers — because it
   * is the page with no scope of its own. /podcasts and /speakers each search
   * only their own kind.
   */
  const remote = useRemoteSearch(query, "everything");
  const searching = remote.activeQuery !== "" || remote.isSearching;

  // Same seeding the browse pages use, so a show or speaker found here starts
  // the same flow it would there.
  const engage = useNominateFlow();
  const nominateOnShow = (pod: { id: string; name: string; slug: string; image: string | null }) =>
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialPodcast: {
        id: pod.id,
        name: pod.name,
        slug: pod.slug,
        image_url: pod.image ?? undefined,
      } as never,
    });
  const nominateForSpeaker = (sp: { name: string; xHandle: string; image: string | null }) =>
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      // Seed only what exists: an X-less speaker opens the picker unseeded
      // rather than fabricating a handle (the engage flow is handle-keyed).
      initialSpeaker: sp.xHandle
        ? ({
            x_handle: sp.xHandle,
            first_name: sp.name.split(" ")[0],
            last_name: sp.name.split(" ").slice(1).join(" ") || undefined,
            image_url: sp.image ?? undefined,
          } as never)
        : null,
    });

  const state = { sort, tags, query };
  const narrowed = isNarrowed(state);

  // "New" reads its own pool (real creation-date order) instead of re-ranking
  // the all-time-top-voted set — otherwise a genuinely new, low-vote
  // nomination could never surface under "New".
  const basePool = sort === "new" ? data.newest : data.nominations;
  const filtered = useMemo(
    () => filterNominations(basePool, { query, tags }),
    [basePool, query, tags],
  );
  const sorted = useMemo(() => sortNominations(filtered, sort), [filtered, sort]);
  // A narrowed set shows every match — paging a filtered list hides answers.
  // Server results arrive ranked by relevance; the sort segment is not applied
  // over them, since reordering relevance by vote count buries the exact match.
  const visible = searching ? remote.nominations : showAll || narrowed ? sorted : sorted.slice(0, GRID_PAGE);

  // Shelves keep a fixed trending order (rows within a shelf, not which
  // domains get one): they're browse furniture, and reordering them with the
  // grid's sort toggle makes the page churn.
  //
  // WHICH 3 domains get a shelf is picked by real nomination count
  // (topTagsByCount), not the toolbar's fixed FEATURED_DOMAINS prefix — a
  // domain with real data always wins a slot over an emptier one that merely
  // sorts earlier in the pill order.
  const shelves = useMemo(
    () =>
      topTagsByCount(data.tags, 3)
        .map((tag) => ({ tag, rows: shelfFor(data.nominations, tag.slug, "trending") }))
        .filter((shelf) => shelf.rows.length > 0),
    [data.tags, data.nominations],
  );

  const rising = useMemo(
    () =>
      dedupeRising(
        data.rising,
        data.nominations.slice(0, GRID_PAGE).map((n) => n.id),
      ),
    [data.rising, data.nominations],
  );

  return (
    <div className={s.root}>
      <ExploreHero />

      {/* The homepage's pair stage, mini (PairStage `mini`, HeroVote
          surface="explore"): the sockets rotate through real nominations with a
          Vote now. Off for now per review (2026-09-28); uncomment this and the
          HeroVote import to bring it back.
      <HeroVote surface="explore" /> */}

      <ExploreToolbar
        query={query}
        tags={tags}
        sort={sort}
        tagList={data.tags}
        active={narrowed}
        onQuery={setQuery}
        onToggleTag={(slug) => setTags((cur) => toggleFacet(cur, slug))}
        onClearTags={() => setTags([])}
        onSort={setSort}
        isSearching={remote.isSearching}
        onClear={clearAll}
      />

      <div className={s.container}>
        <section className={s.section}>
          <div className={s.sectionHeadRow}>
            <h2 className={s.sectionTitle}>{gridTitle(sort, query)}</h2>
            {/* Subtexts are stripped page-wide (Ankit); the count stays only
                while filtering, where it is feedback rather than furniture. */}
            {narrowed && (
              <span className={s.sectionMeta}>{gridCount(sorted.length, narrowed)}</span>
            )}
          </div>
          {visible.length === 0 ? (
            <div className={s.empty}>
              <p>Nothing matches. Try different words, or clear the filters.</p>
              <button type="button" className={s.clearBtn} onClick={clearAll}>
                Clear filters
              </button>
            </div>
          ) : (
            <div className={`${s.grid} ${s.gridNom}`}>
              {visible.map((n) => (
                <ExploreNominationCard
                  key={n.id}
                  nomination={n}
                  surface="explore"
                  activityAsOf={data.activityAsOf}
                />
              ))}
            </div>
          )}
          {/* Explore is the everything page, so a query also surfaces shows and
              speakers, not just nominations. Rendered as their own sections so
              a reader is never guessing what kind of thing a card is. */}
          {searching && remote.podcasts.length > 0 && (
            <div className={s.section} data-search-shows>
              <div className={s.sectionHeadRow}>
                <h2 className={s.sectionTitle}>Shows</h2>
              </div>
              <div className={s.grid}>
                {remote.podcasts.map((pod) => (
                  <PodcastGridCard
                    key={pod.id}
                    pod={pod}
                    onNominate={() => nominateOnShow(pod)}
                  />
                ))}
              </div>
            </div>
          )}

          {searching && remote.speakers.length > 0 && (
            <div className={s.section} data-search-speakers>
              <div className={s.sectionHeadRow}>
                <h2 className={s.sectionTitle}>Speakers</h2>
              </div>
              <div className={s.grid}>
                {remote.speakers.map((sp) => (
                  <SpeakerGridCard
                    key={sp.id}
                    speaker={sp}
                    onNominate={() => nominateForSpeaker(sp)}
                  />
                ))}
              </div>
            </div>
          )}

          {!narrowed && !showAll && sorted.length > GRID_PAGE && (
            <div className={s.showMoreRow}>
              <button type="button" className={s.btnSecondary} onClick={() => setShowAll(true)}>
                Show all {formatCount(sorted.length)} nominations
              </button>
            </div>
          )}
        </section>

        {!narrowed &&
          shelves.map(({ tag, rows }) => (
            <Shelf key={tag.slug} title={tag.label}>
              {rows.map((n) => (
                <ExploreNominationCard
                  key={n.id}
                  nomination={n}
                  size="rail"
                  surface="explore_rail"
                  activityAsOf={data.activityAsOf}
                />
              ))}
            </Shelf>
          ))}

        {!narrowed && (
          <>
            {data.podcasts.length >= 3 && (
              <Shelf title="Up-and-coming podcasts">
                {data.podcasts.map((pod) => (
                  <PodcastRailCard key={pod.id} pod={pod} />
                ))}
              </Shelf>
            )}
            {data.speakers.length >= 3 && (
              <Shelf title="Emerging voices">
                {data.speakers.map((speaker) => (
                  <SpeakerRailCard key={speaker.handle} speaker={speaker} />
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
                    activityAsOf={data.activityAsOf}
                  />
                ))}
              </Shelf>
            )}
            {data.questions.length >= 3 && (
              <Shelf title="Top questions">
                {data.questions.map((q) => (
                  <QuestionRailCard key={q.id} question={q} />
                ))}
              </Shelf>
            )}
          </>
        )}
      </div>

      <CloserBand pairs={data.nominations.slice(0, 6)} />

      <div className={s.footerWrap}>
        <SiteFooter />
      </div>
      {engage.modal}
    </div>
  );
}
