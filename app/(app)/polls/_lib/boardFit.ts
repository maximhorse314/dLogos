import type { Poll } from "@/services/polls";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT, type SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";

/**
 * THE BOARD'S SKELETON FIT — the /polls board skeleton sized to the polls the build rendered, with
 * the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`, page playbook §5), as the browse rails
 * do (`railsFit.tsx`).
 *
 * The skeleton (`BoardSkeleton`) draws a bone per poll the board can hold, in the board's own grid
 * (`polls.module.css` `.grid`), so its columns and rows are the board's at every width. A bone is
 * as tall as its card: a fixed part (`a`: the head, options, rule and foot) plus the question's
 * lines, which the CSS works out from the column's width (`.skSlotBone`): a second line when the
 * card is narrower than `w`, a third when it is narrower than half of `w + 40`. The page's fit (a
 * no-space hole beside the board, from the same daily read) writes the poll count and each card's
 * `w` and `a` where they differ from the reference board. The page is built at deploy, so the fit
 * sits inline in the saved HTML next to the skeleton.
 *
 * `w` is a guess from the question's length (8.25 px a character, from the reference board, where
 * it gives every card's line count right from 360 to 1,920 px wide): a question set unusually wide
 * or narrow can wrap a line earlier or later than its bone. Option labels are taken as one line.
 */

/** The page root the fit's rule targets. */
export const BOARD_FIT_ROOT = "[data-polls-root]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const BOARD_FIT_ID = "fpb";

/** A card's parts (`polls.module.css` `.poll`, measured on staging, 2026-10-15). */
const CARD = {
  /** Padding 18 + 16, the question's margin 14, the options' 16, the rule 16 + 1, the foot 12 + 27. */
  frame: 18 + 16 + 14 + 16 + 16 + 1 + 12 + 27,
  /** The subject row (its 42 px mark). */
  head: 42,
  option: 44,
  optionGap: 8,
  /** A decided poll's outcome: its margin, and lines of 13.5 px / 1.45 of about 55 characters. */
  outcomeMargin: 14,
  outcomeLine: 19.575,
  outcomeChars: 55,
  /** The question's width per character (20 px Author, the reference board's average). */
  questionPxPerChar: 8.25,
  /** The card's side padding, 20 + 20. */
  sidePadding: 40,
} as const;

/** What a card's height depends on. */
export interface CardParts {
  questionChars: number;
  options: number;
  subject: boolean;
  /** A decided poll's outcome line, in characters (0 for none). */
  outcomeChars: number;
}

/** A bone's two numbers: `w`, the card width under which the question takes a second line; `a`,
 *  the card's height without its question. */
export interface CardShape {
  w: number;
  a: number;
}

export function cardParts(poll: Pick<Poll, "question" | "options" | "subject" | "status" | "outcome">): CardParts {
  return {
    questionChars: poll.question.length,
    options: poll.options.length,
    subject: poll.subject != null,
    outcomeChars: poll.status === "decided" ? (poll.outcome?.length ?? 0) : 0,
  };
}

export function cardShape(parts: CardParts): CardShape {
  const outcome =
    parts.outcomeChars > 0 ? CARD.outcomeMargin + Math.ceil(parts.outcomeChars / CARD.outcomeChars) * CARD.outcomeLine : 0;
  const options = parts.options * CARD.option + Math.max(0, parts.options - 1) * CARD.optionGap;
  return {
    w: Math.round(parts.questionChars * CARD.questionPxPerChar + CARD.sidePadding),
    a: Math.round((CARD.frame + (parts.subject ? CARD.head : 0) + options + outcome) * 100) / 100,
  };
}

const open = (questionChars: number, options: number): CardShape =>
  cardShape({ questionChars, options, subject: true, outcomeChars: 0 });

/** The reference board (staging, 2026-10-15): eight open polls with a subject, by votes. The
 *  skeleton's defaults; a slot past them defaults to the typical card (56 characters, 3 options). */
export const BOARD_REFERENCE: readonly CardShape[] = [
  open(56, 3),
  open(50, 3),
  open(66, 4),
  open(48, 3),
  open(56, 3),
  open(39, 3),
  open(62, 3),
  open(56, 3),
];
const TYPICAL = open(56, 3);

export const slotDefault = (i: number): CardShape => BOARD_REFERENCE[i] ?? TYPICAL;

/** The `<style>` React would send stays under the limit. */
const inline = (vars: SkeletonFitVars) => fitStyleBytes(BOARD_FIT_ROOT, BOARD_FIT_ID, vars) < SKELETON_FIT_INLINE_LIMIT;

/**
 * The variables that fit the skeleton to the board: the poll count (`--sk-n`), the empty state
 * (`--sk-d-empty`), and each card's shape where it differs from its slot's default (`--sk-w<i>`,
 * `--sk-a<i>`), in board order while the rule stays under React's inline limit; the cards past
 * that (on a board of about 30 polls or more, far below the fold) keep the typical shape.
 */
export function boardFitVars(cards: readonly CardParts[], slots: number): SkeletonFitVars {
  const shown = cards.slice(0, slots);
  const vars: SkeletonFitVars = {};
  if (shown.length !== BOARD_REFERENCE.length) vars["--sk-n"] = shown.length;
  if (shown.length === 0) vars["--sk-d-empty"] = "block";
  for (let i = 0; i < shown.length; i++) {
    const shape = cardShape(shown[i]);
    const ref = slotDefault(i);
    const next: SkeletonFitVars = { ...vars };
    if (shape.w !== ref.w) next[`--sk-w${i}`] = shape.w;
    if (shape.a !== ref.a) next[`--sk-a${i}`] = shape.a;
    if (!inline(next)) break;
    Object.assign(vars, next);
  }
  return vars;
}
