"use client";

import { lazy, Suspense, useState } from "react";
import Image from "next/image";
import { Check, Share2 } from "lucide-react";
import { optionShares } from "@/services/polls/resolve";
import type { Poll, PollSubject } from "@/services/polls";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import s from "@/app/_shared/styles/polls.module.css";
import { usePollVote, type UsePollVoteArgs } from "./usePollVote";
import { usePollNumbers } from "./liveNumbers";
import { useMyPollVotes } from "./myPollVotes";

/**
 * ONE POLL, ONE WIDGET — the App Router copy of `components/polls/PollCard.tsx`
 * (migration §2c), used by `/polls` and `/polls/[slug]`. Same markup,
 * the same stylesheet (imported unchanged), the same rules: results stay
 * blurred until you vote, a decided poll keeps its receipt, voting goes
 * through `usePollVote` (the `votePoll` Server Action, which captures `polls.voted`) wherever
 * this renders. The counts and the viewer's own vote come from the page's live hole
 * (`liveNumbers.ts`) once it streams in; until then, the cached poll's.
 *
 * A client island on purpose (migration §10): the vote is an optimistic reveal
 * whose fills animate to the server-settled counts, and the index merges what
 * this browser remembers after hydration. Converted from the Pages card:
 * - links are `SiteLink` (the App Router page when migrated, else a hard link);
 * - Share lazily mounts `PollShareDialog` (the `V3ShareModal` poll sheet as an
 *   App Router island) instead of importing the Pages modal;
 * - only the `card` variant: `strip` / `inline` have no App Router caller yet.
 */

const PollShareDialog = lazy(() => import("./PollShareDialog"));

const cx = (...xs: Array<string | false | undefined>) => xs.filter(Boolean).join(" ");

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/**
 * When the poll opened, as an ABSOLUTE date with a pinned locale and time zone — a relative
 * time read from the clock during render disagrees between the server and the
 * browser that hydrates it (g116), and so does a date in the browser's own zone: the server
 * formats in UTC, so a poll opened at 18:55 UTC read "Aug 11" there and "Aug 12" in Dhaka
 * (React #418 on the poll pages).
 */
