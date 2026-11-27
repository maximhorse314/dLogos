import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { ArrowRight, Check, ExternalLink } from "lucide-react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { Art } from "./Art";
import { PairChip } from "./PairChip";
import type { Show, Speaker } from "./data";
import {
  initialsOf,
  milestoneProgress,
  nextMilestone,
  type Payoff,
} from "./logic";
import type { LiveRecommendation as Recommendation } from "./liveData";
import { useRecommendations } from "./useLiveRails";

/** How long a card holds its "voted" state before the deck moves on. */
const ADVANCE_MS = 900;

/*
 * Partial on purpose: a same-speaker rec renders NO kicker (review item 21 cut
 * "Also wanted for this speaker"). The other two reasons keep their labels.
 */
const REASON_LABEL: Partial<Record<Recommendation["reason"], string>> = {
  "same-show": "Also wanted on this show",
  trending: "Most wanted right now",
};

/**
 * Leaving the flow for somewhere else in the app.
 *
 * These stay real `<Link>`s so the href is real: middle-click, cmd-click and
 * "open in new tab" keep working, and a page mount that passes no handler
 * navigates the ordinary way.
 *
 * A plain left-click hands the destination to `onNavigateAway` instead, because
 * inside a takeover a plain Link is broken by construction: the modal is
 * mounted ABOVE the page — in the engage provider's tree, or on a card that
 * re-renders on the same route — so the route changes BEHIND a dialog that is
 * still covering the viewport, and nothing appears to happen. Only the shell
 * knows how to leave: it owns the dismissal, and (for the provider mount) the
 * synthetic history entry it pushed when it opened. Handing it the href rather
 * than navigating here is what keeps the close and the navigation from racing
 * each other.
 */
function leaveVia(href: string, onNavigateAway?: (href: string) => void) {
  if (!onNavigateAway) return undefined;
  return (event: MouseEvent<HTMLAnchorElement>) => {
    // A modified click is a request for a new tab or window. Leave it to the browser.
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onNavigateAway(href);
  };
}

/**
 * The last step. It used to be a receipt that said "Filed." and stopped,
 * which is a dead end at exactly the moment a fan is most willing to act
 * again. Production ends its flow on a deck of nominations instead
 * (components/engage/RecommendedNominationsStep.tsx), so this does too.
 *
 * Every card is a REAL open nomination with its real count, ordered by how
 * close it sits to the pairing the fan just made. Votes here are
 * session-local, like the rest of the prototype.
 */
