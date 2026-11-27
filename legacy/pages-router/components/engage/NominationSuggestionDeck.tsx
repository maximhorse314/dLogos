import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { toast } from "sonner";
import { Loader2, RotateCcw } from "lucide-react";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { ShareImagePreview } from "@/components/share/ShareImagePreview";
import type { ShareToneId } from "@/lib/share-templates/types";
import { useAuthState } from "@/hooks/useAuthState";
import type { HottestNomination } from "@/hooks/useHottestNominees";
import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import type { Podcast } from "@/interfaces/podcast";

// How long the signed card sits in its purple + gold-stamp state before the
// deck advances to the next card. "A couple of seconds" per the design spec.
const CELEBRATE_MS = 1800;

const jsonFetcher = (url: string) => fetch(url).then((r) => r.json());

function nominationKey(nomination: HottestNomination): string {
  return `${nomination.top_podcast_id}:${nomination.x_handle?.toLowerCase().replace(/^@/, "")}`;
}

function nominationHref(nomination: HottestNomination): string | null {
  const slug = nomination.podcast?.slug;
  const handle = nomination.x_handle?.replace(/^@/, "");
  if (!slug || !handle) return null;
  return `/podcasts/${slug}/guests/${handle}`;
}

// Pulls the most recent signature comment for a nomination — used as the
// "why it matters" blurb under the title. Featured-only first; falls back to
// any comment so the card still has substance even when nothing's pinned.
function useNominationWhyItMatters(podcastId: string | undefined, xHandle: string | undefined) {
  const handle = xHandle ? xHandle.replace(/^@/, "") : null;

  const featuredKey =
    podcastId && handle
      ? `/api/v2/podcasts/${podcastId}/nominations/${handle}/signatures?limit=1&featured_only=true`
      : null;
  const { data: featuredData } = useSWR(featuredKey, jsonFetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
  });

  const featuredComment = featuredData?.data?.signatures?.[0]?.comment ?? null;

  const fallbackKey =
    !featuredComment && podcastId && handle
      ? `/api/v2/podcasts/${podcastId}/nominations/${handle}/signatures?limit=1&with_comment=true`
      : null;
  const { data: fallbackData } = useSWR(fallbackKey, jsonFetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
  });

  const fallbackComment = fallbackData?.data?.signatures?.[0]?.comment ?? null;
  return featuredComment || fallbackComment || null;
}

