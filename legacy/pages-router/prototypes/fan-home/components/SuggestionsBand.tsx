"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { NominationCard } from "@/components/nomination/card/NominationCard";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";
import { nominationActivityKey, type NominationActivity } from "@/lib/nomination/activityTypes";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import s from "@/components/explore-delphi/explore.module.css";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import { suggestionVotesLabel } from "./fanLogic";
import type { Suggestion } from "./types";

/**
 * "Suggested for you" — the recommender's rail as a carousel, on the same
 * /explore card anatomy the board uses. Rows come from
 * /api/v2/nominations/recommended, personalised off the shows the fan already
 * backs and topped up with trending, so the rail is never empty for a signed-in
 * fan and never invents a pairing.
 */
export function SuggestionsBand({
  suggestions,
  activity,
  activityAsOf,
}: {
  suggestions: Suggestion[];
  /** Keyed `<podcastId>:<nomineeProfileId|handle>` — see nominationActivityKey. */
  activity?: Record<string, NominationActivity[]>;
  activityAsOf?: string;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const sync = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 2);
    setAtEnd(el.scrollLeft >= el.scrollWidth - el.clientWidth - 2);
  }, []);

  useEffect(() => {
    sync();
    const el = railRef.current;
    if (!el) return;
    el.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      el.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [sync, suggestions]);

  const page = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    const card = el.querySelector("[data-suggestion]") as HTMLElement | null;
    const step = card ? card.getBoundingClientRect().width + 16 : el.clientWidth * 0.8;
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  if (suggestions.length === 0) return null;

  return (
    <section aria-labelledby="suggestions-h">
      <div className={s.sectionHeadRow}>
        <div>
          <div className={x.eyebrowRule}>
            <span className={x.eyebrow}>Start something new</span>
          </div>
          <h2 id="suggestions-h" className={s.sectionTitle}>
            Suggested for you
          </h2>
        </div>
        <div className={s.railBtns}>
          <button
            type="button"
            data-sug-prev
            aria-label="Previous suggestions"
            disabled={atStart}
            onClick={() => page(-1)}
            className={s.railBtn}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-sug-next
            aria-label="More suggestions"
            disabled={atEnd}
            onClick={() => page(1)}
            className={s.railBtn}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div ref={railRef} data-suggestions-rail className={x.carousel}>
        {suggestions.map((sug) => (
          <SuggestionCard
            key={sug.id}
            suggestion={sug}
            activity={activityFor(activity, sug)}
            activityAsOf={activityAsOf}
          />
        ))}
      </div>
    </section>
  );
}

/** This suggestion's rows out of the board-wide activity map, if it has any. */
function activityFor(
  activity: Record<string, NominationActivity[]> | undefined,
  sug: Suggestion,
): NominationActivity[] | undefined {
  if (!activity || !sug.podcastId) return undefined;
  const key = nominationActivityKey({
    podcastId: sug.podcastId,
    nomineeProfileId: sug.nomineeProfileId ?? null,
    xHandle: sug.nomineeXHandle ?? null,
  });
  return key ? activity[key] : undefined;
}

/**
 * One suggestion, on THE nomination card — the same component /explore, the
 * signed-out landing and the board above all render, so a nomination looks and
 * behaves the same wherever a fan meets it.
 *
 * Two things stay local: the weak-count rule (t61 — a VOTE count under 25 never
 * renders as a numeral, because a "3 votes" badge argues against itself, so the
 * suggestion sells earliness instead; the rule stops at the vote lead, since a
 * pledged figure is a different claim and stands on its own), and the raw-image
 * resolution, since these rows arrive unproxied.
 */
function SuggestionCard({
  suggestion: sug,
  activity,
  activityAsOf,
}: {
  suggestion: Suggestion;
  activity?: NominationActivity[];
  activityAsOf?: string;
}) {
  return (
    <NominationCard
      surface="fan_home_suggestions"
      dataAttrs={{ "data-suggestion": sug.id }}
      guestName={sug.guestName}
      guestImage={sug.guestImageUrl ? getProxiedImageUrl(sug.guestImageUrl) : null}
      podcastName={sug.podcastName}
      podcastImage={sug.podcastImageUrl ? getProxiedImageUrl(sug.podcastImageUrl) : null}
      href={sug.href}
      podcastId={sug.podcastId}
      xHandle={sug.nomineeXHandle}
      nomineeProfileId={sug.nomineeProfileId}
      votes={sug.votes}
      pledgeTotalCents={sug.pledgeTotalCents}
      boostTotalCents={sug.boostTotalCents}
      weakVoteLead={sug.votes < 25 ? suggestionVotesLabel(sug.votes) : undefined}
      activity={activity}
      activityAsOf={activityAsOf}
      voteTarget={toSuggestionTarget(sug)}
    />
  );
}

/**
 * What a vote on a suggestion would sign, carrying EVERYTHING the row knows.
 *
 * The identity fields decide whether the nominate flow LOCKS the pair (opening
 * on Comment) or drops the fan into the full picker: `identityToSpeaker` keys on
 * `slug || x_handle`, so a handle-only target loses an X-less nominee even
 * though this card named them.
 *
 * Null without a show id or slug: the seeded demo rows carry neither, and the
 * card then links to the nomination page rather than offering a button with
 * nothing behind it.
 */
function toSuggestionTarget(sug: Suggestion): SignatureTarget | null {
  if (!sug.podcastId || !sug.podcastSlug) return null;
  const [first, ...rest] = sug.guestName.trim().split(/\s+/);
  return {
    speaker: {
      ...(sug.nomineeProfileId ? { id: sug.nomineeProfileId } : {}),
      slug: sug.nomineeSlug ?? undefined,
      x_handle: sug.nomineeXHandle ?? undefined,
      first_name: first,
      last_name: rest.join(" ") || undefined,
      image_url: sug.guestImageUrl || undefined,
    } as SignatureTarget["speaker"],
    podcast: {
      id: sug.podcastId,
      slug: sug.podcastSlug,
      name: sug.podcastName,
      image_url: sug.podcastImageUrl || undefined,
    } as SignatureTarget["podcast"],
  };
}
