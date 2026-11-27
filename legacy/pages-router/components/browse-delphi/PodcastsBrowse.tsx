import { useEffect, useMemo, useRef, useState } from "react";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { useAuthState } from "@/hooks/useAuthState";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { SuggestPodcastModal } from "@/components/podcast/SuggestPodcastModal";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import s from "@/components/explore-delphi/explore.module.css";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import { Shelf } from "@/components/explore-delphi/Shelf";
import { PodcastRailCard } from "@/components/explore-delphi/cards";
import { CloserBand } from "@/components/explore-delphi/CloserBand";
import { BrowseToolbar } from "./BrowseToolbar";
import { useRemoteSearch } from "./useRemoteSearch";
import { PodcastGridCard } from "./cards";
import {
  filterPodcasts,
  formatCount,
  gridResultCount,
  podcastGridTitle,
  podcastShelfFor,
  sortPodcasts,
  toggleFacet,
  topTagsByCount,
} from "./browseLogic";
import type { BrowsePodcast, PodcastSortKey, PodcastsBrowseData } from "./types";

const GRID_PAGE = 12;
/** The N domains with the most real matches become shelves — the /explore
 *  precedent (3 there), doubled here for the browse page's density. */
const SHELF_DOMAINS = 5;

const SORT_OPTIONS = [
  ["trending", "Trending"],
  ["most", "Most voted"],
  ["nominated", "Most nominated"],
] as const;

/** BrowsePodcast → the explore rail-card shape (votesPeriod = 30-day count). */
function toRailPod(p: BrowsePodcast) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    image: p.image,
    nominations: p.nominations,
    votes: p.votes,
    votesPeriod: p.votes30d,
    href: p.href,
  };
}

/**
 * /podcasts in the delphi register: hero + counters, search/domain-pill/sort
 * toolbar, grid of show cards, the top 5 domains-by-count shelves (the
 * /explore precedent, doubled), the up-and-coming rail, closer band, delphi
 * footer. One filter pipeline feeds grid and pills; shelves keep a fixed
 * trending order within each shelf (browse furniture — the explore
 * precedent), but which domains get a shelf is picked by real data.
 */
