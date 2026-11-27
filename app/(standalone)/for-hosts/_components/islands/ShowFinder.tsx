"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { SHOW_TILE_ON_DARK, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { ArrowUpRight, CalendarDays, Search, X } from "lucide-react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { ClaimPodcast } from "@/app/_shared/islands/dialogs/ClaimDialog";
import { findShows } from "../../_lib/actions";
import { formatWhole } from "../../_lib/visuals";
import type { ShowActivity, ShowHit } from "../../_lib/types";
import { FIND_INPUT_ID } from "./ids";
import s from "../shows.module.css";

/** The shared claim dialog (Cal booking, email fallback, the show's real activity), loaded on first claim. */
const ClaimDialog = dynamic(() => import("@/app/_shared/islands/dialogs/ClaimDialog").then((m) => m.ClaimDialog), {
  ssr: false,
  loading: () => null,
});

const MIN_QUERY = 2;
const DEBOUNCE_MS = 280;

type Hit = ShowHit;

interface Settled {
  query: string;
  hits: Hit[];
  failed: boolean;
}

function plural(n: number, one: string, many: string) {
  return `${formatWhole(n)} ${n === 1 ? one : many}`;
}

/** The meta line under a show: episodes from the search, then its fan activity once read. */
function Meta({ hit, activity }: { hit: Hit; activity: ShowActivity | null }) {
  const parts: React.ReactNode[] = [];
  if (hit.episodes) parts.push(plural(hit.episodes, "episode", "episodes"));
  if (activity && activity.votes > 0) {
    parts.push(
      <span key="live" className={s.resultLive}>
        {plural(activity.votes, "fan vote", "fan votes")}
        {activity.nominations > 0 ? ` for ${plural(activity.nominations, "guest", "guests")}` : ""}
      </span>,
    );
  } else if (activity) {
    parts.push("No fan votes yet");
  } else {
    parts.push("In the directory");
  }
  return (
    <span className={s.resultMeta}>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {part}
        </span>
      ))}
    </span>
  );
}

/**
 * "Find your show", the hero's search: search-as-you-type over the whole
 * directory (the `findShows` Server Action: the podcast search service every
 * show search uses), real artwork, and each result's real fan activity, in one
 * round trip. "See your page"
 * opens the show's page; "Claim it" opens the claim dialog the podcast page's
 * banner uses.
 *
 * The answers open in a panel over the page below the bar, so the hero never
 * reflows while someone types. Escape or a click outside closes the panel
 * (the query stays); focusing the field reopens it. When the panel would run
 * past the bottom of the screen (the bar sits low in the hero), the bar is
 * scrolled to the top once, so the answers have the whole screen.
 *
 * Only what the reader did is state: the query, the last settled answer, the
 * activity read for it and whether the panel is open. "Searching" is derived
 * (the settled answer is for another query), so nothing is set synchronously
 * inside an effect.
 */