export function NextUpStep({
  speaker,
  show,
  payoff,
  onRestart,
  onNavigateAway,
}: {
  speaker: Speaker;
  show: Show;
  payoff: Payoff;
  onRestart: () => void;
  /**
   * How this step leaves for another page in the app. Supplied by a modal
   * mount, which has to dismiss the takeover as part of the navigation;
   * omitted on the page mount, where the links navigate on their own.
   */
  onNavigateAway?: (href: string) => void;
}) {
  /*
   * Real open nominations next to the one they just voted for, from the same
   * endpoint production's own recommended step uses. An empty deck is a real
   * answer (there may be nothing adjacent), and a failed request is not: the
   * closing state below reads off the query rather than treating both as "done".
   */
  const deckQuery = useRecommendations(speaker, show);
  const deck = useMemo(() => deckQuery.data ?? [], [deckQuery.data]);

  const speakerSegment = speaker.slug ?? speaker.handle;
  const nominationHref =
    payoff.href ?? (speakerSegment ? `/podcasts/${show.slug}/guests/${speakerSegment}` : null);

  const [index, setIndex] = useState(0);
  const [voted, setVoted] = useState<string[]>([]);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const advance = useCallback(() => setIndex((i) => i + 1), []);

  const vote = useCallback(
    (key: string) => {
      setVoted((v) => (v.includes(key) ? v : [...v, key]));
      // A timer, not an animation callback: a backgrounded tab pauses the
      // frame loop and the deck would never move on (g50).
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(advance, ADVANCE_MS);
    },
    [advance]
  );

  const current = deck[index];
  const done = !current;

  return (
    <div className={s.stepWrap}>
      {/* The chip at the same size the comment and rally steps wear it; a
          green check carries "voted" instead of scale or a sentence
          restating what the chip already names (review item 19). */}
      <div className={s.pairChipRow}>
        <PairChip speaker={speaker} show={show} />
        <span className={s.chipVotedCheck} role="img" aria-label="Vote recorded">
          <Check size={13} strokeWidth={2.6} aria-hidden="true" />
        </span>
      </div>

      <div className={s.nextWrap}>

        {done ? (
          <div className={s.stepCard}>
            <h2 className={s.stepTitle}>Keep shaping dialogue</h2>
            <p className={s.stepSub}>
              {voted.length === 0
                ? "You can start another pairing whenever you like."
                : `You voted on ${voted.length} more ${voted.length === 1 ? "nomination" : "nominations"}.`}
            </p>
            <div className={s.endActions}>
              <Link
                className={s.btnPrimary}
                href="/explore"
                onClick={leaveVia("/explore", onNavigateAway)}
              >
                Explore more nominations
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <button type="button" className={s.btnSecondary} onClick={onRestart}>
                Start a new nomination
              </button>
            </div>
          </div>
        ) : (
          <>
            <h2 className={s.nextTitle}>More nominations you might like</h2>

            <div className={s.deck}>
              {/* Two shoulders behind the live card, so the deck reads as a
                  stack with more in it rather than a single card. */}
              {deck.length - index > 1 ? <span className={s.deckBack1} aria-hidden="true" /> : null}
              {deck.length - index > 2 ? <span className={s.deckBack2} aria-hidden="true" /> : null}

              <DeckCard
                key={`${current.speaker.handle}-${current.show.slug}`}
                rec={current}
                voted={voted.includes(`${current.speaker.handle}-${current.show.slug}`)}
                onVote={() => vote(`${current.speaker.handle}-${current.show.slug}`)}
                onNext={advance}
              />
            </div>

            <p className={s.deckCount}>
              {index + 1} of {deck.length}
            </p>
          </>
        )}

        {/*
         * THE WAY OUT, always visible — review found a fan mid-deck had no
         * exit short of voting or skipping through every card. Two doors:
         * their own nomination's page, and home.
         *
         * The old footer link only rendered when payoff.href existed, i.e.
         * when the pairing predated the vote — so the fan who had just
         * STARTED a nomination, the one with the most reason to go and see
         * it, was exactly the one with no link. By this step the vote has
         * committed, so the page exists either way; when the payoff did not
         * carry the href (a first-of-its-kind pairing), it is built from the
         * pair itself. A web pick whose profile could not be resolved has no
         * identifier to build a URL from, and gets home alone rather than a
         * link that 404s.
         *
         * The nomination link opens a NEW TAB, so it is the one exit here that
         * a takeover cannot swallow: it needs no `onNavigateAway`, and routing it
         * through one would cost the fan the flow they are still standing in.
         */}
        <div className={s.deckExitRow}>
          {nominationHref ? (
            <a className={s.btnSecondaryLink} href={nominationHref} target="_blank" rel="noreferrer">
              See news on your nomination
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          ) : null}
          {/* "Dashboard" anticipates signed-in `/` becoming the fan dashboard;
              the route stays "/" because that is the canonical home either way. */}
          <Link className={s.btnSecondaryLink} href="/" onClick={leaveVia("/", onNavigateAway)}>
            Go to your dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

function DeckCard({
  rec,
  voted,
  onVote,
  onNext,
}: {
  rec: Recommendation;
  voted: boolean;
  onVote: () => void;
  onNext: () => void;
}) {
  // The optimistic count is the fan's own vote on top of the real one.
  const votes = rec.votes + (voted ? 1 : 0);
  const target = nextMilestone(votes);
  const reason = REASON_LABEL[rec.reason];

  return (
    <div className={s.deckCard}>
      {/* No kicker at all for a same-speaker rec — not an empty span, which
          would still reserve the line's height (review item 21). */}
      {reason ? <span className={s.deckReason}>{reason}</span> : null}

      <div className={s.deckMarks}>
        <span className={s.deckPerson}>
          <span className={s.deckPersonInner}>
            <Art
              src={rec.speaker.imageUrl}
              alt=""
              name={initialsOf(rec.speaker.name)}
            />
          </span>
        </span>
        <span className={s.chipArrow} aria-hidden="true">
          <BlinkerArrow size="sm" tone="gold" />
        </span>
        <span className={s.deckShow}>
          <span className={s.deckShowInner}>
            <Art
              src={rec.show.imageUrl}
              alt=""
              name={initialsOf(rec.show.name)}
            />
          </span>
        </span>
      </div>

      <p className={s.deckTitle}>
        {rec.speaker.name} <span className={s.chipTextMuted}>on</span> {rec.show.name}
      </p>

      <div className={s.deckMeter}>
        <div className={s.deckMeterHead}>
          <span className={s.deckVotes}>
            {votes.toLocaleString("en-US")} {votes === 1 ? "vote" : "votes"}
          </span>
          <span className={s.deckTarget}>{target.toLocaleString("en-US")} next</span>
        </div>
        <div className={s.deckBar}>
          <div
            className={s.deckBarFill}
            // A number here serialises server-side and is dropped on the
            // client, bailing hydration. Strings only (g82).
            style={{ width: `${milestoneProgress(votes)}%` }}
          />
        </div>
      </div>

      <div className={s.deckActions}>
        <button type="button" className={s.btnSecondary} onClick={onNext}>
          Skip
        </button>
        <button
          type="button"
          className={voted ? `${s.btnPrimary} ${s.deckVoted}` : s.btnPrimary}
          onClick={onVote}
          disabled={voted}
        >
          {voted ? (
            <>
              <Check size={16} aria-hidden="true" />
              Voted
            </>
          ) : (
            "Vote"
          )}
        </button>
      </div>
    </div>
  );
}
