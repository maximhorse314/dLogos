"use client";

import React, { useCallback, useMemo, useRef } from "react";
import {
  Check,
  ChevronRight,
  ChevronsRight,
  ChevronUp,
  Copy,
  HandHeart,
  HelpCircle,
  Image as ImageIcon,
  MessageSquareText,
  Quote,
  Share2,
  X,
  Zap,
} from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Button from "@/components/ui/atoms/button/Button";
import { useShare } from "@/hooks/useShare";
import { getShareUrl } from "@/components/podcast/v3/universal-share/shareMessageUtils";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { Podcast } from "@/interfaces/podcast";
import {
  buildChampionActions,
  countableChampionActions,
  doneChampionActions,
  nextChampionAction,
  type ChampionActionId,
  type ChampionActionInput,
} from "./championHubLogic";
import { ACT_TINTS, PairMark } from "./welcome/WelcomeModal";
import { proxied, type WelcomeMark } from "./welcome/welcomeMarks";
import welcomeStyles from "./welcome/welcome.module.css";

/**
 * THE CHAMPION HUB: every way a fan can push this nomination forward, in one place.
 *
 * It replaced the "Rally Toolkit" rail card, which offered four share buttons and nothing
 * else, and which opened X and Reddit by hand rather than through `useShare` (so those shares
 * were never counted). Every share here goes through the chokepoint, and every other act calls
 * the SAME page handler its own control on the page calls, so opening an act from the Hub is
 * never a second door with different behaviour.
 *
 * Two entry points share this state: the rail card below and the progress banner at the top
 * of the page. The page owns `open`, so either one opens the same modal.
 */

export type ChampionHubSurface = "rail_card" | "progress_banner";

export interface ChampionHubHandlers {
  onVote: () => void;
  onShare: () => void;
  onVoice: () => void;
  onQuestion?: () => void;
  onHighlight?: () => void;
  onBoost?: () => void;
  onCard?: () => void;
}

export interface ChampionHubData {
  podcast: Podcast;
  /** The nominee's URL segment: profile slug first, X handle as the fallback. */
  nomineeIdentifier: string;
  nomineeSlug?: string;
  nomineeXHandle?: string;
  nomineeProfileId?: string;
  speakerName: string;
  /** The nominee's raw photo URL (proxied where it is drawn); null draws initials. */
  speakerImageUrl?: string | null;
  speakerFirstName: string;
  inviteCode?: string;
  voteCount: number;
  voterNumber: number;
  votesSinceYou: number;
  viewsFromShares: number;
  nextMilestone: number;
  votesToMilestone: number;
  boostCents: number;
  actionInput: ChampionActionInput;
}

function useChampionShare(data: ChampionHubData) {
  const url = useMemo(
    () => getShareUrl(data.podcast, data.nomineeIdentifier, undefined, data.inviteCode),
    [data.podcast, data.nomineeIdentifier, data.inviteCode],
  );
  const podcastName = data.podcast.name || "this podcast";
  const tag = data.nomineeXHandle ? `@${data.nomineeXHandle.replace(/^@/, "")}` : data.speakerName;
  return useShare({
    target: {
      kind: "guest",
      podcastId: data.podcast.id,
      podcastName: data.podcast.name ?? undefined,
      podcastSlug: data.podcast.slug ?? undefined,
      nomineeSlug: data.nomineeSlug,
      nomineeXHandle: data.nomineeXHandle,
      nomineeProfileId: data.nomineeProfileId,
      nomineeName: data.speakerName,
      voteCount: data.voteCount,
      inviteCode: data.inviteCode,
    },
    surface: "champion_hub",
    url,
    text: `Help get ${tag} on ${podcastName}. Vote via @dLogosxyz`,
  });
}

/** Opens the Hub and records which entry point did it. */
export function trackChampionHubOpen(surface: ChampionHubSurface, podcastId: string) {
  captureEvent(ANALYTICS_EVENTS.nominations.championHubOpen, { surface, podcast_id: podcastId });
}

// ── The rail card ──────────────────────────────────────────────────────────