export function ShowFinder({
  tries,
  directoryTotal,
  calUrl,
}: {
  tries: string[];
  directoryTotal: number | null;
  calUrl: string;
}) {
  const [query, setQuery] = useState("");
  const [settled, setSettled] = useState<Settled | null>(null);
  const [claiming, setClaiming] = useState<ClaimPodcast | null>(null);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** Whether this opening of the panel has already scrolled the bar up. */
  const revealed = useRef(false);

  const trimmed = query.trim();
  const active = trimmed.length >= MIN_QUERY;
  const searching = active && settled?.query !== trimmed;
  const hits = active && settled ? settled.hits : [];
  const failed = active && !searching && !!settled?.failed;
  const noMatch = active && !searching && !failed && hits.length === 0;
  const panelOpen = open && active;

  // A click anywhere outside the search closes the panel.
  useEffect(() => {
    if (!panelOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [panelOpen]);

  // Bring the answers on screen: once per opening, and only when the panel runs past the bottom edge.
  useEffect(() => {
    if (!panelOpen) {
      revealed.current = false;
      return;
    }
    const panel = panelRef.current;
    const root = rootRef.current;
    if (revealed.current || !panel || !root) return;
    if (panel.getBoundingClientRect().bottom <= window.innerHeight - 12) return;
    revealed.current = true;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    root.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  }, [panelOpen, hits.length, searching, noMatch, failed]);

  useEffect(() => {
    if (trimmed.length < MIN_QUERY) return undefined;
    let stale = false;
    const timer = window.setTimeout(async () => {
      const result = await findShows(trimmed).catch(() => null);
      if (stale) return;
      setSettled({ query: trimmed, hits: result?.success ? (result.data ?? []) : [], failed: !result?.success });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const track = (hit: Hit, action: "view_page" | "claim") =>
    captureEvent(ANALYTICS_EVENTS.podcasters.podcastSelected, {
      podcast_name: hit.name,
      podcast_slug: hit.slug,
      action,
      surface: "find_your_show",
    });

  const claim = (hit: Hit) => {
    track(hit, "claim");
    setClaiming({ id: hit.id, name: hit.name, slug: hit.slug, image_url: hit.image ?? undefined });
  };

  const status = !active
    ? ""
    : searching
      ? "Searching"
      : failed
        ? "Search is not answering right now"
        : hits.length === 0
          ? `No shows match ${trimmed}`
          : `${hits.length} ${hits.length === 1 ? "show" : "shows"} found`;

  // Enter or the button: run nothing new (the search is already live), just make sure the answers show.
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    inputRef.current?.focus();
    if (!active) return;
    setOpen(true);
    const panel = panelRef.current;
    if (panel && panel.getBoundingClientRect().bottom > window.innerHeight - 12) {
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      rootRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
    }
  };

  return (
    <div
      ref={rootRef}
      className={s.finder}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !panelOpen) return;
        event.preventDefault();
        setOpen(false);
        inputRef.current?.focus();
      }}
    >
      <div className={s.searchWrap}>
        <form role="search" aria-label="Find your show" className={s.searchBox} onSubmit={submit}>
          <Search className={s.searchIcon} size={24} strokeWidth={1.75} aria-hidden="true" />
          <input
            ref={inputRef}
            id={FIND_INPUT_ID}
            type="search"
            enterKeyHint="search"
            className={s.searchInput}
            value={query}
            placeholder="Search for your show"
            aria-label="Search for your show"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="find-results"
            aria-expanded={panelOpen}
            autoComplete="off"
            spellCheck={false}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") setOpen(true);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
          />
          {searching ? (
            <span className={s.spinner} aria-hidden="true" />
          ) : query ? (
            <button
              type="button"
              className={s.clearBtn}
              aria-label="Clear the search"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              <X size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          ) : null}
          <button type="submit" className={s.findBtn} aria-label="Find my show">
            <span className={s.findBtnLong} aria-hidden="true">
              Find my show
            </span>
            <span className={s.findBtnShort} aria-hidden="true">
              Find
            </span>
          </button>
        </form>

        {panelOpen && (
          <div ref={panelRef} className={s.findPanel}>
            {searching && hits.length === 0 && (
              <div className={s.results} aria-hidden="true">
                <div className={s.resultSkeleton} />
                <div className={s.resultSkeleton} />
              </div>
            )}

            {hits.length > 0 && (
              <ul id="find-results" className={s.results} aria-busy={searching}>
                {hits.map((hit) => (
                  <li key={hit.id} className={s.result} style={searching ? { opacity: 0.6 } : undefined}>
                    <span className={`${s.plate} ${s.resultArt}`} aria-hidden="true">
                      <ShowArtwork name={hit.name} src={hit.image} width={48} className="rounded-[12px]" initialsClassName={SHOW_TILE_ON_DARK} />
                    </span>
                    <span className={s.resultText}>
                      <span className={s.resultName}>{hit.name}</span>
                      <Meta hit={hit} activity={hit.activity} />
                    </span>
                    <span className={s.resultActions}>
                      <SiteLink
                        href={`/podcasts/${hit.slug}`}
                        className={`${s.resultBtn} ${s.resultSee}`}
                        onClick={() => track(hit, "view_page")}
                      >
                        See your page
                        <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
                      </SiteLink>
                      <button type="button" className={`${s.resultBtn} ${s.resultClaim}`} onClick={() => claim(hit)}>
                        Claim it
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {noMatch && (
              <div className={s.notice}>
                Nothing in the directory matches “{trimmed}”. If your show is missing,{" "}
                <a className={s.noticeLink} href={calUrl} target="_blank" rel="noopener noreferrer" data-book-call="no_match">
                  book a call
                </a>{" "}
                and tell us which one.
              </div>
            )}

            {failed && (
              <div className={s.notice} role="alert">
                Search is not answering right now. Try again in a moment, or{" "}
                <a className={s.noticeLink} href={calUrl} target="_blank" rel="noopener noreferrer" data-book-call="search_error">
                  book a call
                </a>{" "}
                and tell us your show.
              </div>
            )}
          </div>
        )}
      </div>

      <p className={s.srOnly} role="status" aria-live="polite">
        {status}
      </p>

      {tries.length > 0 && (
        <div className={s.tries}>
          <span>Try</span>
          {tries.map((name) => (
            <button
              key={name}
              type="button"
              className={s.tryChip}
              onClick={() => {
                setQuery(name);
                setOpen(true);
                inputRef.current?.focus();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <p className={s.findNote}>
        {directoryTotal
          ? `All ${formatWhole(directoryTotal)} shows in the dLogos directory already have a page, claimed or not.`
          : "Every show in the dLogos directory already has a page, claimed or not."}
      </p>

      <div className={s.findCall}>
        <span>Not listed, or want a walkthrough?</span>
        <a className={s.findCallBtn} href={calUrl} target="_blank" rel="noopener noreferrer" data-book-call="hero">
          <CalendarDays size={16} strokeWidth={1.75} aria-hidden="true" />
          Book a call
        </a>
      </div>

      {claiming && <ClaimDialog podcast={claiming} onClose={() => setClaiming(null)} mountedOn="podcasters" />}
    </div>
  );
}
