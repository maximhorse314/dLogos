"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import Button from "@/components/ui/atoms/button/Button";
import type { V3Activity } from "@/components/podcast/v3/types";
import { imageUrlOr } from "@/lib/images/renderable";
import { getAvatarImageUrl, firstChar } from "@/utils/utils";
import {
  activityVerb,
  buildChampionActions,
  describeActivityCounts,
  doneChampionActions,
  FIRST_VISIT_WINDOW_MS,
  lastSeenKey,
  nextChampionAction,
  readLastSeen,
  relativeAgo,
  summarizeActivitySince,
  writeLastSeen,
  type ChampionActionId,
  type ChampionActionInput,
} from "./championHubLogic";

/**
 * THE BANNER AT THE TOP OF A NOMINATION PAGE: what you have done here, what happened since you
 * last looked, and the one next step.
 *
 * It reads the same rules as the Champion Hub (`championHubLogic.ts`), so the two cannot disagree
 * about what a fan has done. "Since you last looked" is per browser (localStorage), which is
 * enough for a glance and needs no table.
 *
 * THE LOOK is the /spin filter panel's ("Feeling picky?"): a dark glass card, a gold-to-violet
 * hairline on top (the person's gold, the show's violet), a violet glow, gold on what is yours.
 * On the warm paper page it is the one dark object above the fold, which is the point. The
 * guest + show mark is the left sidebar's nomination mark (photo + corner show badge).
 *
 * RENDERS AFTER MOUNT. Everything in it depends on the browser: the last-look timestamp, the
 * current time for "2h ago", and a signature the page may only know from local storage. The
 * server renders an empty card of the same height so the hero below does not jump.
 */

const DONE_LABEL: Partial<Record<ChampionActionId, string>> = {
  vote: "Voted",
  voice: "Said why",
  boost: "Boosted",
};

/** A row newer than this earns the pulsing dot. An older feed gets a still one. */
const LIVE_WINDOW_MS = 48 * 60 * 60 * 1000;

const GOLD = "#ffcc5f";

export interface NominationProgressBannerProps {
  podcastId: string;
  nomineeKey: string;
  speakerName: string;
  speakerFirstName: string;
  speakerImageUrl?: string | null;
  podcastName: string;
  podcastImageUrl?: string | null;
  voteCount: number;
  voterNumber: number;
  votesSinceYou: number;
  votesToMilestone: number;
  nextMilestone: number;
  actionInput: ChampionActionInput;
  activities: V3Activity[];
  onVote: () => void;
  onVoice: () => void;
  onShare: () => void;
  onOpenHub: () => void;
}

function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** The card's shell, shared by the server placeholder and the live banner so neither jumps. */
const SHELL =
  "relative overflow-hidden rounded-[24px] border border-white/10 bg-[#0d0a18] text-white shadow-[0_24px_80px_-32px_rgba(130,107,255,0.6)]";

function Hairline() {
  return (
    <span
      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]"
      aria-hidden="true"
    />
  );
}

/**
 * The nomination's mark, drawn the way the left sidebar draws a nomination: the guest's round
 * photo (gold-ringed, the person's colour) with the show's artwork as a small badge pinned to
 * the bottom-right corner, ringed in the card's own colour so it reads as cut out.
 */
function NominationMark({
  speakerSrc,
  speakerName,
  podcastSrc,
}: {
  speakerSrc: string | null;
  speakerName: string;
  podcastSrc: string | null;
}) {
  const [speakerFailed, setSpeakerFailed] = useState(false);
  const [podcastFailed, setPodcastFailed] = useState(false);
  return (
    <span className="relative block h-12 w-12 flex-none" aria-hidden="true">
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-purple-500/20 to-blue-500/20 ring-2 ring-[#ffcc5f] shadow-[0_0_20px_-4px_rgba(255,204,95,0.6)]">
        {speakerSrc && !speakerFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={speakerSrc} alt="" className="h-full w-full object-cover" onError={() => setSpeakerFailed(true)} />
        ) : (
          <span className="text-[15px] font-semibold text-gray-300">{firstChar(speakerName).toUpperCase()}</span>
        )}
      </span>
      {podcastSrc && !podcastFailed && (
        <span className="absolute -bottom-1 -right-1 h-[22px] w-[22px] overflow-hidden rounded-[6px] bg-[#1c1240] ring-2 ring-[#0d0a18]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={podcastSrc} alt="" className="h-full w-full object-cover" onError={() => setPodcastFailed(true)} />
        </span>
      )}
    </span>
  );
}

// Nothing to subscribe to: the value only differs between the server (and hydration) and the client.
const subscribeNever = () => () => {};

