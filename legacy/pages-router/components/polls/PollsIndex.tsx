import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useAuthState } from "@/hooks/useAuthState";
import type { Poll } from "@/services/polls";
import { PollCard } from "./PollCard";
import {
  pollShowPills,
  pollPersonPills,
  pollDomainPills,
  filterPolls,
  sortPolls,
  type PollSortKey,
  type PollShowPill,
  type PollPersonPill,
} from "./pollsLogic";
import { readMyPollVotes } from "@/hooks/usePollVote";
import s from "@/app/_shared/styles/polls.module.css";

/**
 * Both entity facets, collapsed behind one button.
 *
 * Shows and speakers are long tails: as chips they would push the category row
 * off screen, and as two separate triggers they would compete for the same
 * corner. One "Filters" button, two labelled groups inside, and the label
 * carries the active count so the state is legible without opening it.
 *
 * Hand-rolled rather than the shared DropdownMenu — see docs/tech-debt.md for
 * why, and note the reason is NOT that Radix is broken. Outside-click and
 * Escape close it, the items are real buttons so Tab and Enter work, and it
 * lives inside `.root` so it styles from the same tokens as everything else.
 */
function FiltersMenu({
  showPills,
  personPills,
  shows,
  people,
  onShows,
  onPeople,
}: {
  showPills: PollShowPill[];
  personPills: PollPersonPill[];
  shows: readonly string[];
  people: readonly string[];
  onShows: (next: readonly string[]) => void;
  onPeople: (next: readonly string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const active = shows.length + people.length;

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (
    key: string,
    current: readonly string[],
    set: (next: readonly string[]) => void,
  ) => set(current.includes(key) ? current.filter((k) => k !== key) : [...current, key]);

  const group = (
    title: string,
    pills: Array<{ key: string; label: string; count: number }>,
    current: readonly string[],
    set: (next: readonly string[]) => void,
    attr: string,
  ) =>
    pills.length === 0 ? null : (
      <div className={s.filterGroup}>
        <p className={s.filterGroupTitle}>{title}</p>
        {pills.map((pill) => (
          <button
            key={pill.key}
            type="button"
            className={s.showMenuItem}
            aria-pressed={current.includes(pill.key)}
            onClick={() => toggle(pill.key, current, set)}
            {...{ [attr]: pill.key }}
          >
            <span className={s.showMenuCheck}>{current.includes(pill.key) ? "\u2713" : ""}</span>
            <span className={s.showMenuLabel}>{pill.label}</span>
            <span className={s.showMenuCount}>{pill.count}</span>
          </button>
        ))}
      </div>
    );

  return (
    <div className={s.showFilter} ref={wrap}>
      <button
        type="button"
        className={`${active > 0 ? `${e.pill} ${e.pillActive}` : e.pill} ${s.showTrigger}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-filters-button
      >
        <span className={s.showTriggerLabel}>{active > 0 ? `Filters (${active})` : "Filters"}</span>
        <ChevronDown size={14} aria-hidden="true" className={s.showTriggerIcon} />
      </button>

      {open && (
        <div className={s.showMenu} role="group" aria-label="Filters">
          {active > 0 && (
            <button
              type="button"
              className={s.showMenuItem}
              onClick={() => {
                onShows([]);
                onPeople([]);
              }}
              data-clear-entities
            >
              <span className={s.showMenuCheck} />
              <span className={s.showMenuLabel}>Clear filters</span>
            </button>
          )}
          {group("Shows", showPills, shows, onShows, "data-show-option")}
          {group("Speakers", personPills, people, onPeople, "data-person-option")}
        </div>
      )}
    </div>
  );
}

/**
 * /polls — the index, in the same anatomy as /podcasts and /speakers: hero with
 * counters, the shared sticky glass toolbar, then the grid. It imports those
 * pages' own stylesheet rather than restating it, so this cannot drift from
 * them the way a copy would.
 *
 * There is no status filter, because polls do not close on a clock: one stays
 * open until a host acts on it, and then it is decided and keeps its receipt.
 */
export function PollsIndex({
  polls,
  viewerVotes = {},
}: {
  polls: Poll[];
  /** poll id → the option this viewer already picked. */
  viewerVotes?: Record<string, string>;
}) {
  const { userInfo, userSignedIn, isLoaded } = useAuthState();
  const tracked = useRef(false);
  const [query, setQuery] = useState("");
  const [shows, setShows] = useState<readonly string[]>([]);
  const [domains, setDomains] = useState<readonly string[]>([]);
  const [people, setPeople] = useState<readonly string[]>([]);
  const [sort, setSort] = useState<PollSortKey>("most");
  /**
   * What this browser has already answered, read AFTER mount.
   *
   * The page is SSR'd and CDN-cached and carries no viewer identity, so a
   * refresh used to forget your vote and every card went back to "Vote to see
   * results". Reading it during render instead would be a hydration mismatch
   * (g116), so it lands in an effect and the cards pick it up on the next paint.
   */
  const [myVotes, setMyVotes] = useState<Record<string, string>>({});
  useEffect(() => {
    setMyVotes(readMyPollVotes());
  }, []);

  useEffect(() => {
    if (tracked.current || !isLoaded) return;
    captureEvent(ANALYTICS_EVENTS.polls.pageView, {
      source: "direct_navigation",
      user_signed_in: userSignedIn,
      user_id: userInfo?.id || null,
    });
    tracked.current = true;
  }, [isLoaded, userSignedIn, userInfo?.id]);

  const showPills = useMemo(() => pollShowPills(polls), [polls]);
  const personPills = useMemo(() => pollPersonPills(polls), [polls]);
  const domainPills = useMemo(() => pollDomainPills(polls), [polls]);

  // The server knows nothing about an anonymous voter, so what this browser
  // remembers is merged over whatever SSR supplied.
  const answered = useMemo(() => ({ ...viewerVotes, ...myVotes }), [viewerVotes, myVotes]);
  const answeredIds = useMemo(() => new Set(Object.keys(answered)), [answered]);

  const shown = useMemo(
    () =>
      sortPolls(
        filterPolls(polls, {
          query,
          shows,
          domains,
          people,
          answeredIds: sort === "answered" ? answeredIds : undefined,
        }),
        sort,
      ),
    [polls, query, shows, domains, people, sort, answeredIds],
  );
  const narrowed =
    query.trim() !== "" || shows.length > 0 || domains.length > 0 || people.length > 0;


  return (
    <div className={e.root}>
      <section className={e.hero}>
        <ArcPattern className={e.heroArcs} size={430} />
        <div className={`${e.container} ${e.heroInner}`}>
          <h1 className={e.heroTitle}>Help shape the shows you love</h1>
        </div>
      </section>

      <div className={e.toolbar}>
        <div className={e.container}>
          <div className={e.toolbarRow}>
            <label className={e.searchWrap}>
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                className={e.searchInput}
                placeholder="Search polls..."
                aria-label="Search polls"
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
                data-poll-search
              />
            </label>
          </div>
          <div className={e.filterRow}>
            {/*
              Two facets, ranked by how a reader browses. Category is broad and
              short, so it earns the visible chips; show is a long tail that
              would push everything else off the row, so it collapses into a
              menu next to the sort. Same reason /podcasts and /speakers show
              one pill row: chips are for the axis you scan, not every axis.
            */}
            {domainPills.length > 0 && (
              <div className={e.pillRow} role="group" aria-label="Filter by category">
                <button
                  type="button"
                  className={domains.length === 0 ? `${e.pill} ${e.pillActive}` : e.pill}
                  onClick={() => setDomains([])}
                >
                  All categories
                </button>
                {domainPills.map((pill) => {
                  const on = domains.includes(pill.key);
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      aria-pressed={on}
                      className={on ? `${e.pill} ${e.pillActive}` : e.pill}
                      onClick={() =>
                        setDomains((cur) =>
                          cur.includes(pill.key) ? cur.filter((k) => k !== pill.key) : [...cur, pill.key],
                        )
                      }
                      data-domain-pill={pill.key}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            )}

            {(showPills.length > 0 || personPills.length > 0) && (
              <FiltersMenu
                showPills={showPills}
                personPills={personPills}
                shows={shows}
                people={people}
                onShows={setShows}
                onPeople={setPeople}
              />
            )}
            <div className={e.sortSeg} role="group" aria-label="Sort polls">
              {(
                [
                  ["most", "Most voted"],
                  ["new", "Newest"],
                  ["answered", "Answered"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sort === key}
                  className={sort === key ? `${e.sortSegBtn} ${e.sortSegOn}` : e.sortSegBtn}
                  onClick={() => setSort(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {narrowed && (
              <button
                type="button"
                className={e.clearBtn}
                onClick={() => {
                  setQuery("");
                  setShows([]);
                  setDomains([]);
                  setPeople([]);
                }}
                data-clear-filters
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={e.container}>
        <section className={e.section}>
          <div className={e.sectionHeadRow}>
            <h2 className={e.sectionTitle}>{narrowed ? "Matching polls" : "Open questions"}</h2>
            {narrowed && (
              <span className={e.sectionMeta} data-tally>
                {shown.length} {shown.length === 1 ? "poll" : "polls"}
              </span>
            )}
          </div>

          {shown.length > 0 ? (
            <div className={s.grid} data-polls-grid>
              {shown.map((p) => (
                <PollCard key={p.id} poll={p} votedOptionId={answered[p.id] ?? null} />
              ))}
            </div>
          ) : (
            <p className={s.empty}>
              {polls.length === 0
                ? "No polls are open right now."
                : sort === "answered"
                  ? "You have not answered any of these yet."
                  : "Nothing matches that."}
            </p>
          )}
        </section>
      </div>

      {/* The delphi footer, mounted in-page exactly as /explore, /podcasts and
          /speakers do. AppLayout suppresses its own footer for this route
          so the two do not stack. */}
      <SiteFooter />
    </div>
  );
}
