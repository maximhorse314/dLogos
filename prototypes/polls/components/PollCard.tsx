import React from "react";
import { Check } from "lucide-react";
import { POLLS_COPY } from "./data";
import { closedLine, closesLine, displayVotes, formatVotes, leadIndex } from "./pollLogic";
import type { Poll } from "./types";
import s from "./polls.module.css";

const cx = (...xs: Array<string | false | undefined>) => xs.filter(Boolean).join(" ");

export interface PollCardProps {
  poll: Poll;
  /** The option index this session picked, or null. State lives with the caller. */
  vote: number | null;
  onVote: (optionIndex: number) => void;
  /**
   * "strip" is the compact rendering for sidebars and rails. "inline" is the
   * smallest: no surface of its own, no attribution, no stake, meant to sit
   * inside a host page's card where the show is already the context.
   */
  variant?: "card" | "strip" | "inline";
}

/**
 * One poll, one widget. Results stay blurred until you vote; a resolved poll
 * keeps a quiet receipt on the same card. Page-agnostic on purpose: state is
 * controlled (vote/onVote), so the same poll can mount on the index, a show
 * page, or a rail without forking what the room has answered.
 */
export function PollCard({ poll, vote, onVote, variant = "card" }: PollCardProps) {
  const resolved = poll.resolved === true;
  const revealed = resolved || vote != null;
  const lead = leadIndex(poll.options);
  const inline = variant === "inline";

  return (
    <article
      className={cx(
        s.poll,
        variant === "strip" && s.strip,
        inline && s.inline,
        !revealed && s.locked,
        resolved && s.resolved,
      )}
      data-poll={poll.id}
      data-variant={variant}
      data-state={resolved ? "resolved" : vote != null ? "voted" : "locked"}
    >
      {!inline && (
        <div className={s.meta}>
          <span className={s.by}>
            {!resolved && <span className={s.live} aria-hidden="true" />}
            {poll.by}
          </span>
          <span className={s.when}>{resolved ? POLLS_COPY.decided : closesLine(poll)}</span>
        </div>
      )}

      <h3 className={s.question}>{poll.question}</h3>
      {variant === "card" && <p className={s.stake}>{poll.stake}</p>}

      <div className={s.options} role="group" aria-label={poll.question}>
        {poll.options.map((o, i) => {
          const chosen = vote === i;
          return (
            <button
              key={o.label}
              type="button"
              disabled={resolved}
              aria-pressed={chosen}
              className={cx(
                s.opt,
                chosen && s.optChosen,
                revealed && !resolved && i === lead && s.optLead,
                resolved && (o.won ? s.optWon : s.optLost),
              )}
              onClick={() => onVote(i)}
            >
              <span className={s.optFill} style={{ width: revealed ? `${o.pct}%` : 0 }} aria-hidden="true" />
              <span className={s.optLabel}>{o.label}</span>
              {(chosen || (resolved && o.won)) && (
                <Check className={s.optCheck} size={14} strokeWidth={2.6} aria-hidden="true" />
              )}
              {/* Blurred numbers stay decoration until they are earned. */}
              <span className={s.optPct} aria-hidden={!revealed}>
                {o.pct}%
              </span>
            </button>
          );
        })}
      </div>

      {resolved && poll.outcome && (
        <p className={s.outcome}>
          <Check className={s.outcomeCheck} size={13} strokeWidth={2.6} aria-hidden="true" />
          {poll.outcome}
        </p>
      )}

      <div className={s.rule} aria-hidden="true" />
      <div className={s.foot}>
        <span>
          <span className={s.countN}>{formatVotes(displayVotes(poll, !resolved && vote != null))}</span>{" "}
          votes
          {/* Inline drops the attribution row, so the close date rides here. */}
          {inline && !resolved && ` · ${closesLine(poll).toLowerCase()}`}
        </span>
        {resolved ? (
          <span>{closedLine(poll)}</span>
        ) : vote != null ? (
          <span className={s.stateIn}>{POLLS_COPY.voted}</span>
        ) : (
          <span className={s.statePrompt}>{POLLS_COPY.prompt}</span>
        )}
      </div>
    </article>
  );
}

/** The compact rendering, for sidebars and page rails. */
export function PollStrip(props: Omit<PollCardProps, "variant">) {
  return <PollCard {...props} variant="strip" />;
}

/** The smallest rendering, for inside a host page's own card. */
export function PollInline(props: Omit<PollCardProps, "variant">) {
  return <PollCard {...props} variant="inline" />;
}
