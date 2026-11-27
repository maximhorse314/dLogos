"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import Button from "@/components/ui/atoms/button/Button";
import type { V3Activity } from "@/lib/podcast/v3Types";
import { firstChar } from "@/utils/utils";
import { dialog } from "@/app/_shared/primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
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
} from "@/lib/nomination/championHubLogic";
import type { ChampionHubData } from "../../_lib/championHub";
import { BANNER_MIN_H, BANNER_SHELL, BannerHairline, BannerPlaceholder } from "../champion/championCopy";
import { renderableImage } from "@/lib/images/renderable";
import { SHOW_TILE_ON_DARK, ShowArtwork } from "@/app/_shared/primitives/avatars";

/**
 * THE BANNER AT THE TOP OF A NOMINATION PAGE — the App Router copy of
 * `components/nomination/NominationProgressBanner.tsx` (same markup, classes,
 * copy and rules): what you have done here, what happened since you last looked,
 * and the one next step. It reads the same rules as the Champion Hub
 * (`lib/nomination/championHubLogic.ts`) from the same `ChampionHubData`, so the
 * two cannot disagree.
 *
 * RENDERS AFTER MOUNT: the last-look timestamp, the clock for "2h ago" and a
 * vote this browser holds are all the browser's. The server (and this island
 * until it mounts) renders an empty card of the same height. The next step is a
 * link into the nominate flow (the page's flow hrefs); "More ways to help" is
 * delegated markup that opens the Hub dialog through `ActionHost`.
 */

const DONE_LABEL: Partial<Record<ChampionActionId, string>> = {
  vote: "Voted",
  voice: "Said why",
  boost: "Boosted",
};

/** A row newer than this earns the pulsing dot. An older feed gets a still one. */
const LIVE_WINDOW_MS = 48 * 60 * 60 * 1000;

const GOLD = "#ffcc5f";

const noop = () => () => {};

function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/**
 * The nomination's mark, drawn the way the left sidebar draws a nomination: the guest's round
 * photo (gold-ringed) with the show's `ShowArtwork` as a small badge pinned to the bottom-right
 * corner (one initial on the tile's dark palette, the banner being dark in both themes).
 */
function NominationMark({
  speakerSrc,
  speakerName,
  podcastSrc,
  podcastName,
}: {
  speakerSrc: string | null;
  speakerName: string;
  podcastSrc: string | null | undefined;
  podcastName: string;
}) {
  const [speakerFailed, setSpeakerFailed] = useState(false);
  return (
    <span className="relative block h-12 w-12 flex-none" aria-hidden="true">
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-purple-500/20 to-blue-500/20 ring-2 ring-[#ffcc5f] shadow-[0_0_20px_-4px_rgba(255,204,95,0.6)]">
        {speakerSrc && !speakerFailed ? (
          <Image src={speakerSrc} alt="" width={48} height={48} className="h-full w-full object-cover" onError={() => setSpeakerFailed(true)} />
        ) : (
          <span className="text-[15px] font-semibold text-gray-300">{firstChar(speakerName).toUpperCase()}</span>
        )}
      </span>
      <span className="absolute -bottom-1 -right-1 h-[22px] w-[22px] overflow-hidden rounded-[6px] ring-2 ring-[#0d0a18]">
        <ShowArtwork name={podcastName} src={podcastSrc} width={22} className="rounded-none" initialsClassName={SHOW_TILE_ON_DARK} />
      </span>
    </span>
  );
}

/** A vote this browser holds without a login cookie (the keys the sign card's recovery reads),
 *  with its stored `signature_number` (the Pages route's `localSignatureData`). */
function readLocalVote(keys: string[]): { signatureNumber: number } | null {
  try {
    for (const key of keys) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { signature_number?: number } | null;
      if (parsed) return { signatureNumber: Number(parsed.signature_number) || 0 };
    }
  } catch {
    // Storage unavailable or malformed: no local vote.
  }
  return null;
}