export function ChampionHubCard({
  data,
  onOpen,
}: {
  data: ChampionHubData;
  onOpen: () => void;
}) {
  const actions = useMemo(
    () => countableChampionActions(buildChampionActions(data.actionInput)),
    [data.actionInput],
  );
  const done = doneChampionActions(actions);
  const { share, copied } = useChampionShare(data);

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
      <div className="space-y-4 p-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-dld-violet">Champion Hub</p>
          <p className="font-author text-lg font-semibold leading-snug text-gray-900 dark:text-white">
            {done.length} of {actions.length} ways to help done
          </p>
          <div className="flex gap-1 pt-0.5" aria-hidden="true">
            {actions.map((a) => (
              <span
                key={a.id}
                className={`h-1.5 flex-1 rounded-full ${
                  a.done ? "bg-dld-violet" : "bg-gray-200 dark:bg-dld-white/10"
                }`}
              />
            ))}
          </div>
          <p className="pt-1 text-xs leading-snug text-gray-600 dark:text-gray-400">
            Every way to move this nomination, in one place.
          </p>
        </div>

        <div className="space-y-2.5">
          <Button
            variant="primary"
            size="sm"
            onClick={onOpen}
            className="h-10 w-full text-sm font-semibold shadow-none"
          >
            Open Champion Hub
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void share("copy_link")}
            className="h-10 w-full text-sm"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Link copied" : "Copy your link"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── The modal ──────────────────────────────────────────────────────────────

interface ActionCopy {
  title: string;
  why: string;
  doneLabel?: string;
  icon: React.ReactNode;
  tint: string;
}

function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

