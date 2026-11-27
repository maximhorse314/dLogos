import type { Poll } from "@/services/polls";
import { textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import type { SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { cardParts, cardShape, slotDefault, type CardShape } from "../../_lib/boardFit";

/**
 * THE POLL PAGE'S SKELETON FIT — the card's and the related polls' skeletons sized to this poll, with
 * the shared skeleton fit (`app/_shared/lib/skeletonFit.ts`, page playbook §5) and the board's card
 * shape (`../../_lib/boardFit.ts`: a bone is the card's fixed part `a` plus its question's lines,
 * worked out in CSS from the card's width and `w`, `polls.module.css` `.skSlotBone`).
 *
 * `w` is the question's measured width (`textFit`, the card's question face) plus the card's side
 * padding: the card width under which it takes a second line. Two fits, each on its own read and
 * its own no-space boundary: the card's from the poll (the gate), the related polls' from theirs
 * (their count, each card's shape, and the section hidden when there are none). On the saved page
 * both `<style>`s are inline (under 500 B), so the skeletons fit before the regions reveal.
 */

/** The page root the fits' rules target. */
export const POLL_FIT_ROOT = "[data-poll-root]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const POLL_FIT_IDS = { card: "fpo", related: "fpr" } as const;

/** The card's question (`polls.module.css` `.question`): Author 500, 20 px, -0.01em. */
const QUESTION: FitFont = { face: "author", weight: 500, size: 20, tracking: -0.2 };
/** The card's side padding, 20 + 20. */
const SIDE_PADDING = 40;

/** The most related polls the page shows (`services/polls` `RELATED_POLLS_LIMIT`). */
export const RELATED_SLOTS = 3;

/** The skeleton's defaults: the typical card (the board's first slots). */
export const CARD_DEFAULT: CardShape = slotDefault(0);
export const relatedDefault = (i: number): CardShape => slotDefault(i + 1);

type CardPoll = Pick<Poll, "question" | "options" | "subject" | "status" | "outcome">;

/** A card's bone: its fixed part from the board's shape, its question's width measured. */
export function measuredShape(poll: CardPoll): CardShape {
  return { w: Math.ceil(textWidth(poll.question, QUESTION) + SIDE_PADDING), a: cardShape(cardParts(poll)).a };
}

/** The card's fit: `--sk-pw` / `--sk-pa` where the poll differs from the default. */
export function cardFitVars(poll: CardPoll): SkeletonFitVars {
  const { w, a } = measuredShape(poll);
  const vars: SkeletonFitVars = {};
  if (w !== CARD_DEFAULT.w) vars["--sk-pw"] = w;
  if (a !== CARD_DEFAULT.a) vars["--sk-pa"] = a;
  return vars;
}

/** The related polls' fit: their count (`--sk-rn`), the section hidden for none, each card's shape. */
export function relatedFitVars(polls: readonly CardPoll[]): SkeletonFitVars {
  const shown = polls.slice(0, RELATED_SLOTS);
  const vars: SkeletonFitVars = {};
  if (shown.length !== RELATED_SLOTS) vars["--sk-rn"] = shown.length;
  if (shown.length === 0) vars["--sk-d-related"] = "none";
  shown.forEach((poll, i) => {
    const { w, a } = measuredShape(poll);
    const ref = relatedDefault(i);
    if (w !== ref.w) vars[`--sk-rw${i}`] = w;
    if (a !== ref.a) vars[`--sk-ra${i}`] = a;
  });
  return vars;
}
