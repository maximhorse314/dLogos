import { Check, ChevronUp } from "lucide-react";

import s from "./wall.module.css";

/**
 * The vote control and its voted state, same grammar as /explore's: done is a
 * quiet confirmation with a gold check, never green and never a half-faded
 * disabled button. Rendered inside an aria-live wrapper by the card so the
 * swap announces.
 */
export function VoteButton({
  voted,
  onVote,
  disabled,
  tabIndex,
}: {
  voted: boolean;
  onVote: () => void;
  disabled?: boolean;
  tabIndex?: number;
}) {
  if (voted) {
    return (
      <span className={s.voteDone}>
        <Check className={s.voteDoneIcon} size={15} strokeWidth={2.5} aria-hidden="true" />
        Voted
      </span>
    );
  }
  return (
    <button
      type="button"
      className={s.voteBtn}
      onClick={onVote}
      disabled={disabled}
      tabIndex={tabIndex}
    >
      <ChevronUp size={15} strokeWidth={2.5} aria-hidden="true" />
      Vote
    </button>
  );
}
