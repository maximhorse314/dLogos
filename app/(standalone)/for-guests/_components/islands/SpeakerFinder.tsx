"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, Search, X } from "lucide-react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { findSpeakers } from "../../_lib/actions";
import { formatWhole, letterInitials, plural } from "../../../_audience/format";
import type { SpeakerFacts, SpeakerHit } from "../../_lib/types";
import { FIND_INPUT_ID } from "./ids";
import s from "../guests.module.css";

const MIN_QUERY = 2;
const DEBOUNCE_MS = 280;
/** Where the nominate flow returns a guest who closes it. */
const BACK_TO = "/for-guests#find";

type Hit = SpeakerHit;

interface Settled {
  query: string;
  hits: Hit[];
  failed: boolean;
}

/** The nominate flow with this person already picked; the guest only chooses the show. */
function askHref(slug: string | null): string {
  const q = new URLSearchParams();
  if (slug) q.set("guest", slug);
  q.set("back", BACK_TO);
  return `/nominate?${q.toString()}`;
}

/** The meta line under a person: their handle, then their fan activity once read. */
function Meta({ hit, facts }: { hit: Hit; facts: SpeakerFacts | null }) {
  const parts: React.ReactNode[] = [];
  if (hit.handle) parts.push(`@${hit.handle}`);
  if (facts && facts.votes > 0) {
    parts.push(
      <span key="live" className={s.resultLive}>
        {plural(facts.votes, "vote", "votes")} on {plural(facts.shows, "show", "shows")}
      </span>,
    );
  } else if (facts) {
    parts.push("No nominations yet");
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
 * "Find your page": search-as-you-type over the speaker directory (the
 * `findSpeakers` Server Action: the speaker search service, which never
 * creates a profile), keeping only the people the query names, each with its
 * real fan activity, in one round trip. "Open your page"
 * goes to the speaker page; "Ask for a show" opens the nominate flow with the
 * person already picked.
 *
 * Only what the reader did is state: the query, the last settled answer and
 * the activity read for it. "Searching" is derived (the settled answer is for
 * another query), so nothing is set synchronously inside an effect.
 */
export function SpeakerFinder({ tries, speakerTotal }: { tries: string[] | null; speakerTotal: number | null }) {
  const [query, setQuery] = useState("");
  const [settled, setSettled] = useState<Settled | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = query.trim();
  const active = trimmed.length >= MIN_QUERY;
  const searching = active && settled?.query !== trimmed;
  const hits = active && settled ? settled.hits : [];
  const failed = active && !searching && !!settled?.failed;
  const noMatch = active && !searching && !failed && hits.length === 0;

  useEffect(() => {
    if (trimmed.length < MIN_QUERY) return undefined;
    let stale = false;
    const timer = window.setTimeout(async () => {
      const result = await findSpeakers(trimmed).catch(() => null);
      if (stale) return;
      setSettled({ query: trimmed, hits: result?.success ? (result.data ?? []) : [], failed: !result?.success });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const track = (hit: Hit, action: "view_page" | "ask_show") =>
    captureEvent(ANALYTICS_EVENTS.forGuests.speakerSelected, {
      speaker_name: hit.name,
      speaker_slug: hit.slug,
      action,
      surface: "find_your_page",
    });

  const status = !active
    ? ""
    : searching
      ? "Searching"
      : failed
        ? "Search is not answering right now"
        : hits.length === 0
          ? `Nobody matches ${trimmed}`
          : `${hits.length} ${hits.length === 1 ? "person" : "people"} found`;

  return (
    <div className={s.finder}>
      <div className={s.searchBox}>
        <Search className={s.searchIcon} size={22} strokeWidth={1.75} aria-hidden="true" />
        <input
          ref={inputRef}
          id={FIND_INPUT_ID}
          type="search"
          className={s.searchInput}
          value={query}
          placeholder="Search your name or @handle"
          aria-label="Search your name or @handle"
          aria-controls="find-results"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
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
      </div>

      {!active && tries === null && (
        // The names are still streaming in: the row keeps its place.
        <div className={s.tries} aria-hidden="true">
          <span>Try</span>
          {["Michael Saylor", "Alice Johnson", "Elon Musk"].map((name) => (
            <span key={name} className={s.tryChip}>
              <TextBone text={name} />
            </span>
          ))}
        </div>
      )}
      {!active && tries && tries.length > 0 && (
        <div className={s.tries}>
          <span>Try</span>
          {tries.map((name) => (
            <button key={name} type="button" className={s.tryChip} onClick={() => setQuery(name)}>
              {name}
            </button>
          ))}
        </div>
      )}

      <p className={s.srOnly} role="status" aria-live="polite">
        {status}
      </p>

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
              <span className={`${s.ring} ${s.resultArt}`} aria-hidden="true">
                <span className={s.markInner}>
                  {letterInitials(hit.name)}
                  {hit.image && (
                    <Image
                      className={s.markImg}
                      src={hit.image}
                      alt=""
                      width={52}
                      height={52}
                      sizes="52px"
                      quality={75}
                    />
                  )}
                </span>
              </span>
              <span className={s.resultText}>
                <span className={s.resultName}>{hit.name}</span>
                <Meta hit={hit} facts={hit.facts} />
              </span>
              <span className={s.resultActions}>
                <SiteLink
                  href={askHref(hit.slug)}
                  className={`${s.resultBtn} ${s.resultAsk}`}
                  onClick={() => track(hit, "ask_show")}
                >
                  Ask for a show
                </SiteLink>
                <SiteLink
                  href={`/profiles/${hit.slug}`}
                  className={`${s.resultBtn} ${s.resultPrimary}`}
                  onClick={() => track(hit, "view_page")}
                >
                  Open your page
                  <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
                </SiteLink>
              </span>
            </li>
          ))}
        </ul>
      )}

      {noMatch && (
        <div className={s.notice}>
          Nobody in the directory matches “{trimmed}”. You can still start a nomination with your name and the show
          you want.{" "}
          <SiteLink
            className={s.noticeLink}
            href={askHref(null)}
            data-track-action="start_nomination"
            data-track-surface="for_guests_no_match"
          >
            Start a nomination
          </SiteLink>
        </div>
      )}

      {failed && (
        <div className={s.notice} role="alert">
          Search is not answering right now. Try again in a moment.
        </div>
      )}

      <p className={s.findNote}>
        {speakerTotal
          ? `Searches all ${formatWhole(speakerTotal)} speakers in the dLogos directory.`
          : "Searches the full dLogos speaker directory."}
      </p>
    </div>
  );
}
