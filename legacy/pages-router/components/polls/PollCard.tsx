import React, { useState } from "react";
import Link from "next/link";
import { Check, Share2 } from "lucide-react";
import { SITE_URL } from "@/lib/seo";
import { V3ShareModal } from "@/components/podcast/v3/V3ShareModal";
import { PollShareCard } from "./PollShareCard";
import { usePollVote } from "@/hooks/usePollVote";
import { optionShares } from "@/services/polls/resolve";
import type { Poll, PollSubject } from "@/services/polls";
import s from "@/app/_shared/styles/polls.module.css";

const cx = (...xs: Array<string | false | undefined>) => xs.filter(Boolean).join(" ");

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/**
 * When the poll opened, as an ABSOLUTE date with a pinned locale.
 *
 * Deliberately not "2 days ago": this page is server-rendered and CDN-cached,
 * so a relative time read from the clock during render disagrees between the
 * server and the browser that hydrates it, which is a hydration mismatch and a
 * stale label for everyone served from cache (g116).
 */
function formatOpened(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * A person wears a gold ring, a show a violet plate — the app-wide convention
 * (CLAUDE.md, V3 Avatar & Image Borders). Written out here rather than imported
 * so a card docked onto a foreign page carries its own marks.
 */
function Mark({ subject }: { subject: PollSubject }) {
  const [failed, setFailed] = useState(false);
  const src = subject.image;
  return (
    <span className={subject.shape === "person" ? s.markPerson : s.markShow} title={subject.name}>
      <span className={s.markInner}>
        {src && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied upstream in resolve.ts, fixed size
          <img
            // An image that fails BEFORE hydration never refires onError, so the
            // settled state has to be checked at attach (g95).
            ref={(node) => {
              if (node && node.complete && node.naturalWidth === 0) setFailed(true);
            }}
            className={s.markImg}
            src={src}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={s.markInitials}>{initialsOf(subject.name)}</span>
        )}
      </span>
    </span>
  );
}

/**
 * Share opens the app's real share modal, the same one the podcast and
 * nomination pages use, rather than firing the OS share sheet. It carries the
 * poll rendered as a card, so a sharer sees what they are sending.
 *
 * The modal owns the chokepoint: every platform button inside it goes through
 * `useShare`, so the share_v1 event cannot be missed from here either.
 */
function ShareButton({ poll }: { poll: Poll }) {
  const [open, setOpen] = useState(false);
  const url = `${SITE_URL}/polls/${poll.slug}`;
  const subject = poll.subject;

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
      <V3ShareModal
        isOpen={open}
        onClose={() => setOpen(false)}
        previewNode={<PollShareCard poll={poll} />}
        context={{
          type: "poll",
          question: poll.question,
          subjectName: subject?.name ?? "dLogos",
          roomName: subject?.type === "nomination" ? subject.podcastName : undefined,
          votesCount: poll.votesCount,
          url,
        }}
      />
    </>
  );
}

/**
 * Real voters, newest first. Anonymous votes carry no profile, so a poll
 * answered only by signed-out fans shows its count and no faces — the truth
 * rather than a borrowed one.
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
  /** Which option this viewer already picked, from the server. */
  votedOptionId?: string | null;
  /**
   * "strip" is the compact rendering for rails. "inline" is the smallest: no
   * surface of its own and no mark — for inside a podcast page's card, where
   * the show is already the context.
   */
  variant?: "card" | "strip" | "inline";
  /** Where this render lives, for the vote breakdown. */
  surface?: string;
  /** Card links to the permalink; the permalink page itself does not. */
  linkToPermalink?: boolean;
  /** Server-settled poll after a vote lands, so a page-level tally can follow. */
  onVoted?: (poll: Poll) => void;
}

/**
 * One poll, one widget. Results stay blurred until you vote; a decided poll
 * keeps its receipt. Voting always goes through `usePollVote`, so the event
 * fires wherever this renders.
 */
export function PollCard({
  poll: initialPoll,
  votedOptionId: initialVoted = null,
  variant = "card",
  surface = "polls_index",
  linkToPermalink = true,
  onVoted,
}: PollCardProps) {
  const { poll, votedOptionId, vote, isVoting } = usePollVote({
    poll: initialPoll,
    surface,
    initialVotedOptionId: initialVoted,
    onVoted,
  });

  const decided = poll.status === "decided";
  // A draft that never opened has no openedAt, so fall back to when it was written.
  const opened = formatOpened(poll.openedAt ?? poll.createdAt);
  const revealed = decided || votedOptionId != null;
  const inline = variant === "inline";
  const shares = optionShares(poll.options);
  const leadId = poll.options.reduce(
    (lead, o) => (o.votesCount > (poll.options.find((x) => x.id === lead)?.votesCount ?? -1) ? o.id : lead),
    poll.options[0]?.id ?? "",
  );

  return (
    <article
      className={cx(
        s.poll,
        variant === "strip" && s.strip,
        inline && s.inline,
        !revealed && s.locked,
        decided && s.resolved,
      )}
      data-poll={poll.slug}
      data-variant={variant}
      data-state={decided ? "resolved" : votedOptionId ? "voted" : "locked"}
    >
      {!inline && poll.subject && (
        <div className={s.head}>
          <Link href={poll.subject.href} aria-label={poll.subject.name}>
            <Mark subject={poll.subject} />
          </Link>
          <span className={s.headText}>
            {/* The subject's OWN name. A nomination poll used to lead with the
                show, so a card wearing a person's gold-ring face was captioned
                "The Joe Rogan Experience"; the room follows as context. */}
            <Link className={s.by} href={poll.subject.href}>
              {poll.subject.name}
            </Link>
            {/* The kind/category label used to sit here ("FORMAT") and told a
                reader nothing the question did not. The date does: a poll never
                closes on a clock, so how long it has been open is the only
                time signal there is. */}
            <span className={s.headMeta}>
              {poll.subject.podcastName && poll.subject.type === "nomination" && (
                <span className={s.room}>on {poll.subject.podcastName}</span>
              )}
              {opened && <span className={s.opened}>{opened}</span>}
              {decided && <span className={s.status}>Decided</span>}
            </span>
          </span>
          {variant === "card" && <ShareButton poll={poll} />}
        </div>
      )}

      <h3 className={s.question}>
        {linkToPermalink ? (
          <Link href={`/polls/${poll.slug}`}>{poll.question}</Link>
        ) : (
          poll.question
        )}
      </h3>

      <div className={s.options} role="group" aria-label={poll.question}>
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
          <span className={s.statePrompt}>Vote to see results</span>
        )}
      </div>
    </article>
  );
}

export function PollStrip(props: Omit<PollCardProps, "variant">) {
  return <PollCard {...props} variant="strip" />;
}

export function PollInline(props: Omit<PollCardProps, "variant">) {
  return <PollCard {...props} variant="inline" />;
}
