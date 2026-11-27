"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Check, Compass, Dices, Plus } from "lucide-react";
import BlinkerArrow from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "../nominate.module.css";
import { initialsOf, milestoneProgress, nextMilestone } from "@/lib/nominate/logic";
import type { LiveRecommendation as Recommendation } from "@/lib/nominate/liveData";
import { Art } from "../Art";

/**
 * `NextUpStep`'s deck — the one part of the last step that moves. The deck's
 * nominations are read on the server and arrive as `deck`; votes here are
 * session-local, exactly as they are on the Pages flow.
 */

const ADVANCE_MS = 900;

const REASON_LABEL: Partial<Record<Recommendation["reason"], string>> = {
  "same-show": "Also wanted on this show",
  trending: "Most wanted right now",
};

export function NextUpDeck({
  deck,
  restartHref,
  exploreHref,
  spinHref,
}: {
  deck: Recommendation[];
  restartHref: string;
  /** Out of the flow, carrying its `?auth=` (`exitHref`), as is `spinHref`. */
  exploreHref: string;
  spinHref: string;
}) {
  const [index, setIndex] = useState(0);
  const [voted, setVoted] = useState<string[]>([]);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const advance = useCallback(() => setIndex((i) => i + 1), []);
  const vote = useCallback(
    (key: string) => {
      setVoted((v) => (v.includes(key) ? v : [...v, key]));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(advance, ADVANCE_MS);
    },
    [advance],
  );

  const current = deck[index];
  if (!current) {
    return (
      <div className={s.stepCard}>
        <h2 className={s.stepTitle}>Keep shaping dialogue</h2>
        <p className={s.stepSub}>
          {voted.length === 0
            ? "You can start another pairing whenever you like."
            : `You voted on ${voted.length} more ${voted.length === 1 ? "nomination" : "nominations"}.`}
        </p>
        {/* The main ways to keep going, as cards; leaving is the ghost row under the deck (BLD-2530). */}
        <nav className={s.onwardGrid} aria-label="Keep going">
          <OnwardCard href={exploreHref} icon={<Compass size={18} />} title="Explore more nominations" sub="Back the pairings fans want most." />
          <OnwardCard href={restartHref} icon={<Plus size={18} />} title="Start a new nomination" sub="Pair another guest with a show." />
          <OnwardCard href={spinHref} icon={<Dices size={18} />} title="Spin" sub="Let chance pick a pairing to back." />
        </nav>
      </div>
    );
  }

  const key = `${current.speaker.handle}-${current.show.slug}`;
  return (
    <>
      <h2 className={s.nextTitle}>More nominations you might like</h2>
      <div className={s.deck}>
        {deck.length - index > 1 ? <span className={s.deckBack1} aria-hidden="true" /> : null}
        {deck.length - index > 2 ? <span className={s.deckBack2} aria-hidden="true" /> : null}
        <DeckCard key={key} rec={current} voted={voted.includes(key)} onVote={() => vote(key)} onNext={advance} />
      </div>
      <p className={s.deckCount}>
        {index + 1} of {deck.length}
      </p>
    </>
  );
}

function OnwardCard({ href, icon, title, sub }: { href: string; icon: ReactNode; title: string; sub: string }) {
  return (
    <SiteLink className={s.onwardCard} href={href}>
      <span className={s.onwardIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={s.onwardTitle}>{title}</span>
      <span className={s.onwardSub}>{sub}</span>
    </SiteLink>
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
  const votes = rec.votes + (voted ? 1 : 0);
  const target = nextMilestone(votes);
  const reason = REASON_LABEL[rec.reason];

  return (
    <div className={s.deckCard}>
      {reason ? <span className={s.deckReason}>{reason}</span> : null}
      <div className={s.deckMarks}>
        <span className={s.deckPerson}>
          <span className={s.deckPersonInner}>
            <Art src={rec.speaker.imageUrl} name={initialsOf(rec.speaker.name)} size={80} />
          </span>
        </span>
        <span className={s.chipArrow} aria-hidden="true">
          <BlinkerArrow size="sm" tone="gold" />
        </span>
        <span className={s.deckShow}>
          <span className={s.deckShowInner}>
            <Art src={rec.show.imageUrl} name={initialsOf(rec.show.name)} size={80} />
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
          <div className={s.deckBarFill} style={{ width: `${milestoneProgress(votes)}%` }} />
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
