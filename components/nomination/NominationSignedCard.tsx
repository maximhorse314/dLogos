"use client";

import React from "react";
import Text from "@/components/ui/atoms/typography/Text";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/atoms/button/Button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Check, Info, Lightbulb, MessageSquare, Share2, Video } from "lucide-react";
import { NominationBackingRow } from "./NominationBackingRow";
import { NOMINATION_RAIL_COPY as COPY } from "./nominationPledgeCopy";

/**
 * THE VOTED CARD (sign-card spec v3(c), v3.1).
 *
 * The card a fan sees once they have voted, and what it is for is the NEXT act rather than the
 * one they just performed. So the confirmation is a line on the meter's own row (v3.1) instead
 * of a band of its own, and the space that band used to take goes to the actions: Share as the
 * primary, the shared Pledge / Boost backing row under it, and a quiet icon row for the three
 * smaller ways to shape the conversation.
 *
 * WHAT REPLACED WHAT, so the diff is legible: "Take the next step!" was a violet button whose
 * label named no act (and carried an exclamation mark, which d7 bans); it is now an eyebrow
 * over a Share button that says what it does. "Add Your Voice" was a full-width ghost button
 * for one of three equally small acts; the three sit together as icons now, which is what makes
 * them read as optional.
 *
 * THE ORDINAL IS A REAL READ, NEVER A GUESS. `signatureNumber` comes from the signer-stats read
 * or from the signature the vote returned. When neither answers it is 0, and a "#0" or an
 * invented position is a false claim about where someone stands on a public board, so that case
 * renders the fallback sentence instead of a number.
 */

/**
 * THE VOTE CARD'S SURFACE, shared by the voted card and the sign form so the two states of the
 * one card cannot drift (Brian, 2026-09-26, from the airy prototype): larger radius, a hairline
 * ring instead of a border, and a deep soft shadow that lifts it off the page, in both themes as
 * the prototype has it. The shadow reaches 28px past each side and 56px below, so the card needs
 * that much unclipped room around it: the desktop rail's scroll box provides it (see the page).
 */
export const VOTE_CARD_SURFACE =
  "overflow-hidden rounded-[24px] border-0 bg-[#fdfaf5] ring-1 ring-[#342249]/[0.08] " +
  "shadow-[0_1px_0_rgba(52,34,73,0.04),0_28px_64px_-36px_rgba(52,34,73,0.42)] " +
  "dark:bg-[#171226] dark:ring-white/[0.08]";

/** The prototype card's padding, for both states. */
export const VOTE_CARD_PADDING = "p-6 sm:p-7";

interface NominationSignedCardProps {
  signatureCount: number;
  signatureNumber: number;
  onShareClick: () => void;
  /** Opens the comment flow. The write icon falls back to this when no explicit
   *  `onWriteClick` is passed, so an existing caller keeps its behaviour. */
  onVoiceClick: () => void;
  /* ── The backing row (AR-7). See `NominationBackingRow` for what each means. ── */
  onPledge?: () => void;
  onBoost?: () => void;
  /**
   * Rally from the fan's own position (item 29): clicking "You are voter #13" opens the
   * share step with a card that carries that number.
   *
   * Only wired when the ordinal is REAL. The fallback sentence has no number in it, so
   * there is nothing to personalize a card with and the line stays plain text — the same
   * rule the ordinal itself follows.
   */
  onVoterNumberClick?: (voterNumber: number) => void;
  /* ── The secondary row (v3(c)). A missing handler means a missing button: the three
       acts are optional, and an icon that does nothing teaches nothing. ── */
  onRecordClick?: () => void;
  onWriteClick?: () => void;
  onShapeClick?: () => void;
  /** Rendered under the card's actions: the recent-votes list. */
  footer?: React.ReactNode;
}