function formatOpened(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** A person wears a gold ring, a show a violet plate (CLAUDE.md, V3 Avatar & Image Borders). */
function Mark({ subject }: { subject: PollSubject }) {
  const [failed, setFailed] = useState(false);
  const src = subject.image;
  return (
    <span className={subject.shape === "person" ? s.markPerson : s.markShow} title={subject.name}>
      <span className={s.markInner}>
        {src && !failed ? (
          <Image
            // An image that fails BEFORE hydration never refires onError, so the
            // settled state has to be checked at attach (g95).
            ref={(node) => {
              if (node && node.complete && node.naturalWidth === 0) setFailed(true);
            }}
            className={s.markImg}
            src={src}
            alt=""
            width={38}
            height={38}
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={s.markInitials}>{initialsOf(subject.name)}</span>
        )}
      </span>
    </span>
  );
}

/** Share opens the poll's share sheet (every platform button goes through `useShare`). */
function ShareButton({ poll }: { poll: Poll }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={s.share}
        title="Share this poll"
        aria-label={`Share: ${poll.question}`}
        onClick={() => setOpen(true)}
        data-poll-share
      >
        <Share2 size={15} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (
        // A dialog, over the page: no space to hold.
        <Suspense fallback={null}>
          <PollShareDialog poll={poll} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

/**
 * Real voters, newest first. Anonymous votes carry no profile, so a poll
 * answered only by signed-out fans shows its count and no faces.
 */
function VoterStack({ poll }: { poll: Poll }) {
  const voters = poll.voters ?? [];
  if (voters.length === 0) return null;
  return (
    <span className={s.stack} aria-hidden="true">
      {voters.map((v, i) => (
        <span key={v.id} className={s.stackFace} style={{ zIndex: String(10 - i) }} title={v.name}>
          {initialsOf(v.name)}
        </span>
      ))}
    </span>
  );
}

export interface PollCardProps {
  poll: Poll;
  /** Which option this viewer already picked (server identity, or this browser's memory). */
  votedOptionId?: string | null;
  /** Where this render lives, for the vote breakdown. */
  surface?: UsePollVoteArgs["surface"];
  /** Card links to the permalink; the permalink page itself does not. */
  linkToPermalink?: boolean;
  /** The question's heading: `h1` where it is the page's title (the permalink), `h3` in a list. */
  questionAs?: "h1" | "h3";
}

export function PollCard({
  poll: initialPoll,
  votedOptionId: initialVoted = null,
  surface = "polls_index",
  linkToPermalink = true,
  questionAs: Question = "h3",
}: PollCardProps) {
  // The page's live hole: the current counts and this viewer's own vote, once it streams in.
  const live = usePollNumbers();
  // This browser's own answer (an anonymous voter's, after a reload), as the polls index reads it.
  const mine = useMyPollVotes()[initialPoll.id] ?? null;
  // Until the viewer's votes are known, a visitor the hint says is signed in sees no vote state.
  const viewerPending = !live?.viewerKnown && initialVoted == null && mine == null;
  const current = live?.counts[initialPoll.id];
  const base = current
    ? {
        ...initialPoll,
        votesCount: current.votes,
        options: initialPoll.options.map((o) => ({ ...o, votesCount: current.options[o.id] ?? o.votesCount })),
      }
    : initialPoll;
  const { poll, votedOptionId, vote, isVoting } = usePollVote({
    poll: base,
    surface,
    initialVotedOptionId: initialVoted ?? live?.votes[initialPoll.id] ?? mine,
  });

  const decided = poll.status === "decided";
  // A draft that never opened has no openedAt, so fall back to when it was written.
  const opened = formatOpened(poll.openedAt ?? poll.createdAt);
  const revealed = decided || votedOptionId != null;
  const shares = optionShares(poll.options);
  const leadId = poll.options.reduce(
    (lead, o) => (o.votesCount > (poll.options.find((x) => x.id === lead)?.votesCount ?? -1) ? o.id : lead),
    poll.options[0]?.id ?? "",
  );

  return (
    <article
      className={cx(s.poll, !revealed && s.locked, decided && s.resolved)}
      data-poll={poll.slug}
      data-variant="card"
      data-state={decided ? "resolved" : votedOptionId ? "voted" : "locked"}
    >
      {poll.subject && (
        <div className={s.head}>
          <SiteLink href={poll.subject.href} aria-label={poll.subject.name}>
            <Mark subject={poll.subject} />
          </SiteLink>
          <span className={s.headText}>
            <SiteLink className={s.by} href={poll.subject.href}>
              {poll.subject.name}
            </SiteLink>
            <span className={s.headMeta}>
              {poll.subject.podcastName && poll.subject.type === "nomination" && (
                <span className={s.room}>on {poll.subject.podcastName}</span>
              )}
              {opened && <span className={s.opened}>{opened}</span>}
              {decided && <span className={s.status}>Decided</span>}
            </span>
          </span>
          <ShareButton poll={poll} />
        </div>
      )}

      <Question className={s.question}>
        {linkToPermalink ? <SiteLink href={`/polls/${poll.slug}`}>{poll.question}</SiteLink> : poll.question}
      </Question>

      <div className={cx(s.options, viewerPending && s.viewerPending)} role="group" aria-label={poll.question}>
        {poll.options.map((o) => {
          const chosen = votedOptionId === o.id;
          const pct = shares[o.id] ?? 0;
          return (
            <button
              key={o.id}
              type="button"
              disabled={decided || isVoting || votedOptionId != null}
              aria-pressed={chosen}
              className={cx(
                s.opt,
                chosen && s.optChosen,
                revealed && !decided && o.id === leadId && s.optLead,
                decided && (o.isWinner ? s.optWon : s.optLost),
              )}
              onClick={() => vote(o.id)}
            >
              <span className={s.optFill} style={{ width: revealed ? `${pct}%` : 0 }} aria-hidden="true" />
              <span className={s.optLabel}>{o.label}</span>
              {(chosen || (decided && o.isWinner)) && (
                <Check className={s.optCheck} size={14} strokeWidth={2.6} aria-hidden="true" />
              )}
              <span className={s.optPct} aria-hidden={!revealed}>
                {pct}%
              </span>
            </button>
          );
        })}
      </div>

      {decided && poll.outcome && (
        <p className={s.outcome}>
          <Check className={s.outcomeCheck} size={13} strokeWidth={2.6} aria-hidden="true" />
          {poll.outcome}
        </p>
      )}

      <div className={s.rule} aria-hidden="true" />
      <div className={s.foot}>
        <span className={s.footVotes}>
          <VoterStack poll={poll} />
          <span>
            <span className={s.countN}>{poll.votesCount.toLocaleString("en-US")}</span>{" "}
            {poll.votesCount === 1 ? "vote" : "votes"}
          </span>
        </span>
        {decided ? (
          <span>Decided</span>
        ) : votedOptionId ? (
          <span className={s.stateIn}>Your vote is in</span>
        ) : (
          <span className={cx(s.statePrompt, viewerPending && s.viewerPending)}>Vote to see results</span>
        )}
      </div>
    </article>
  );
}