export function PodcastsBrowse({ data }: { data: PodcastsBrowseData }) {
  const { userInfo, userSignedIn, isLoaded } = useAuthState();
  const engage = useNominateFlow();
  const trackedRef = useRef(false);

  const [query, setQuery] = useState("");
  const [domains, setDomains] = useState<readonly string[]>([]);
  const [sort, setSort] = useState<PodcastSortKey>("trending");
  const [showAll, setShowAll] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  useEffect(() => {
    if (trackedRef.current || !isLoaded) return;
    captureEvent(ANALYTICS_EVENTS.podcasts.pageView, {
      source: "direct_navigation",
      user_signed_in: userSignedIn,
      user_id: userInfo?.id || null,
    });
    trackedRef.current = true;
  }, [isLoaded, userSignedIn, userInfo?.id]);

  const nominateOn = (pod: BrowsePodcast) =>
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialPodcast: {
        id: pod.id,
        name: pod.name,
        slug: pod.slug,
        image_url: pod.image ?? undefined,
      } as any,
    });

  const narrowed = domains.length > 0 || query.trim().length > 0;

  /**
   * A typed query goes to Elasticsearch rather than filtering the page's own
   * payload. Filtering could only ever narrow the first N shows the loader
   * happened to fetch, so a real show that was not in it did not exist as far
   * as this page was concerned.
   *
   * Only podcasts here: this is the podcasts page.
   */
  const remote = useRemoteSearch(query, "podcasts");
  const searching = remote.activeQuery !== "" || remote.isSearching;

  const filtered = useMemo(
    () => filterPodcasts(data.podcasts, { query, domains }),
    [data.podcasts, query, domains],
  );
  const sorted = useMemo(() => sortPodcasts(filtered, sort), [filtered, sort]);

  // Server results come back ranked by relevance, so the sort segment is not
  // applied over them — reordering a relevance ranking by vote count would bury
  // the exact match the reader typed.
  const visible = searching
    ? remote.podcasts
    : showAll || narrowed
      ? sorted
      : sorted.slice(0, GRID_PAGE);

  // Rows within a shelf keep a fixed trending order regardless of the grid's
  // active sort — same "browse furniture" rule as /explore. WHICH domains
  // get a shelf is picked by real nomination count (topTagsByCount), so an
  // emptier domain higher in the toolbar's fixed pill order can't crowd out
  // one that actually has data.
  const shelves = useMemo(
    () =>
      topTagsByCount(data.tags, SHELF_DOMAINS)
        .map((tag) => ({ tag, rows: podcastShelfFor(data.podcasts, tag.slug) }))
        .filter((shelf) => shelf.rows.length > 0),
    [data.tags, data.podcasts],
  );

  const stats = [
    { n: data.totals.podcasts, label: "Podcasts" },
    { n: data.totals.nominations, label: "Nominations" },
    { n: data.totals.votes, label: "Votes cast" },
    { n: data.totals.speakers, label: "Speakers" },
  ];

  return (
    <div className={s.root}>
      <section className={s.hero}>
        <ArcPattern className={s.heroArcs} size={430} />
        <div className={`${s.container} ${s.heroInner}`}>
          <h1 className={s.heroTitle}>Browse the shows fans are shaping</h1>
          {data.totals.votes > 0 && (
            <div className={s.heroStats}>
              {stats.map((stat) => (
                <div key={stat.label}>
                  <div className={s.statN}>{formatCount(stat.n)}</div>
                  <div className={s.statL}>{stat.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <BrowseToolbar
        placeholder="Search podcasts..."
        query={query}
        selected={domains}
        pillList={data.tags.map((tag) => ({ key: tag.slug, label: tag.label, count: tag.count }))}
        sort={sort}
        sortOptions={SORT_OPTIONS}
        active={narrowed}
        onQuery={setQuery}
        onTogglePill={(domain) => setDomains((cur) => toggleFacet(cur, domain))}
        onClearPills={() => setDomains([])}
        onSort={setSort}
        isSearching={remote.isSearching}
        onClear={() => {
          setQuery("");
          setDomains([]);
        }}
      />

      <div className={s.container}>
        <section className={s.section}>
          <div className={s.sectionHeadRow}>
            <h2 className={s.sectionTitle}>{podcastGridTitle(sort, query)}</h2>
            {narrowed && (
              <span className={s.sectionMeta}>{gridResultCount(sorted.length, "show")}</span>
            )}
          </div>
          {visible.length === 0 ? (
            <div className={s.empty}>
              <p>Nothing matches. Try different words, or clear the filters.</p>
              <button
                type="button"
                className={s.clearBtn}
                onClick={() => {
                  setQuery("");
                  setDomains([]);
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className={s.grid}>
              {visible.map((pod) => (
                <PodcastGridCard key={pod.id} pod={pod} onNominate={() => nominateOn(pod)} />
              ))}
            </div>
          )}
          {!narrowed && !showAll && sorted.length > GRID_PAGE && (
            <div className={s.showMoreRow}>
              <button type="button" className={s.btnSecondary} onClick={() => setShowAll(true)}>
                Show all {formatCount(sorted.length)} shows
              </button>
            </div>
          )}
        </section>

        {!narrowed &&
          shelves.map(({ tag, rows }) => (
            <Shelf key={tag.slug} title={tag.label}>
              {rows.map((pod) => (
                <PodcastRailCard key={pod.id} pod={toRailPod(pod)} />
              ))}
            </Shelf>
          ))}

        {!narrowed && data.emerging.length >= 3 && (
          <Shelf title="Up-and-coming">
            {data.emerging.map((pod) => (
              <PodcastRailCard key={pod.id} pod={toRailPod(pod)} />
            ))}
          </Shelf>
        )}

        {!narrowed && (
          <section className={s.section}>
            <div className={s.sectionHeadRow}>
              <h2 className={s.sectionTitle}>Not seeing a show?</h2>
            </div>
            <div className={s.showMoreRow}>
              <button
                type="button"
                className={s.btnSecondary}
                onClick={() => setSuggestOpen(true)}
              >
                Suggest a podcast
              </button>
            </div>
          </section>
        )}
      </div>

      <CloserBand pairs={data.closerPairs} />

      <div className={s.footerWrap}>
        <SiteFooter />
      </div>

      <SuggestPodcastModal isOpen={suggestOpen} onClose={() => setSuggestOpen(false)} />
      {engage.modal}
    </div>
  );
}