// Format helpers
function formatCount(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}K`;
  }
  return count.toLocaleString();
}

/** One shape for the three quiet acts: 36px, icon only, its name in the tooltip. */
function SecondaryAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          data-signed-action
          className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

export function NominationSignedCard({
  signatureCount,
  signatureNumber,
  onShareClick,
  onVoiceClick,
  onPledge,
  onBoost,
  onVoterNumberClick,
  onRecordClick,
  onWriteClick,
  onShapeClick,
  footer,
}: NominationSignedCardProps) {
  const milestone = getFOMOMilestone(signatureCount);
  const progress = Math.min((signatureCount / milestone) * 100, 100);
  const writeHandler = onWriteClick ?? onVoiceClick;
  const hasSecondaryRow = Boolean(onRecordClick || writeHandler || onShapeClick);
  const hasOrdinal = signatureNumber > 0;
  /* Both halves are required: a handler with no real ordinal has no number to
     carry onto a card, and an ordinal with no handler is just the confirmation. */
  const rallyFromOrdinal = hasOrdinal && onVoterNumberClick ? onVoterNumberClick : null;

  return (
    <div>
      <TooltipProvider delayDuration={150}>
        <Card className={VOTE_CARD_SURFACE}>
          <CardContent className={VOTE_CARD_PADDING}>
            {/* Signature Counter - Change.org style */}
            <div className="text-center">
              <div className="mb-5">
                <span className="text-5xl font-black tracking-tight text-gray-900 dark:text-white">
                  {signatureCount.toLocaleString()}
                </span>
                <div className="flex items-center justify-center gap-1 mt-2">
                  <Text variant="bodyS" as="span" className="text-gray-600 dark:text-gray-400 font-medium">
                    Verified Votes
                  </Text>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
                        aria-label="About votes"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" sideOffset={6} className="z-50 max-w-[200px]">
                      <p>dLogos verifies that votes are from real people.</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>

              {/* Progress bar. Static by design: this bar sits on the page forever, so
                  the old glow-pulse / gradient-flow / light-beam loops repainted (and the
                  light-beam re-layouted via `left`) every frame at idle -- the jank the
                  profiler flagged. Keep the gradient look, drop the perpetual motion. */}
              <div className="relative h-2.5 rounded-full overflow-visible">
                <div className="absolute inset-0 bg-gray-200 dark:bg-dld-white/10 rounded-full shadow-inner" />
                <div
                  className="absolute -inset-1 rounded-full opacity-50 blur-md"
                  style={{
                    width: `calc(${progress}% + 8px)`,
                    background: "linear-gradient(90deg, #826bff, #826bff, #826bff)",
                  }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full overflow-hidden"
                  style={{ width: `${progress}%` }}
                >
                  <div
                    className="absolute inset-0"
                    style={{
                      background: "linear-gradient(90deg, #826bff 0%, #826bff 50%, #826bff 100%)",
                    }}
                  />
                  <div
                    className="absolute inset-x-0 top-0 h-1/2 rounded-t-full"
                    style={{
                      background:
                        "linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0) 100%)",
                    }}
                  />
                </div>
              </div>
              {/* v3.1: the confirmation lives HERE, on the meter's own row, rather than in a
                  band below it. The fan's ordinal IS the confirmation, so the two facts share
                  one line: where they stand, and what the campaign is reaching for. */}
              <div className="flex items-center justify-between mt-2">
                {/*
                 * The ordinal doubles as a rally control (item 29). It is a real
                 * <button> rather than a click handler on the <p>, so it is
                 * reachable by keyboard and announced as the action it is; its
                 * tooltip says where it goes, because "You are voter #13" does not
                 * look like a door on its own.
                 */}
                {rallyFromOrdinal ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => rallyFromOrdinal(signatureNumber)}
                        data-voter-ordinal
                        className="flex items-center gap-1 rounded-md text-[13.5px] font-medium text-emerald-600 underline decoration-dotted underline-offset-4 transition-colors hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
                      >
                        <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} />
                        {COPY.voterOrdinal(signatureNumber)}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top">{COPY.voterOrdinalShare}</TooltipContent>
                  </Tooltip>
                ) : (
                  <p className="flex items-center gap-1 text-[13.5px] font-medium text-emerald-600 dark:text-emerald-400">
                    <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} />
                    {hasOrdinal ? COPY.voterOrdinal(signatureNumber) : COPY.voteConfirmedFallback}
                  </p>
                )}
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Next goal: {formatCount(milestone)}
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-6">
              <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {COPY.nextStepEyebrow}
              </p>

              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={onShareClick}
                className="nom-cta h-[42px] w-full text-base"
              >
                <Share2 className="h-4 w-4" />
                {COPY.shareLabel}
              </Button>

              <NominationBackingRow onPledge={onPledge} onBoost={onBoost} className="mt-2.5" />

              {hasSecondaryRow && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  {onRecordClick && (
                    <SecondaryAction label={COPY.recordVideo} onClick={onRecordClick}>
                      <Video className="h-[18px] w-[18px]" />
                    </SecondaryAction>
                  )}
                  {writeHandler && (
                    <SecondaryAction label={COPY.sayWhy} onClick={writeHandler}>
                      <MessageSquare className="h-[18px] w-[18px]" />
                    </SecondaryAction>
                  )}
                  {onShapeClick && (
                    <SecondaryAction label={COPY.suggestTopics} onClick={onShapeClick}>
                      <Lightbulb className="h-[18px] w-[18px]" />
                    </SecondaryAction>
                  )}
                </div>
              )}
            </div>
            {footer}
          </CardContent>
        </Card>
      </TooltipProvider>
    </div>
  );
}
