"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Zap } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/utils/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { BoostHistoryItem } from "@/hooks/useNominationBoostSummary";
import { BACKING_FILL_BOOST } from "@/components/nomination/backingButtonFill";

/**
 * THE BOOST RAIL CARD, as SOCIAL PROOF plus one door (t123).
 *
 * It used to be the whole boost flow: a slider, a reach line, a fetch, and a
 * full-page redirect to Stripe. That flow now lives in the nominate takeover
 * (`FlowEntry {kind:"boost"}`), which every boost control on the page opens
 * through the ONE engage seam — so this card keeps what a rail card is for
 * (the total, the count, the recent boosters, "you contributed") and offers
 * one button that opens the same modal the backing row and the section nav
 * open. Two implementations of "how a fan boosts" is exactly the divergence
 * the vote surfaces spent a month collapsing.
 */

// Compact "3d ago" / "5h ago" formatter — duplicated from guest page so the
// card stays self-contained.
function formatBoostRelativeTime(iso: string | null): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  if (diff < 2592000) return `${Math.floor(diff / 604800)}w ago`;
  if (diff < 31536000) return `${Math.floor(diff / 2592000)}mo ago`;
  return `${Math.floor(diff / 31536000)}y ago`;
}

interface NominationBoostCardProps {
  podcastId: string;
  /** Nominee's profiles.id — canonical boost identity (works for X-less nominees). */
  nomineeProfileId: string;
  /** Nominee handle, only used to read legacy handle-keyed anon-boost
   *  localStorage entries written before boosts went id-keyed. */
  xHandle?: string | null;
  /** Opens the boost takeover. The card's one door; undefined renders no button. */
  onBoost?: () => void;
  /** Public read of paid boosts → "N people boosted $X". */
  boostCount?: number;
  totalAmountCents?: number;
  /** Recent paid boosts to render as a rotating "people who boosted" list. */
  recentBoosts?: BoostHistoryItem[];
  /** Current user's cumulative paid boost on this nomination (server-side, auth-aware). */
  myAmountCents?: number;
  /** Current user's profile id — used to tag their row in the rotating list with "You". */
  currentProfileId?: string | null;
  className?: string;
}

/** localStorage key for the local boost mirror. Written by the takeover's
 *  commit (`writeLocalBoostCents`, on the SERVER's paid confirmation) and read
 *  here so a booster with no profile still sees "You contributed $X" before the
 *  summary read catches up. Keyed by nominee profile id; legacy entries were
 *  handle-keyed and are still read. */
function getAnonBoostStorageKey(podcastId: string, nomineeProfileId: string): string {
  return `dlogos.boost.${podcastId}.${nomineeProfileId}`;
}