function actionCopy(id: ChampionActionId, data: ChampionHubData): ActionCopy {
  const first = data.speakerFirstName || data.speakerName;
  switch (id) {
    case "vote":
      return {
        title: `Vote for ${first}`,
        why: "Each vote moves this up the board.",
        doneLabel: data.voterNumber > 0 ? `Voter #${formatCount(data.voterNumber)}` : "Voted",
        icon: <ChevronUp className="h-5 w-5" />,
        tint: "bg-dld-violet/10 text-dld-violet",
      };
    case "share":
      return {
        title: "Share your link",
        why:
          data.viewsFromShares > 0
            ? `Your link has brought ${formatCount(data.viewsFromShares)} ${data.viewsFromShares === 1 ? "visit" : "visits"}.`
            : data.inviteCode
              ? "Votes from your link count for you."
              : // No invite code before a vote, so there is nothing to credit yet.
                "Each share can bring in more votes.",
        icon: <Share2 className="h-5 w-5" />,
        tint: "bg-dld-violet/10 text-dld-violet",
      };
    case "voice":
      return {
        title: "Say why it matters",
        why: "Your reason shows with your vote.",
        doneLabel: "Added",
        icon: <MessageSquareText className="h-5 w-5" />,
        tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "question":
      return {
        title: "Ask a thoughtful question",
        why: "Fans upvote what they want asked.",
        icon: <HelpCircle className="h-5 w-5" />,
        tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "highlight":
      return {
        title: "Submit a post that backs this",
        why: "Tweets and clips show on this page.",
        icon: <Quote className="h-5 w-5" />,
        tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "boost":
      return {
        title: "Boost it",
        why: "Put this in front of more people.",
        doneLabel:
          data.boostCents > 0 ? `Boosted $${Math.round(data.boostCents / 100)}` : "Boosted",
        icon: <Zap className="h-5 w-5" />,
        tint: "bg-sky-500/10 text-[#215D86] dark:text-[#8FCDF0]",
      };
    case "pledge":
      return {
        title: "Pledge to a cause",
        why: "Charged only if the episode happens.",
        icon: <HandHeart className="h-5 w-5" />,
        tint: "bg-dld-gold2/15 text-dld-goldInk",
      };
    case "card":
      return {
        title: "Pick a share card",
        why: "Choose the image your post carries.",
        icon: <ImageIcon className="h-5 w-5" />,
        tint: "bg-dld-violet/10 text-dld-violet",
      };
  }
}

/** The page handler behind each act. Pledging has none while it is coming soon. */
function handlerForAction(
  id: ChampionActionId,
  handlers: ChampionHubHandlers,
): (() => void) | undefined {
  switch (id) {
    case "vote":
      return handlers.onVote;
    case "share":
      return handlers.onShare;
    case "voice":
      return handlers.onVoice;
    case "question":
      return handlers.onQuestion;
    case "highlight":
      return handlers.onHighlight;
    case "boost":
      return handlers.onBoost;
    case "pledge":
      return undefined;
    case "card":
      return handlers.onCard;
  }
}

/** Icon tints for the dark section, per act family (the modal's tints are for paper). */
const DARK_TINT: Record<ChampionActionId, string> = {
  vote: "bg-[#826bff]/20 text-[#c4b8ff]",
  share: "bg-[#826bff]/20 text-[#c4b8ff]",
  card: "bg-[#826bff]/20 text-[#c4b8ff]",
  voice: "bg-emerald-400/15 text-emerald-300",
  question: "bg-emerald-400/15 text-emerald-300",
  highlight: "bg-emerald-400/15 text-emerald-300",
  boost: "bg-sky-400/15 text-sky-300",
  pledge: "bg-[#ffcc5f]/15 text-[#ffcc5f]",
};

// ── The page section ───────────────────────────────────────────────────────

/**
 * THE CHAMPION HUB AS A SECTION, above Supporters (Brian, 2026-09-26). Same acts, same handlers
 * and same rules as the rail card and the modal, laid out as tiles on the dark /spin-style
 * panel so it breaks the page's run of paper sections. Deliberately not in the nav pills.
 * Acts run directly (no modal to close first).
 *
 * Compact on purpose (Brian's review, 2026-09-28, "following the welcome modal's style"): a
 * modest title, one short line of standing, the meter, and tiles of one line each.
 */
export function ChampionHubSection({
  data,
  handlers,
}: {
  data: ChampionHubData;
  handlers: ChampionHubHandlers;
}) {
  const actions = useMemo(() => buildChampionActions(data.actionInput), [data.actionInput]);
  const countable = countableChampionActions(actions);
  const done = doneChampionActions(actions);
  const { share, copied } = useChampionShare(data);
  const hasVoted = data.actionInput.hasVoted;
  const tiles = actions.filter((a) => a.id !== "share");
  const shareCopy = actionCopy("share", data);
  const milestonePct =
    data.nextMilestone > 0
      ? Math.max(4, Math.min(100, Math.round((data.voteCount / data.nextMilestone) * 100)))
      : 0;

  const standing = hasVoted
    ? data.voterNumber > 0
      ? `You're voter #${formatCount(data.voterNumber)}.${
          data.votesSinceYou > 0
            ? ` ${formatCount(data.votesSinceYou)} ${data.votesSinceYou === 1 ? "person" : "people"} voted after you.`
            : ""
        }`
      : "You voted."
    : `${formatCount(data.voteCount)} ${data.voteCount === 1 ? "person wants" : "people want"} this. Add your vote.`;

  return (
    <div
      aria-labelledby="champion-hub-section-title"
      role="region"
      className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d0a18] text-white shadow-[0_30px_100px_-40px_rgba(130,107,255,0.5)]"
      data-champion-hub-section
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]"
        aria-hidden="true"
      />
      <span className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-[#826bff]/25 blur-3xl" aria-hidden="true" />

      <div className="relative space-y-4 p-3.5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#ffcc5f]">Champion Hub</p>
            <h2
              id="champion-hub-section-title"
              className="mt-1 font-author text-[clamp(20px,2.4vw,24px)] font-semibold leading-tight tracking-[-0.015em]"
            >
              Help get {data.speakerName} on {data.podcast.name || "this podcast"}
            </h2>
            <p className="mt-1 text-sm text-white/60">{standing}</p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex gap-1" aria-hidden="true">
              {countable.map((a) => (
                <span key={a.id} className={`h-1.5 w-4 rounded-full ${a.done ? "bg-[#ffcc5f]" : "bg-white/15"}`} />
              ))}
            </div>
            <p className="whitespace-nowrap text-xs font-semibold text-white/70">{`${done.length} of ${countable.length} done`}</p>
          </div>
        </div>

        {data.nextMilestone > 0 && (
          <div>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-semibold">{formatCount(data.voteCount)} votes</span>
              <span className="text-white/55">Goal {formatCount(data.nextMilestone)}</span>
            </div>
            {/* The sign card's meter, on dark: one solid violet with its soft glow, no gradient. */}
            <div className="mt-1.5 h-1.5 rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#826bff] shadow-[0_0_12px_2px_rgba(130,107,255,0.55)]"
                style={{ width: `${milestonePct}%` }}
              />
            </div>
          </div>
        )}

        {/* Sharing leads: it is the act that brings the next votes. */}
        <div className="flex flex-col gap-2.5 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${DARK_TINT.share}`}>
              {shareCopy.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">{shareCopy.title}</span>
              <span className="block text-[13px] leading-snug text-white/60" data-champion-why>
                {shareCopy.why}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void share("copy_link")}
              className="h-8 gap-1.5 px-3 text-[13px] font-semibold shadow-[0_0_20px_-6px_rgba(130,107,255,0.9)]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            {/* On a phone X and Reddit show their marks alone (the aria-label names them) and
                More options is More, so the row fits on one line. */}
            <button
              type="button"
              onClick={() => void share("x")}
              aria-label="Share on X"
              className="inline-flex h-8 min-w-[32px] items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] sm:px-2.5"
            >
              <Icon variant="x" className="h-3.5 w-3.5 [&_path]:fill-current" />
              <span className="hidden sm:inline">X</span>
            </button>
            <button
              type="button"
              onClick={() => void share("reddit")}
              aria-label="Share on Reddit"
              className="inline-flex h-8 min-w-[32px] items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] sm:px-2.5"
            >
              <Icon variant="reddit" className="h-3.5 w-3.5 text-[#FF4500] [&_path]:fill-current" />
              <span className="hidden sm:inline">Reddit</span>
            </button>
            <button
              type="button"
              onClick={handlers.onShare}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg px-2 text-[13px] font-medium text-[#c4b8ff] transition-colors hover:bg-white/[0.06]"
            >
              <span className="sm:hidden">More</span>
              <span className="hidden sm:inline">More options</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <ul className="grid gap-2 sm:grid-cols-2">
          {tiles.map((action) => {
            const copy = actionCopy(action.id, data);
            const handler = handlerForAction(action.id, handlers);
            const inert =
              action.comingSoon || !handler || (action.id === "vote" && action.done);
            const surface = action.done
              ? "bg-[#ffcc5f]/[0.06] ring-[#ffcc5f]/40"
              : "bg-white/[0.04] ring-white/10";
            // One grid for every tile: the badge sits beside the title on a phone, so the line
            // under it keeps the full width, and beside both lines from sm up.
            const tileGrid =
              "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 [grid-template-areas:'icon_title_chip'_'icon_why_why'] sm:[grid-template-areas:'icon_title_chip'_'icon_why_chip']";
            const body = (
              <>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl [grid-area:icon] ${DARK_TINT[action.id]}`}>
                  {copy.icon}
                </span>
                <span className="min-w-0 text-[15px] font-semibold [grid-area:title]">{copy.title}</span>
                {action.comingSoon ? (
                  <span className="inline-flex items-center justify-self-end whitespace-nowrap rounded-full bg-[#ffcc5f]/15 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f] [grid-area:chip]">
                    Coming soon
                  </span>
                ) : action.done ? (
                  <span className="inline-flex items-center gap-1 justify-self-end whitespace-nowrap rounded-full bg-[#ffcc5f]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f] ring-1 ring-[#ffcc5f]/45 [grid-area:chip]">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {copy.doneLabel ?? "Done"}
                  </span>
                ) : null}
                <span className="min-w-0 text-[13px] leading-snug text-white/60 [grid-area:why]" data-champion-why>
                  {copy.why}
                </span>
              </>
            );
            return (
              <li key={action.id}>
                {inert ? (
                  <div className={`h-full rounded-2xl p-3 ring-1 ${tileGrid} ${surface}`}>{body}</div>
                ) : (
                  <button
                    type="button"
                    onClick={handler}
                    className={`h-full w-full rounded-2xl p-3 text-left ring-1 transition duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07] hover:ring-white/25 ${tileGrid} ${surface}`}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Each act's family in the modal: the welcome modal's gradient tints, by what the act is. */
const MODAL_TINT: Record<ChampionActionId, keyof typeof ACT_TINTS> = {
  vote: "violet",
  share: "sky",
  voice: "gold",
  question: "emerald",
  highlight: "violet",
  boost: "sky",
  pledge: "gold",
  card: "violet",
};

/** The gold call at the foot of the modal, for the ONE next step (nextChampionAction). */
const NEXT_CALL: Partial<Record<ChampionActionId, string>> = {
  vote: "Vote now",
  voice: "Add your reason",
  share: "Share your link",
};

/**
 * THE CHAMPION HUB MODAL, built on the welcome modal's classic design (2026-09-29): the same
 * dark glass sheet, the guest and the show large with the gold chevrons between them, a row of
 * numbers, the acts as tiles, and one gold call at the foot. Where the welcome greets a
 * newcomer, the Hub is what a fan comes back to, so the acts carry done / coming-soon chips and
 * the call is the fan's next step rather than always the vote.
 */
export function ChampionHubModal({
  open,
  onOpenChange,
  data,
  handlers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: ChampionHubData;
  handlers: ChampionHubHandlers;
}) {
  const reduce = useReducedMotion() ?? false;
  const animate = !reduce;
  const panelRef = useRef<HTMLDivElement>(null);
  const actions = useMemo(() => buildChampionActions(data.actionInput), [data.actionInput]);
  const countable = countableChampionActions(actions);
  const done = doneChampionActions(actions);
  const next = nextChampionAction(actions);
  const { share, copied } = useChampionShare(data);
  const hasVoted = data.actionInput.hasVoted;
  const podcastName = data.podcast.name || "this podcast";
  const tiles = actions.filter((a) => a.id !== "share");
  const shareCopy = actionCopy("share", data);

  const personMark = useMemo<WelcomeMark>(
    () => ({ name: data.speakerName, src: proxied(data.speakerImageUrl ?? null, true) }),
    [data.speakerName, data.speakerImageUrl],
  );
  const showMark = useMemo<WelcomeMark>(
    () => ({ name: podcastName, src: proxied(data.podcast.image_url ?? null) }),
    [podcastName, data.podcast.image_url],
  );

  /*
   * Close first, act second. Every act here opens another takeover or scrolls the page, and
   * both misbehave under an open Radix dialog: its focus trap fights the next modal, and its
   * scroll lock swallows the scroll. The act waits out the exit, and the dialog skips handing
   * focus back to its trigger, because focusing a button at the top of the page cancels a
   * smooth scroll that is already on its way down.
   */
  const actedRef = useRef(false);
  const run = useCallback(
    (fn?: () => void) => {
      if (!fn) return;
      actedRef.current = true;
      onOpenChange(false);
      window.setTimeout(fn, 260);
    },
    [onOpenChange],
  );

  const milestonePct =
    data.nextMilestone > 0
      ? Math.max(4, Math.min(100, Math.round((data.voteCount / data.nextMilestone) * 100)))
      : 0;

  const standing = hasVoted
    ? data.voterNumber > 0
      ? `You're voter #${formatCount(data.voterNumber)}.${
          data.votesSinceYou > 0
            ? ` ${formatCount(data.votesSinceYou)} ${data.votesSinceYou === 1 ? "person has" : "people have"} voted since you.`
            : ""
        } Here is what else moves it.`
      : "You voted. Here is what else moves it."
    : `${formatCount(data.voteCount)} ${data.voteCount === 1 ? "person has" : "people have"} voted. Yours is the next one.`;

  const stats: { key: string; value: string; label: string; accent?: "gold" }[] = [
    { key: "votes", value: formatCount(data.voteCount), label: data.voteCount === 1 ? "vote" : "votes" },
  ];
  if (data.nextMilestone > 0) {
    stats.push({
      key: "goal",
      value: formatCount(data.nextMilestone),
      label: data.votesToMilestone > 0 ? `goal, ${formatCount(data.votesToMilestone)} to go` : "goal",
    });
  }
  if (hasVoted && data.voterNumber > 0) {
    stats.push({ key: "spot", value: `#${formatCount(data.voterNumber)}`, label: "your spot", accent: "gold" });
  }

  const nextHandler = handlerForAction(next, handlers);
  const nextLabel = NEXT_CALL[next];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[110] bg-[#07050d]/70 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            // Land on the panel itself, so the X wears no focus ring before a key is pressed.
            e.preventDefault();
            panelRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            if (actedRef.current) {
              e.preventDefault();
              actedRef.current = false;
            }
          }}
          className="fixed inset-x-0 bottom-0 z-[110] mx-auto flex max-h-[94dvh] w-full max-w-[680px] flex-col outline-none sm:inset-x-4 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2"
          data-champion-hub-modal
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={animate ? { y: 60, opacity: 0, scale: 0.97 } : false}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[32px] border border-white/10 bg-[#0d0a18]/95 text-white shadow-[0_40px_140px_-20px_rgba(130,107,255,0.55)] outline-none backdrop-blur-2xl sm:rounded-[32px]"
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]" aria-hidden="true" />
            <span className="mx-auto mt-2.5 block h-1 w-10 flex-none rounded-full bg-white/20 sm:hidden" aria-hidden="true" />

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {/* ── Who, where, and how far along ─────────────────────── */}
              <div className="relative overflow-hidden px-5 pb-4 pt-3 sm:px-8 sm:pt-4">
                <span className={`pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[#826bff]/30 blur-3xl ${welcomeStyles.glow}`} aria-hidden="true" />
                <span
                  className={`pointer-events-none absolute -left-24 top-16 h-64 w-64 rounded-full bg-[#ffcc5f]/[0.13] blur-3xl ${welcomeStyles.glow}`}
                  style={{ animationDelay: "-3.5s" }}
                  aria-hidden="true"
                />
                <svg className="pointer-events-none absolute left-1/2 top-[40px] -translate-x-1/2 text-white/[0.06]" width="560" height="560" viewBox="0 0 560 560" fill="none" aria-hidden="true">
                  {[80, 140, 200, 260].map((r) => (
                    <circle key={r} cx="280" cy="280" r={r} stroke="currentColor" />
                  ))}
                </svg>

                <div className="relative flex items-center justify-between gap-3">
                  <span className="inline-flex items-center rounded-full bg-white/[0.06] px-3 py-1 text-[12.5px] font-semibold text-[#ffcc5f] ring-1 ring-white/10">
                    Champion Hub
                  </span>
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>

                <div className="relative mt-2 flex items-center justify-center gap-4 sm:gap-6">
                  <PairMark mark={personMark} kind="person" delay={0.08} animate={animate} />
                  <ChevronsRight className={`h-8 w-8 flex-none text-[#ffcc5f] ${welcomeStyles.chevrons}`} strokeWidth={2.5} aria-hidden="true" />
                  <PairMark mark={showMark} kind="show" delay={0.18} animate={animate} />
                </div>

                <div className="relative mt-4">
                  <DialogPrimitive.Title className="mx-auto max-w-[24ch] text-balance text-center font-author text-[clamp(26px,4.6vw,34px)] font-semibold leading-[1.06] tracking-[-0.025em]">
                    Help get <span className="text-[#ffcc5f]">{data.speakerName}</span> on{" "}
                    <span className="text-[#c4b8ff]">{podcastName}</span>
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mx-auto mt-2 max-w-[50ch] text-pretty text-center text-[14.5px] leading-relaxed text-white/65">
                    {standing}
                  </DialogPrimitive.Description>
                </div>

                <div
                  className="relative mt-4 grid gap-2 sm:gap-2.5"
                  style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
                >
                  {stats.map((stat) => (
                    <div
                      key={stat.key}
                      className={`flex flex-col items-center justify-center rounded-2xl px-2 py-2.5 text-center ring-1 sm:px-3 ${
                        stat.accent === "gold"
                          ? "bg-[#ffcc5f]/[0.08] ring-[#ffcc5f]/35"
                          : "bg-white/[0.04] ring-white/10"
                      }`}
                    >
                      <p
                        className={`font-author text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[30px] ${
                          stat.accent === "gold" ? "text-[#ffcc5f]" : "text-white"
                        }`}
                        data-champion-stat={stat.key}
                      >
                        {stat.value}
                      </p>
                      <p className="mt-1 text-[12.5px] leading-tight text-white/55">{stat.label}</p>
                      {stat.key === "votes" && milestonePct > 0 && (
                        <div className="mt-2 h-1.5 w-full max-w-[120px] rounded-full bg-white/10" aria-hidden="true">
                          <div className="h-full rounded-full bg-[#826bff] shadow-[0_0_12px_2px_rgba(130,107,255,0.55)]" style={{ width: `${milestonePct}%` }} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* ── What you can do ─────────────────────────────────────── */}
              <section aria-labelledby="champion-acts-title" className="border-t border-white/[0.07] px-5 pb-5 pt-3.5 sm:px-8">
                <div className="flex items-center justify-between gap-3">
                  <h3 id="champion-acts-title" className="font-author text-[18px] font-semibold tracking-[-0.01em]">
                    Ways to help
                  </h3>
                  <div className="flex items-center gap-2.5">
                    <div className="flex gap-1" aria-hidden="true">
                      {countable.map((a) => (
                        <span key={a.id} className={`h-1.5 w-4 rounded-full ${a.done ? "bg-[#ffcc5f]" : "bg-white/15"}`} />
                      ))}
                    </div>
                    <p className="whitespace-nowrap text-xs font-semibold text-white/70">{`${done.length} of ${countable.length} done`}</p>
                  </div>
                </div>

                {/* Sharing leads: it is the act that brings the next votes. */}
                <div className="mt-2.5 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] ${ACT_TINTS.sky.tint}`}>
                      {shareCopy.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{shareCopy.title}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-white/60" data-champion-why>
                        {shareCopy.why}
                      </span>
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void share("copy_link")}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-b from-[#9d88ff] to-[#6d4fe6] px-3.5 text-[13.5px] font-bold text-white shadow-[0_6px_18px_-6px_rgba(130,107,255,0.9)] transition hover:brightness-110 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copied ? "Copied" : "Copy link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void share("x")}
                      aria-label="Share on X"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                    >
                      <Icon variant="x" className="h-3.5 w-3.5 [&_path]:fill-current" />X
                    </button>
                    <button
                      type="button"
                      onClick={() => void share("reddit")}
                      aria-label="Share on Reddit"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                    >
                      <Icon variant="reddit" className="h-3.5 w-3.5 text-[#FF4500] [&_path]:fill-current" />
                      Reddit
                    </button>
                    <button
                      type="button"
                      onClick={() => run(handlers.onShare)}
                      className="inline-flex h-9 items-center gap-0.5 rounded-full px-2.5 text-[13.5px] font-medium text-[#c4b8ff] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                    >
                      More options
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {tiles.map((action, i) => {
                    const copy = actionCopy(action.id, data);
                    const handler = handlerForAction(action.id, handlers);
                    const tint = ACT_TINTS[MODAL_TINT[action.id]];
                    // Voting twice is not a thing, so a done vote is a statement, not a button.
                    const inert = action.comingSoon || !handler || (action.id === "vote" && action.done);
                    const spanTwo = tiles.length % 2 === 1 && i === tiles.length - 1;
                    const surface = action.done ? "bg-[#ffcc5f]/[0.06] ring-[#ffcc5f]/40" : "bg-white/[0.04] ring-white/10";
                    // The chip follows the title and wraps under it when the tile is narrow, so a
                    // title never breaks to make room for it.
                    const chip = action.comingSoon ? (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#ffcc5f]/15 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f]">
                        Coming soon
                      </span>
                    ) : action.done ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#ffcc5f]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f] ring-1 ring-[#ffcc5f]/45">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {copy.doneLabel ?? "Done"}
                      </span>
                    ) : null;
                    const body = (
                      <>
                        <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] ${tint.tint}`}>
                          {copy.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="whitespace-nowrap text-[15px] font-semibold text-white">{copy.title}</span>
                            {chip}
                          </span>
                          <span className="mt-0.5 block text-[13px] leading-snug text-white/60" data-champion-why>
                            {copy.why}
                          </span>
                        </span>
                      </>
                    );
                    return (
                      <motion.li
                        key={action.id}
                        className={spanTwo ? "sm:col-span-2" : undefined}
                        initial={animate ? { opacity: 0, y: 12 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.2 + i * 0.05, ease: [0.2, 0, 0, 1] }}
                      >
                        {inert ? (
                          <div className={`flex h-full items-center gap-3 rounded-2xl p-3 ring-1 ${surface}`}>{body}</div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => run(handler)}
                            className={`flex h-full w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f] ${surface} ${tint.ring}`}
                            data-champion-act={action.id}
                          >
                            {body}
                          </button>
                        )}
                      </motion.li>
                    );
                  })}
                </ul>
              </section>
            </div>

            {/* ── The one call: the fan's next step ─────────────────────── */}
            <div className="flex flex-none flex-col-reverse items-stretch gap-2 border-t border-white/10 bg-black/30 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-8">
              <DialogPrimitive.Close className="h-11 flex-none rounded-full px-4 text-[14px] font-semibold text-white/70 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
                Back to the page
              </DialogPrimitive.Close>
              {nextLabel && nextHandler && (
                <span className="relative flex-none">
                  <span className={`pointer-events-none absolute -inset-2 rounded-full bg-[#ffcc5f]/35 blur-xl ${welcomeStyles.glow}`} aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => run(nextHandler)}
                    className="relative h-12 w-full rounded-full bg-gradient-to-b from-[#ffe08a] to-[#ffcc5f] px-7 text-[16px] font-bold text-[#1a1206] shadow-[0_6px_0_0_#7a5516] transition active:translate-y-[4px] active:shadow-[0_2px_0_0_#7a5516] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    data-champion-next={next}
                  >
                    {nextLabel}
                  </button>
                </span>
              )}
            </div>
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
