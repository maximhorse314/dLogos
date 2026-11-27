import React, { useState } from "react";
import { Search } from "lucide-react";
import { POLLS, POLLS_COPY } from "./data";
import {
  applyFilters,
  askerOptions,
  POLL_KINDS,
  POLL_TABS,
  resultLine,
  tallyLine,
  type PollTabKey,
} from "./pollLogic";
import { PollCard, PollInline, PollStrip } from "./PollCard";
import { usePollVotes } from "./usePollVotes";
import type { PollKind } from "./types";
import s from "./polls.module.css";

/**
 * The polls index: every poll on the platform, searchable and filterable by
 * status, show and type. Individual polls live on the pages they affect;
 * this page is where you catch up. Renders inside the app shell (no layout
 * override on the page). The dock at the foot renders the same widget in its
 * inline and rail sizes, sharing this page's vote state, which is the point:
 * one poll, one answer, any surface.
 */
export function PollsIndex() {
  const { votes, cast } = usePollVotes();
  const [tab, setTab] = useState<PollTabKey>("all");
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<string | null>(null);
  const [kind, setKind] = useState<PollKind | null>(null);

  const shown = applyFilters(POLLS, { tab, query, show, kind });
  const narrowed = query.trim() !== "" || show != null || kind != null;
  const inlinePoll = POLLS.find((p) => p.id === "saylor-format") ?? POLLS[0];
  const stripPoll = POLLS.find((p) => p.id === "saylor-mic") ?? POLLS[0];

  const clearNarrowing = () => {
    setQuery("");
    setShow(null);
    setKind(null);
  };

  return (
    <div className={s.root}>
      <div className={s.container}>
        <header className={s.headText}>
          <span className={s.eyebrow}>{POLLS_COPY.eyebrow}</span>
          <h1 className={s.title}>{POLLS_COPY.title}</h1>
          <p className={s.sub}>{POLLS_COPY.sub}</p>
        </header>

        <div className={s.bar}>
          <div className={s.tabs} role="group" aria-label="Filter polls by status">
            {POLL_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={tab === t.key ? `${s.tab} ${s.tabActive}` : s.tab}
                aria-pressed={tab === t.key}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <label className={s.search}>
            <Search className={s.searchIcon} size={15} strokeWidth={2.2} aria-hidden="true" />
            <input
              type="search"
              className={s.searchInput}
              placeholder={POLLS_COPY.searchPlaceholder}
              aria-label="Search polls"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-poll-search
            />
          </label>

          <select
            className={s.select}
            aria-label="Filter by show"
            value={show ?? ""}
            onChange={(e) => setShow(e.target.value || null)}
            data-show-filter
          >
            <option value="">{POLLS_COPY.allShows}</option>
            {askerOptions(POLLS).map((by) => (
              <option key={by} value={by}>
                {by}
              </option>
            ))}
          </select>

          <select
            className={s.select}
            aria-label="Filter by type"
            value={kind ?? ""}
            onChange={(e) => setKind((e.target.value || null) as PollKind | null)}
            data-kind-filter
          >
            <option value="">{POLLS_COPY.allTypes}</option>
            {POLL_KINDS.map((k) => (
              <option key={k.key} value={k.key}>
                {k.label}
              </option>
            ))}
          </select>

          {narrowed && (
            <button type="button" className={s.clearBtn} onClick={clearNarrowing} data-clear-filters>
              {POLLS_COPY.clear}
            </button>
          )}

          <span className={s.tally} data-tally>
            {narrowed ? resultLine(shown.length, POLLS.length) : tallyLine(POLLS)}
          </span>
        </div>

        {shown.length > 0 ? (
          <div className={s.grid} data-polls-grid>
            {shown.map((p) => (
              <PollCard key={p.id} poll={p} vote={votes[p.id] ?? null} onVote={(i) => cast(p.id, i)} />
            ))}
          </div>
        ) : (
          <p className={s.empty}>{POLLS_COPY.empty}</p>
        )}

        <section className={s.dock} data-dock-demo>
          <h2 className={s.dockTitle}>{POLLS_COPY.dockTitle}</h2>
          <p className={s.dockSub}>{POLLS_COPY.dockSub}</p>
          <div className={s.dockRow}>
            <div data-dock-inline>
              <span className={s.dockLabel}>{POLLS_COPY.dockInline}</span>
              <div className={s.dockHost}>
                <PollInline
                  poll={inlinePoll}
                  vote={votes[inlinePoll.id] ?? null}
                  onVote={(i) => cast(inlinePoll.id, i)}
                />
              </div>
            </div>
            <div data-dock-strip>
              <span className={s.dockLabel}>{POLLS_COPY.dockStrip}</span>
              <PollStrip
                poll={stripPoll}
                vote={votes[stripPoll.id] ?? null}
                onVote={(i) => cast(stripPoll.id, i)}
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