export function ProgressBanner({
  data,
  activities,
  localVoteKeys,
}: {
  data: ChampionHubData;
  activities: V3Activity[];
  /** `nomination_signature_<podcastId>_<handle>` candidates, for a fan the server could not see. */
  localVoteKeys: string[];
}) {
  const podcastId = data.podcast.id;
  const nomineeKey = data.nomineeIdentifier;
  const seenKey = podcastId && nomineeKey ? lastSeenKey(podcastId, nomineeKey) : null;
  // The browser's half, read once per mount (never on the server): the clock, the previous
  // look, and a vote this browser holds. Nothing renders from it until after hydration.
  const [browser] = useState(() => {
    if (typeof window === "undefined") return null;
    const t = Date.now();
    return { now: t, lastSeen: seenKey ? readLastSeen(seenKey, t) : null, localVote: readLocalVote(localVoteKeys) };
  });
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const mounted = hydrated && !!browser && !!seenKey;
  const now = browser?.now ?? 0;
  const lastSeen = browser?.lastSeen ?? null;
  const localVote = browser?.localVote ?? null;

  // Read the previous look (above) BEFORE recording this one, or every visit reads "nothing new".
  useEffect(() => {
    if (seenKey && browser) writeLastSeen(seenKey, browser.now);
  }, [seenKey, browser]);

  // The server's answer, plus a vote only this browser knows about.
  const hub = useMemo<ChampionHubData>(() => {
    if (data.actionInput.hasVoted || !localVote) return data;
    return {
      ...data,
      voterNumber: data.voterNumber || localVote.signatureNumber,
      actionInput: { ...data.actionInput, hasVoted: true },
    };
  }, [data, localVote]);
  const { actionInput, speakerName, speakerFirstName, voteCount, voterNumber, votesSinceYou, votesToMilestone, nextMilestone } = hub;
  const podcastName = hub.podcast.name || "this podcast";

  const actions = useMemo(() => buildChampionActions(actionInput), [actionInput]);
  const done = doneChampionActions(actions);
  const next = nextChampionAction(actions);
  const hasVoted = actionInput.hasVoted;

  const since = useMemo(
    () => summarizeActivitySince(activities, lastSeen ?? now - FIRST_VISIT_WINDOW_MS),
    [activities, lastSeen, now],
  );

  // Stored URLs go to next/image as they are, an old proxied one unwrapped; a person's photo may be a bare storage filename.
  const speakerSrc = useMemo(() => renderableImage(hub.speakerImageUrl, "person"), [hub.speakerImageUrl]);
  const hubAttrs = useMemo(() => dialog("champion-hub", { hub: JSON.stringify(hub), surface: "progress_banner" }), [hub]);

  if (!mounted) return <BannerPlaceholder />;

  const gold = (text: string) => <span style={{ color: GOLD }}>{text}</span>;

  const headline = hasVoted ? (
    voterNumber > 0 ? (
      <>You&apos;re voter {gold(`#${formatCount(voterNumber)}`)}</>
    ) : (
      <>You voted for {speakerFirstName}</>
    )
  ) : voteCount > 0 ? (
    <>
      {gold(formatCount(voteCount))} {voteCount === 1 ? "person wants" : "people want"} {speakerFirstName} on {podcastName}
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

  const nextLabel = next === "vote" ? `Vote for ${speakerFirstName}` : next === "voice" ? "Say why it matters" : "Share your link";
  const nextHref = hub.flowHrefs[next === "vote" ? "quick" : next === "voice" ? "voice" : "rally"];

  return (
    <section aria-label="Your progress on this nomination" className={`${BANNER_SHELL} ${BANNER_MIN_H} px-4 py-4 animate-in fade-in duration-300 sm:px-6 sm:py-5`}>
      <BannerHairline />
      {/* The touch of color: the show's violet up top, the person's gold below, both quiet. */}
      <span className="pointer-events-none absolute -right-24 -top-28 h-60 w-60 rounded-full bg-[#826bff]/25 blur-3xl" aria-hidden="true" />
      <span className="pointer-events-none absolute -bottom-32 left-8 h-56 w-56 rounded-full bg-[#ffcc5f]/10 blur-3xl" aria-hidden="true" />

      <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <NominationMark speakerSrc={speakerSrc} speakerName={speakerName} podcastSrc={hub.podcast.image_url} podcastName={hub.podcast.name || ""} />
          <div className="min-w-0">
            <p className="font-author text-[clamp(18px,2vw,22px)] font-semibold leading-tight tracking-[-0.02em]">{headline}</p>
            {subLine && (
              // One line at every width, the skeleton's (`BANNER_MIN_H`): a long "Latest: …" ends in an ellipsis, its whole text in the title.
              <p className="mt-1 truncate text-[14px] leading-snug text-white/60" title={subLine}>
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
          {/* A link into the flow (the vote on the step the flow opens): the shell's pending bar shows on the tap. */}
          <Button
            asChild
            variant="primary"
            size="sm"
            className="h-10 flex-1 px-4 text-sm font-semibold shadow-[0_0_28px_-6px_rgba(130,107,255,0.9)] md:flex-none"
          >
            <SiteLink href={nextHref}>
              <span className="relative z-10 flex items-center justify-center gap-2">{nextLabel}</span>
            </SiteLink>
          </Button>
          {/* Styled as the top nav's "Sign in": no fill, a faint wash on hover, so the primary
              next to it is the one clear call. Light ink on this dark card. */}
          <Button
            variant="text"
            size="sm"
            {...hubAttrs}
            className="h-10 flex-1 rounded-xl px-3 text-[15px] font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white hover:opacity-100 md:flex-none"
          >
            More ways to help
          </Button>
        </div>
      </div>
    </section>
  );
}