function NominationCard({
  nomination,
  total,
  onNext,
  onSign,
  signing,
  celebrating,
  showSeeNomination,
  onSeeNomination,
}: {
  nomination: HottestNomination;
  total: number;
  onNext: () => void;
  onSign: () => void;
  signing: boolean;
  celebrating: boolean;
  showSeeNomination?: boolean;
  onSeeNomination?: (nomination: HottestNomination) => void;
}) {
  const guestName = useMemo(() => {
    const n = nomination.nominee;
    if (n?.first_name && n?.last_name) return `${n.first_name} ${n.last_name}`;
    return n?.first_name || n?.last_name || nomination.x_handle?.replace(/^@/, "") || "this guest";
  }, [nomination]);

  const podcastName = nomination.podcast?.name ?? "podcast";
  const handleNoAt = nomination.x_handle?.replace(/^@/, "") ?? "";

  const sigCount = nomination.signatures_count ?? 0;
  const target = Math.max(100, Math.ceil((sigCount + 1) / 100) * 100);
  const progress = Math.min(100, Math.max(4, (sigCount / target) * 100));

  const whyItMatters = useNominationWhyItMatters(nomination.top_podcast_id, nomination.x_handle ?? undefined);
  const href = nominationHref(nomination);

  return (
    <div className="relative flex flex-col bg-white dark:bg-[#0e0b16] rounded-2xl border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none overflow-hidden">
      {/* Voted confirmation — a shiny gold wax stamp in the top-right corner
          (the app's gold gradient); the card is otherwise left as-is before it
          advances to the next one. */}
      {celebrating && (
        <div className="pointer-events-none absolute right-3 top-3 z-20 rotate-[8deg] rounded-md bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.18em] text-amber-950 shadow-md shadow-dld-gold2/40">
          ✓ Voted
        </div>
      )}

      {/* Top — nomination default preview image (canvas-rendered share template) */}
      <ShareImagePreview
        podcastSlug={nomination.podcast?.slug}
        xHandle={handleNoAt}
        generationData={{
          guestName,
          podcastName,
          voteCount: sigCount,
          guestImageUrl: nomination.nominee?.image_url ?? undefined,
          podcastImageUrl: nomination.podcast?.image_url ?? undefined,
        }}
        selectedTone={"default" as ShareToneId}
        onToneSelect={() => {}}
        className="[&_>_div]:!rounded-none [&_>_div]:!border-0 [&_>_div]:!border-b [&_>_div]:!border-gray-100 dark:[&_>_div]:!border-dld-white/10"
      />

      {/* Progress */}
      <div className="px-5 pt-5">
        <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
          {sigCount.toLocaleString()} {sigCount === 1 ? "vote" : "votes"}
        </p>
        <div className="h-1.5 w-full bg-gray-100 dark:bg-dld-white/[0.06] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-dld-violet to-dld-gold2 rounded-full transition-[width] duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Why it matters — fixed 2-line slot. Reserves the same vertical space
          whether the comment has loaded, is missing, or is single-line, so
          the card never reflows beneath the buttons. */}
      <div className="px-5 pt-4 h-[3.75rem]">
        {whyItMatters ? (
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-snug line-clamp-2">
            “{whyItMatters}”
          </p>
        ) : null}
      </div>

      {/* Actions — Next + Vote, equal width */}
      <div className="px-5 pb-3 pt-1 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onNext}
          disabled={signing || celebrating || total <= 1}
          className="h-11 w-full rounded-lg border border-gray-200 dark:border-dld-white/15 bg-white dark:bg-transparent text-gray-800 dark:text-white font-medium text-sm hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Next
        </button>
        <ButtonAtom
          type="button"
          variant="primary"
          size="sm"
          onClick={onSign}
          disabled={signing || celebrating}
          className="h-11 w-full"
        >
          {signing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Voting
            </>
          ) : (
            "Vote"
          )}
        </ButtonAtom>
      </div>

      {/* See the nomination — routes to the nomination page (no modal). */}
      {showSeeNomination && href ? (
        <div className="px-5 pb-5 text-center">
          <Link
            href={href}
            onClick={() => onSeeNomination?.(nomination)}
            className="inline-block text-xs font-medium text-dld-violet hover:text-dld-violet/80 underline underline-offset-2 transition-colors"
          >
            See the nomination ↗
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export interface NominationSuggestionDeckProps {
  nominations: HottestNomination[];
  isLoading?: boolean;
  /** Render a per-card "See the nomination ↗" link routing to the nomination page. */
  showSeeNomination?: boolean;
  /** Fired after a card is successfully signed (for analytics / side effects). */
  onVote?: (nomination: HottestNomination) => void;
  /** Fired when the user taps "See the nomination". */
  onSeeNomination?: (nomination: HottestNomination) => void;
  /** Copy for the empty state. */
  emptyTitle?: string;
  emptySubtitle?: string;
  className?: string;
}

/**
 * Swipeable stack of nomination cards with an inline Vote action — the shared
 * primitive behind both the Engage post-vote "Nominations You'd Like" step and
 * the onboarding "aha" step. Data source is injected via `nominations`; voting
 * goes through {@link postNominationSignature}.
 *
 * Vote → the card turns accent-purple with a gold wax stamp for a beat, then the
 * deck advances. Next → the card is skipped and an "undo" brings it back.
 */
export function NominationSuggestionDeck({
  nominations,
  isLoading = false,
  showSeeNomination = false,
  onVote,
  onSeeNomination,
  emptyTitle = "You're all caught up.",
  emptySubtitle = "No fresh nominations to recommend right now.",
  className,
}: NominationSuggestionDeckProps) {
  const { userInfo } = useAuthState();

  const [index, setIndex] = useState(0);
  const [signing, setSigning] = useState(false);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(new Set());
  const [celebrateKey, setCelebrateKey] = useState<string | null>(null);
  const [skipHistory, setSkipHistory] = useState<string[]>([]);
  const celebrateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (celebrateTimer.current) clearTimeout(celebrateTimer.current);
  }, []);

  // The signed card stays visible (in its celebrate state) until its timer fires,
  // so it isn't filtered out here — only fully-dismissed cards are.
  const deck = useMemo(
    () => nominations.filter((n) => !dismissedKeys.has(nominationKey(n))),
    [nominations, dismissedKeys],
  );

  useEffect(() => {
    if (deck.length === 0) return;
    if (index >= deck.length) setIndex(0);
  }, [deck, index]);

  const current = deck[index];
  const total = deck.length;

  const handleNext = useCallback(() => {
    if (total <= 1 || celebrateKey) return;
    if (current) setSkipHistory((h) => [...h, nominationKey(current)]);
    setIndex((i) => (i + 1) % total);
  }, [total, celebrateKey, current]);

  const canGoBack = useMemo(
    () => skipHistory.some((k) => deck.some((n) => nominationKey(n) === k)),
    [skipHistory, deck],
  );

  const handleBack = useCallback(() => {
    setSkipHistory((h) => {
      const next = [...h];
      while (next.length) {
        const prevKey = next.pop() as string;
        const prevIndex = deck.findIndex((n) => nominationKey(n) === prevKey);
        if (prevIndex >= 0) {
          setIndex(prevIndex);
          break;
        }
      }
      return next;
    });
  }, [deck]);

  const handleSign = useCallback(async () => {
    if (!current || signing || celebrateKey) return;
    if (!userInfo?.email) {
      toast.error("Sign in to sign nominations");
      return;
    }
    if (!current.nominee) {
      toast.error("Couldn't load this guest's profile. Try the next one.");
      return;
    }
    if (!current.podcast) {
      toast.error("Couldn't load this podcast. Try the next one.");
      return;
    }

    setSigning(true);
    try {
      await postNominationSignature(
        {
          speaker: {
            // Slug first — guest identity is canonical on profiles.slug, and an
            // X-less nominee has no handle to fall back on (speakerIdentifier()
            // would return null and the POST would never leave the browser).
            slug: current.nominee.slug ?? undefined,
            x_handle: current.x_handle ?? "",
            first_name: current.nominee.first_name ?? undefined,
            last_name: current.nominee.last_name ?? undefined,
            image_url: current.nominee.image_url ?? undefined,
            bio: current.nominee.bio ?? undefined,
          },
          podcast: {
            id: current.podcast.id,
            name: current.podcast.name,
            slug: current.podcast.slug,
            image_url: current.podcast.image_url ?? undefined,
          } as Podcast,
        },
        {
          email: userInfo.email,
          first_name: userInfo.first_name ?? undefined,
          last_name: userInfo.last_name ?? undefined,
          username: userInfo.username ?? undefined,
        },
      );

      onVote?.(current);

      // Celebrate on the card (purple + gold stamp), then dismiss it and let the
      // next card slide into place. No off-brand toast.
      const key = nominationKey(current);
      setCelebrateKey(key);
      celebrateTimer.current = setTimeout(() => {
        setDismissedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
        setCelebrateKey(null);
      }, CELEBRATE_MS);
    } catch (e) {
      console.error("[NominationSuggestionDeck] sign failed", e);
      toast.error("Couldn't record your signature. Try again.");
    } finally {
      setSigning(false);
    }
  }, [current, signing, celebrateKey, userInfo, onVote]);

  if (isLoading) {
    return (
      <div className={className}>
        <div className="bg-white dark:bg-[#0e0b16] rounded-2xl border border-gray-200 dark:border-dld-white/10 px-6 py-12 flex items-center justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className={className}>
        <div className="bg-white dark:bg-[#0e0b16] rounded-2xl border border-gray-200 dark:border-dld-white/10 px-6 py-10 text-center space-y-1.5">
          <p className="text-base font-medium text-gray-900 dark:text-white">{emptyTitle}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">{emptySubtitle}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="relative">
        <div className="relative z-30">
          <NominationCard
            nomination={current}
            total={total}
            onNext={handleNext}
            onSign={handleSign}
            signing={signing}
            celebrating={celebrateKey === nominationKey(current)}
            showSeeNomination={showSeeNomination}
            onSeeNomination={onSeeNomination}
          />
        </div>
        {/* Stacked-cards effect — ghost rectangles peeking out from beneath
            the current card to suggest more nominations are queued behind it. */}
        {total > 1 && (
          <div
            aria-hidden="true"
            className="relative z-20 mx-auto -mt-3 h-5 w-[94%] rounded-b-2xl bg-white dark:bg-[#0e0b16] border-x border-b border-gray-200 dark:border-dld-white/10"
          />
        )}
        {total > 2 && (
          <div
            aria-hidden="true"
            className="relative z-10 mx-auto -mt-3 h-5 w-[88%] rounded-b-2xl bg-gray-50 dark:bg-[#0a0712] border-x border-b border-gray-200 dark:border-dld-white/10"
          />
        )}
      </div>

      {/* Undo — bring back the card just skipped with Next. */}
      {canGoBack && !celebrateKey && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 dark:border-dld-white/15 px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-dld-white/[0.04] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Bring back the last card
          </button>
        </div>
      )}
    </div>
  );
}
