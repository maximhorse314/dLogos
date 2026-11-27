import { useEffect, useMemo, useRef, useState } from "react";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { useAuthState } from "@/hooks/useAuthState";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { SuggestSpeakerModal } from "@/components/profile/SuggestSpeakerModal";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import s from "@/components/explore-delphi/explore.module.css";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import { Shelf } from "@/components/explore-delphi/Shelf";
import { SpeakerRailCard } from "@/components/explore-delphi/cards";
import { ExploreNominationCard } from "@/components/explore-delphi/ExploreNominationCard";
import { CloserBand } from "@/components/explore-delphi/CloserBand";
import { BrowseToolbar } from "./BrowseToolbar";
import { useRemoteSearch } from "./useRemoteSearch";
import { SpeakerGridCard } from "./cards";
import {
  deriveDomainPills,
  domainShelves,
  filterSpeakers,
  formatCount,
  gridResultCount,
  sortSpeakers,
  speakerGridTitle,
  toggleFacet,
} from "./browseLogic";
import type { BrowseSpeaker, SpeakerSortKey, SpeakersBrowseData } from "./types";

const GRID_PAGE = 12;

const SORT_OPTIONS = [
  ["trending", "Trending"],
  ["most", "Most requested"],
  ["audience", "Biggest audience"],
] as const;

/** BrowseSpeaker → the explore rail-card shape. Rails show the all-time count
 *  regardless of the rail's ordering window (the explore precedent), plus the
 *  7-day count when there is one, same as the podcast rail's "this month" line. */
function toRailSpeaker(sp: BrowseSpeaker) {
  return {
    handle: sp.xHandle || sp.id,
    name: sp.name,
    image: sp.image,
    votes: sp.votes,
    votesPeriod: sp.votes7d > 0 ? sp.votes7d : null,
    href: sp.href,
  };
}

/**
 * /speakers in the delphi register: hero + counters, search/sort toolbar
 * (domain pills appear only when profile category data exists — coverage is
 * zero until the seeding backfill runs), grid of speaker cards, trending +
 * hottest-nomination rails, closer band, delphi footer.
 */
export function SpeakersBrowse({ data }: { data: SpeakersBrowseData }) {
  const { userInfo, userSignedIn, isLoaded } = useAuthState();
  const engage = useNominateFlow();
  const trackedRef = useRef(false);

  const [query, setQuery] = useState("");
  const [domains, setDomains] = useState<readonly string[]>([]);
  const [sort, setSort] = useState<SpeakerSortKey>("trending");
  const [showAll, setShowAll] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  useEffect(() => {
    if (trackedRef.current || !isLoaded) return;
    captureEvent(ANALYTICS_EVENTS.speakers.pageView, {
      source: "page:speakers",
      user_signed_in: !!userSignedIn,
      user_id: userInfo?.id,
    });
    trackedRef.current = true;
  }, [isLoaded, userSignedIn, userInfo?.id]);

  const nominateFor = (speaker: BrowseSpeaker) =>
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      // Seed only what exists: an X-less speaker opens the picker unseeded
      // rather than fabricating a handle (the engage flow is handle-keyed).
      initialSpeaker: speaker.xHandle
        ? ({
            x_handle: speaker.xHandle,
            first_name: speaker.name.split(" ")[0],
            last_name: speaker.name.split(" ").slice(1).join(" ") || undefined,
            image_url: speaker.image ?? undefined,
          } as any)
        : null,
    });

  const narrowed = domains.length > 0 || query.trim().length > 0;

  /** Speakers only — this is the speakers page. See PodcastsBrowse for why a
   *  typed query goes to the server rather than filtering the loaded page. */
  const remote = useRemoteSearch(query, "speakers");
  const searching = remote.activeQuery !== "" || remote.isSearching;

  const filtered = useMemo(
    () => filterSpeakers(data.speakers, { query, domains }),
    [data.speakers, query, domains],
  );
  const sorted = useMemo(() => sortSpeakers(filtered, sort), [filtered, sort]);
  const visible = searching
    ? remote.speakers
    : showAll || narrowed
      ? sorted
      : sorted.slice(0, GRID_PAGE);

  const pills = useMemo(() => deriveDomainPills(data.speakers), [data.speakers]);
  const shelves = useMemo(() => domainShelves(data.speakers), [data.speakers]);

  const stats = [
    { n: data.totals.speakers, label: "Speakers" },
    { n: data.totals.votes, label: "Votes cast" },
    { n: data.totals.nominations, label: "Nominations" },
    { n: data.totals.podcasts, label: "Podcasts" },
  ];

  return (
    <div className={s.root}>
      <section className={s.hero}>
        <ArcPattern className={s.heroArcs} size={430} />
        <div className={`${s.container} ${s.heroInner}`}>
          <h1 className={s.heroTitle}>The voices fans want to hear.</h1>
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
        placeholder="Search speakers..."
        query={query}
        selected={domains}
        pillList={pills}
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
            <h2 className={s.sectionTitle}>{speakerGridTitle(sort, query)}</h2>
            {narrowed && (
              <span className={s.sectionMeta}>{gridResultCount(sorted.length, "speaker")}</span>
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
              {visible.map((speaker) => (
                <SpeakerGridCard
                  key={speaker.id}
                  speaker={speaker}
                  onNominate={() => nominateFor(speaker)}
                />
              ))}
            </div>
          )}
          {!narrowed && !showAll && sorted.length > GRID_PAGE && (
            <div className={s.showMoreRow}>
              <button type="button" className={s.btnSecondary} onClick={() => setShowAll(true)}>
                Show all {formatCount(sorted.length)} speakers
              </button>
            </div>
          )}
        </section>

        {!narrowed && data.trending.length >= 3 && (
          <Shelf title="Trending this week">
            {data.trending.map((speaker) => (
              <SpeakerRailCard key={speaker.id} speaker={toRailSpeaker(speaker)} />
            ))}
          </Shelf>
        )}

        {!narrowed && data.hottest.length >= 3 && (
          <Shelf title="Where they're wanted">
            {data.hottest.map((n) => (
              <ExploreNominationCard
                key={n.id}
                nomination={n}
                size="rail"
                surface="speakers_rail"
                voteSuffix="this month"
                activityAsOf={data.activityAsOf}
              />
            ))}
          </Shelf>
        )}

        {!narrowed &&
          shelves.map(({ domain, rows }) => (
            <Shelf key={domain} title={domain}>
              {rows.map((speaker) => (
                <SpeakerRailCard key={speaker.id} speaker={toRailSpeaker(speaker)} />
              ))}
            </Shelf>
          ))}

        {!narrowed && (
          <section className={s.section}>
            <div className={s.sectionHeadRow}>
              <h2 className={s.sectionTitle}>Don&apos;t see a speaker?</h2>
            </div>
            <div className={s.showMoreRow}>
              <button
                type="button"
                className={s.btnSecondary}
                onClick={() => setSuggestOpen(true)}
              >
                Add a speaker
              </button>
            </div>
          </section>
        )}
      </div>

      <CloserBand pairs={data.closerPairs} />

      <div className={s.footerWrap}>
        <SiteFooter />
      </div>

      <SuggestSpeakerModal isOpen={suggestOpen} onClose={() => setSuggestOpen(false)} />
      {engage.modal}
    </div>
  );
}
