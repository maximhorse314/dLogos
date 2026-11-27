"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "@/app/_shared/styles/polls.module.css";
import {
  filterPolls,
  pollDomainPills,
  pollPersonPills,
  pollShowPills,
  sortPolls,
  type PollPersonPill,
  type PollShowPill,
  type PollSortKey,
} from "@/lib/polls/pollsLogic";
import { useMyPollVotes } from "@/app/_shared/sections/polls/islands/myPollVotes";
import type { Poll } from "@/services/polls";
import { PollCard } from "@/app/_shared/sections/polls/islands/PollCard";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";

/**
 * THE BOARD — the toolbar and grid of `components/polls/PollsIndex.tsx`, as
 * one client island (migration §10/§11). Filtering, sorting and search stay
 * client-owned, exactly as on the Pages route: the board is one page of ≤ 48
 * polls already in hand, every control is an instant re-filter of it, and the
 * "Answered" view depends on what THIS browser remembers (localStorage), which
 * the server cannot know. Moving the controls to URL state would turn instant
 * taps into round trips for no crawler benefit (the first paint already holds
 * every card, in "Most voted" order).
 *
 * Markup, classes and copy are the Pages component's. The hero, the page view
 * and the footer are server markup in `page.tsx`.
 */

/**
 * Both entity facets, collapsed behind one button (Shows, Speakers). Hand-rolled
 * rather than the shared DropdownMenu, as on the Pages route: outside-click and
 * Escape close it, the items are real buttons.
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

  const toggle = (key: string, current: readonly string[], set: (next: readonly string[]) => void) =>
    set(current.includes(key) ? current.filter((k) => k !== key) : [...current, key]);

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
            <span className={s.showMenuCheck}>{current.includes(pill.key) ? "✓" : ""}</span>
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

const SORTS = [
  ["most", "Most voted"],
  ["new", "Newest"],
  ["answered", "Answered"],
] as const;

export function PollsBoard({ polls }: { polls: Poll[] }) {
  const [query, setQuery] = useState("");
  const [shows, setShows] = useState<readonly string[]>([]);
  const [domains, setDomains] = useState<readonly string[]>([]);
  const [people, setPeople] = useState<readonly string[]>([]);
  const [sort, setSort] = useState<PollSortKey>("most");
  const answered = useMyPollVotes();

  const showPills = pollShowPills(polls);
  const personPills = pollPersonPills(polls);
  const domainPills = pollDomainPills(polls);

  const shown = sortPolls(
    filterPolls(polls, {
      query,
      shows,
      domains,
      people,
      answeredIds: sort === "answered" ? new Set(Object.keys(answered)) : undefined,
    }),
    sort,
  );
  const narrowed = query.trim() !== "" || shows.length > 0 || domains.length > 0 || people.length > 0;

  return (
    <div {...skeletonTarget("polls-board")}>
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
            {/* Category is broad and short, so it earns the visible chips; shows
                and speakers are long tails, so they collapse into one menu. */}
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

            <div className={e.filterEnd}>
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
                {SORTS.map(([key, label]) => (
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
    </div>
  );
}