export function NominationProgressBanner(props: NominationProgressBannerProps) {
  const {
    podcastId,
    nomineeKey,
    speakerName,
    speakerFirstName,
    speakerImageUrl,
    podcastName,
    podcastImageUrl,
    voteCount,
    voterNumber,
    votesSinceYou,
    votesToMilestone,
    nextMilestone,
    actionInput,
    activities,
  } = props;

  const seenKey = podcastId && nomineeKey ? lastSeenKey(podcastId, nomineeKey) : null;
  // The browser's half, read once per mount (never on the server): the clock and the previous
  // look. Nothing renders from it until after hydration (the app copy, ProgressBanner, does the same).
  const [browser] = useState(() => {
    if (typeof window === "undefined" || !seenKey) return null;
    const t = Date.now();
    return { now: t, lastSeen: readLastSeen(seenKey, t) };
  });
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  const mounted = hydrated && !!browser;
  const now = browser?.now ?? 0;
  const lastSeen = browser?.lastSeen ?? null;

  // Read the previous look (above) BEFORE recording this one, or every visit reads "nothing new".
  useEffect(() => {
    if (seenKey && browser) writeLastSeen(seenKey, browser.now);
  }, [seenKey, browser]);

  const actions = useMemo(() => buildChampionActions(actionInput), [actionInput]);
  const done = doneChampionActions(actions);
  const next = nextChampionAction(actions);
  const hasVoted = actionInput.hasVoted;

  const since = useMemo(
    () => summarizeActivitySince(activities, lastSeen ?? now - FIRST_VISIT_WINDOW_MS),
    [activities, lastSeen, now],
  );

  // External artwork goes through our proxy; a person's photo may be a bare storage filename.
  const speakerSrc = useMemo(() => {
    const resolved = getAvatarImageUrl(speakerImageUrl);
    return resolved ? imageUrlOr(resolved, "") || null : null;
  }, [speakerImageUrl]);
  const podcastSrc = useMemo(
    () => (podcastImageUrl ? imageUrlOr(podcastImageUrl, "") || null : null),
    [podcastImageUrl],
  );

  if (!mounted) {
    return (
      <div aria-hidden="true" className={`${SHELL} min-h-[176px] md:min-h-[88px]`}>
        <Hairline />
      </div>
    );
  }

  const gold = (text: string) => <span style={{ color: GOLD }}>{text}</span>;

  const headline = hasVoted ? (
    voterNumber > 0 ? (
      <>You&apos;re voter {gold(`#${formatCount(voterNumber)}`)}</>
    ) : (
      <>You voted for {speakerFirstName}</>
    )
  ) : voteCount > 0 ? (
    <>
      {gold(formatCount(voteCount))} {voteCount === 1 ? "person wants" : "people want"} {speakerFirstName} on{" "}
      {podcastName}
    </>
  ) : (
    <>
      Be the first to ask for {speakerFirstName} on {podcastName}
    </>
  );

  const counts = describeActivityCounts(since);
  const latest = since.latest;
  const latestLine = latest
    ? `Latest: ${latest.actor?.name || "A supporter"} ${activityVerb(latest)} ${relativeAgo(Date.parse(latest.createdAt), now)}`
    : null;
  let liveLine: string | null;
  if (lastSeen !== null) {
    liveLine = counts ? `Since you last looked: ${counts}` : latestLine ? `Nothing new since you last looked. ${latestLine}` : null;
  } else {
    liveLine = counts ? `This week: ${counts}` : latestLine;
  }
  if (!liveLine && nextMilestone > 0 && votesToMilestone > 0) {
    liveLine = `${formatCount(votesToMilestone)} votes to reach ${formatCount(nextMilestone)}`;
  }
  const afterYou =
    hasVoted && votesSinceYou > 0
      ? `${formatCount(votesSinceYou)} ${votesSinceYou === 1 ? "person has" : "people have"} voted after you`
      : null;
  const subLine = [afterYou, liveLine].filter(Boolean).join(" · ");

  const isLive = latest ? now - Date.parse(latest.createdAt) < LIVE_WINDOW_MS : false;

  const nextLabel =
    next === "vote" ? `Vote for ${speakerFirstName}` : next === "voice" ? "Say why it matters" : "Share your link";
  const onNext = next === "vote" ? props.onVote : next === "voice" ? props.onVoice : props.onShare;

  return (
    <section
      aria-label="Your progress on this nomination"
      className={`${SHELL} px-4 py-4 animate-in fade-in duration-300 sm:px-6 sm:py-5`}
    >
      <Hairline />
      {/* The touch of color: the show's violet up top, the person's gold below, both quiet. */}
      <span className="pointer-events-none absolute -right-24 -top-28 h-60 w-60 rounded-full bg-[#826bff]/25 blur-3xl" aria-hidden="true" />
      <span className="pointer-events-none absolute -bottom-32 left-8 h-56 w-56 rounded-full bg-[#ffcc5f]/10 blur-3xl" aria-hidden="true" />

      <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <NominationMark speakerSrc={speakerSrc} speakerName={speakerName} podcastSrc={podcastSrc} />
          <div className="min-w-0">
            <p className="font-author text-[clamp(18px,2vw,22px)] font-semibold leading-tight tracking-[-0.02em]">{headline}</p>
            {subLine && (
              <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-white/60">
                <span
                  className={`mr-2 inline-block h-1.5 w-1.5 rounded-full align-middle ${
                    isLive ? "animate-pulse bg-[#826bff] motion-reduce:animate-none" : "bg-white/30"
                  }`}
                  aria-hidden="true"
                />
                {subLine}
              </p>
            )}
          </div>
        </div>

        {hasVoted && done.length > 0 && (
          <ul className="hidden shrink-0 items-center gap-1.5 lg:flex" aria-label="What you have done">
            {done.map((id) => (
              <li
                key={id}
                className="inline-flex items-center gap-1 rounded-full bg-[#ffcc5f]/10 px-2.5 py-1 text-xs font-semibold text-[#ffcc5f] ring-1 ring-[#ffcc5f]/45"
              >
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                {DONE_LABEL[id] ?? id}
              </li>
            ))}
          </ul>
        )}

        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={onNext}
            className="h-10 flex-1 px-4 text-sm font-semibold shadow-[0_0_28px_-6px_rgba(130,107,255,0.9)] md:flex-none"
          >
            {nextLabel}
          </Button>
          {/* Styled as the top nav's "Sign in" (Brian): no fill, a faint wash on hover, so the
              primary next to it is the one clear call. Light ink on this dark card. */}
          <Button
            variant="text"
            size="sm"
            onClick={props.onOpenHub}
            className="h-10 flex-1 rounded-xl px-3 text-[15px] font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white hover:opacity-100 md:flex-none"
          >
            More ways to help
          </Button>
        </div>
      </div>
    </section>
  );
}