export function NominationBoostCard({
  podcastId,
  nomineeProfileId,
  xHandle,
  onBoost,
  boostCount = 0,
  totalAmountCents = 0,
  recentBoosts = [],
  myAmountCents = 0,
  currentProfileId = null,
  className = "",
}: NominationBoostCardProps) {
  // Anonymous-user fallback: server can't tell us my_amount_cents without a
  // profile_id, so we mirror the value into localStorage when the ?boost=success
  // redirect arrives (see guest page effect). Hydrate from there if the server
  // value is 0.
  const [anonAmountCents, setAnonAmountCents] = useState<number>(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const keys = [
      getAnonBoostStorageKey(podcastId, nomineeProfileId),
      // Legacy handle-keyed entries written before boosts went id-keyed.
      ...(xHandle
        ? [
            `dlogos.boost.${podcastId}.${xHandle.toLowerCase()}`,
            `dlogos.boost.${podcastId}.${xHandle.replace(/^@/, "").toLowerCase()}`,
          ]
        : []),
    ];
    let best = 0;
    for (const key of keys) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as { amount_cents?: number };
        if (typeof parsed?.amount_cents === "number") {
          best = Math.max(best, parsed.amount_cents);
        }
      } catch {
        /* ignore malformed */
      }
    }
    if (best > 0) setAnonAmountCents(best);
  }, [podcastId, nomineeProfileId, xHandle]);

  const effectiveMyAmountCents = Math.max(myAmountCents ?? 0, anonAmountCents);
  const hasBoosted = effectiveMyAmountCents > 0;
  const myAmountUsd = Math.round(effectiveMyAmountCents / 100);

  const totalUsd = Math.round(totalAmountCents / 100);

  return (
    <div
      data-boost-card
      className={`relative bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm rounded-xl border border-gray-200 dark:border-dld-white/10 dark:shadow-none shadow-sm p-5 ${className}`}
    >
      {hasBoosted && (
        <div className="mb-4 -mt-1 flex items-center gap-2 rounded-lg border border-[rgba(2,132,199,0.28)] bg-[#E3EEF7] dark:border-[rgba(56,189,248,0.3)] dark:bg-[rgba(56,189,248,0.12)] px-3 py-2">
          <Zap className="w-3.5 h-3.5 shrink-0 text-[#215D86] dark:text-[#8FCDF0]" fill="currentColor" />
          <p className="text-xs font-medium text-gray-900 dark:text-white">
            You contributed{" "}
            <span className="font-semibold text-[#215D86] dark:text-[#8FCDF0]">${myAmountUsd.toLocaleString()}</span>{" "}
            so far. Thank you for boosting.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-600 dark:text-gray-400 font-medium">
          {hasBoosted ? "Want to boost more?" : "Want to make this happen faster?"}
        </p>
        <BoostInfoDialog />
      </div>

      {/* The board, stated only when there is one. */}
      {boostCount > 0 && (
        <p className="mb-4 text-sm text-gray-700 dark:text-gray-300">
          <span className="font-author text-3xl font-semibold text-gray-900 dark:text-white tracking-tight">
            ${totalUsd.toLocaleString()}
          </span>{" "}
          from{" "}
          <span className="font-semibold text-gray-900 dark:text-white">{boostCount.toLocaleString()}</span>{" "}
          {boostCount === 1 ? "booster" : "boosters"} so far.
        </p>
      )}

      {onBoost && (
        <button
          type="button"
          onClick={onBoost}
          data-boost-card-cta
          className={cn(
            "group relative overflow-hidden w-full h-12 rounded-lg",
            // Blue is boost everywhere; the fill comes from the one source.
            BACKING_FILL_BOOST,
            "transition-all duration-200 active:scale-[0.98]",
            "flex items-center justify-center gap-2",
            "font-author font-semibold text-[15px]"
          )}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/55 to-transparent skew-x-[-20deg] group-hover:translate-x-full transition-transform duration-700 ease-out"
          />
          <span className="relative z-10 flex items-center gap-2">
            <Zap className="w-4 h-4" fill="currentColor" />
            {hasBoosted ? "Boost again" : "Boost this nomination"}
          </span>
        </button>
      )}

      {recentBoosts.length > 0 && (
        <div className="mt-5 pt-4 border-t border-gray-200 dark:border-dld-white/10">
          <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-3">
            Recent Boosts
          </p>
          <RecentBoostsRotator
            boosts={recentBoosts}
            currentProfileId={currentProfileId}
          />
        </div>
      )}
    </div>
  );
}

interface RecentBoostsRotatorProps {
  boosts: BoostHistoryItem[];
  currentProfileId: string | null;
}

/** GoFundMe-style auto-rotating list. Shows up to VISIBLE rows at a time;
 *  every ROTATE_MS the window advances by one with a soft crossfade. Pauses
 *  on hover so users can read a specific row. */
function RecentBoostsRotator({ boosts, currentProfileId }: RecentBoostsRotatorProps) {
  const VISIBLE = 3;
  const ROTATE_MS = 3500;
  const [start, setStart] = useState(0);
  const [paused, setPaused] = useState(false);

  // Reset when the underlying list changes (e.g. new boost paid in webhook).
  useEffect(() => setStart(0), [boosts.length]);

  useEffect(() => {
    if (paused) return;
    if (boosts.length <= VISIBLE) return;
    const id = window.setInterval(() => {
      setStart((s) => (s + 1) % boosts.length);
    }, ROTATE_MS);
    return () => window.clearInterval(id);
  }, [boosts.length, paused]);

  const visible = useMemo(() => {
    if (boosts.length === 0) return [];
    const count = Math.min(VISIBLE, boosts.length);
    return Array.from({ length: count }, (_, i) => boosts[(start + i) % boosts.length]);
  }, [boosts, start]);

  return (
    <ul
      className="space-y-3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {visible.map((b) => {
          const initial = (b.display_name || "?")[0]?.toUpperCase() || "?";
          const dollars = `$${(b.amount_cents / 100).toLocaleString()}`;
          const isYou = !!currentProfileId && b.profile_id === currentProfileId;
          return (
            <motion.li
              key={b.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className={cn(
                "flex items-center gap-3 rounded-lg px-2 py-1.5 -mx-2",
                isYou && "ring-1 ring-[rgba(2,132,199,0.4)] bg-[rgba(56,189,248,0.08)]"
              )}
            >
              <HexagonVoterAvatar
                src={b.avatar_url ?? undefined}
                alt={b.display_name}
                initials={initial}
                size="sm"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-900 dark:text-white font-medium truncate flex items-center gap-1.5">
                  {b.display_name}
                  {isYou && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[rgba(56,189,248,0.18)] text-[#215D86] dark:text-[#8FCDF0]">
                      You
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-[#215D86] dark:text-[#8FCDF0]" fill="currentColor" />
                  <span className="font-semibold text-[#215D86] dark:text-[#8FCDF0]">{dollars}</span>
                  <span suppressHydrationWarning>· {formatBoostRelativeTime(b.paid_at)}</span>
                </p>
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

function BoostInfoDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="What is boosting?"
          className="flex items-center justify-center w-6 h-6 rounded-full border border-gray-300 dark:border-dld-white/20 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:border-gray-400 dark:hover:border-dld-white/40 transition-colors"
        >
          <span className="text-xs font-semibold">?</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl font-author">What is boosting?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          When you boost, you&apos;re directly funding the promotion of this conversation on
          social media platforms like X, Instagram, and Facebook.
        </p>
        <div className="mt-2">
          <p className="text-sm font-semibold text-gray-900 dark:text-white mb-2">
            Where does the money go?
          </p>
          <ul className="space-y-1.5 text-sm text-gray-600 dark:text-gray-300">
            <li className="flex gap-2">
              <span className="text-dld-violet">✓</span>
              <span>Paid ads targeting people interested in this topic</span>
            </li>
            <li className="flex gap-2">
              <span className="text-dld-violet">✓</span>
              <span>Promoted posts to reach new audiences</span>
            </li>
            <li className="flex gap-2">
              <span className="text-dld-violet">✓</span>
              <span>Content creation to spread the word</span>
            </li>
          </ul>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
          100% of boost funds go toward amplifying this conversation. No platform fees.
        </p>
      </DialogContent>
    </Dialog>
  );
}
