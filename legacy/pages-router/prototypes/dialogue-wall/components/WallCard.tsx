import { useRef, useState } from "react";
import Link from "next/link";
import { Check, Share2 } from "lucide-react";

import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";
import { useAuthState } from "@/hooks/useAuthState";
import { useQuickVote } from "@/hooks/useQuickVote";
import { useShare } from "@/hooks/useShare";
import { SITE_URL } from "@/lib/seo";
import s from "./wall.module.css";
import type { WallCard as WallCardData } from "./data";
import { PersonMark, ShowMark } from "./Marks";
import { categoryOf, formatCount, plural } from "./wallLogic";
import { VoteButton } from "./VoteButton";

const FLASH_MS = 800;

/**
 * WallCard -> the engage quick-vote target. Same shape /explore's grid card
 * builds, so a vote cast from the wall goes through the same
 * postNominationSignature chokepoint (analytics, Meta Pixel, favorites
 * refresh, share-image regen) rather than a bare signatures POST.
 */
function toSignatureTarget(n: WallCardData): SignatureTarget {
  const [first, ...rest] = n.guest.trim().split(/\s+/);
  return {
    speaker: {
      x_handle: n.xHandle,
      first_name: first,
      last_name: rest.join(" ") || undefined,
      image_url: n.guestImage || undefined,
    },
    podcast: {
      id: n.podcastId,
      slug: n.podcastSlug,
      name: n.podcast,
      image_url: n.podcastImage || undefined,
    } as SignatureTarget["podcast"],
  };
}

/**
 * One nomination on the wall, in /explore's card grammar and with /explore's
 * vote wiring.
 *
 * Reading and writing a vote are two different concerns: useQuickVote is
 * read-only here (hasVoted, so a returning voter sees "Voted" immediately);
 * useEngageQuickVote owns casting it — trigger() opens the real engage modal
 * (thank-you, comment, rally), which is what actually POSTs the signature. The
 * optimistic count only moves once that deferred vote commits
 * (onVoteSuccess), never derived from hasVoted, so a returning already-voted
 * user is not double-counted.
 */
export function WallCard({
  card,
  onRequireAuth,
  decorative = false,
}: {
  card: WallCardData;
  onRequireAuth: () => void;
  /**
   * The loop's second copy. Same pixels, but out of the a11y tree and out of
   * the tab order: a screen reader that reads the wall twice, or a Tab key
   * that walks a card the user cannot see, is the cost of the seamless loop
   * and it does not have to be paid.
   */
  decorative?: boolean;
}) {
  const n = card;
  const { userSignedIn } = useAuthState();
  const [optimisticVotes, setOptimisticVotes] = useState<number | null>(null);
  const [justVoted, setJustVoted] = useState(false);
  const flashTimer = useRef<number>(undefined);

  const { hasVoted, isLoading, mutate } = useQuickVote({
    podcastId: n.podcastId,
    xHandle: n.xHandle,
  });

  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: () => {
      setOptimisticVotes(n.votes + 1);
      setJustVoted(true);
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setJustVoted(false), FLASH_MS);
      mutate();
    },
  });

  const votes = optimisticVotes ?? n.votes;
  // The fallback snapshot has no podcast UUID, so those rows cannot vote. A
  // button that opens a flow which cannot complete is worse than a disabled one.
  const canVote = Boolean(n.podcastId);

  const handleVote = () => {
    if (!canVote) return;
    if (!userSignedIn) {
      onRequireAuth();
      return;
    }
    if (hasVoted || isLoading) return;
    quickVoteEngage.trigger(toSignatureTarget(n));
  };

  const { share, canNativeShare, copied } = useShare({
    target: {
      kind: "guest",
      podcastId: n.podcastId,
      nomineeXHandle: n.xHandle,
      podcastName: n.podcast,
      nomineeName: n.guest,
      voteCount: votes,
    },
    surface: "explore",
    // Absolute on purpose: the chokepoint hands `url` straight to the clipboard
    // and share intents, where a path is useless.
    url: `${SITE_URL}${n.href}`,
    text: `Vote for ${n.guest} on ${n.podcast}`,
  });

  const tabIndex = decorative ? -1 : undefined;

  return (
    <article className={s.card} aria-hidden={decorative || undefined}>
      <Link
        href={n.href}
        className={s.cardLink}
        tabIndex={tabIndex}
        aria-label={`${n.guest} on ${n.podcast} — open the nomination`}
      />
      <button
        type="button"
        className={s.shareBtn}
        tabIndex={tabIndex}
        aria-label={copied ? "Link copied" : `Share ${n.guest}'s nomination`}
        onClick={() => (canNativeShare ? share("native") : share("copy_link"))}
      >
        {copied ? (
          <Check size={14} strokeWidth={2.5} aria-hidden="true" />
        ) : (
          <Share2 size={14} aria-hidden="true" />
        )}
      </button>

      <div className={s.cardMarks}>
        <PersonMark name={n.guest} image={n.guestImage} />
        <BlinkerArrow size="sm" />
        <ShowMark name={n.podcast} image={n.podcastImage} />
      </div>

      <h3 className={s.cardName}>{n.guest}</h3>
      <div className={s.cardShowLine}>on {n.podcast}</div>

      <div className={s.cardCountRow}>
        {/* Keyed on the count so the tick animation replays on each change. */}
        <span key={votes} className={justVoted ? `${s.cardCountN} ${s.countTick}` : s.cardCountN}>
          {formatCount(votes)}
        </span>
        <span className={s.cardCountL}>{plural("Vote", votes)}</span>
      </div>

      <div className={s.cardActions} aria-live="polite">
        <VoteButton
          voted={hasVoted}
          onVote={handleVote}
          disabled={!canVote || isLoading}
          tabIndex={tabIndex}
        />
        <Link href={n.href} className={s.viewLink} tabIndex={tabIndex}>
          View nomination →
        </Link>
      </div>

      <span className={s.cardChip}>{categoryOf(n)}</span>

      {quickVoteEngage.modal}
    </article>
  );
}
